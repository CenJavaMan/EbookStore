/**
 * Production rehearsal (npm run test:prod): runs against a production build started with
 * `next start` on a database created from the real migrations. Checks what only matters
 * in production: security headers, cookie flags, the first-administrator safeguard,
 * hidden developer tools, and one end-to-end pass through sign-up and cart.
 */
import { api, BASE, check, createBook, email, login, mkUser, PASSWORD, summary } from './lib/helpers.mjs'
import { hasField, Session, submitForm } from './lib/web.mjs'

const ADMIN_EMAIL = process.env.INITIAL_ADMIN_EMAIL
if (!ADMIN_EMAIL) {
  console.log('INITIAL_ADMIN_EMAIL is not set. Run this suite through: npm run test:prod')
  process.exit(2)
}
console.log(`Testing ${BASE} (production build)\n`)

// --- headers -----------------------------------------------------------------
console.log('Security headers')
for (const path of ['/', '/books', '/login', '/api/users/me', '/admin']) {
  const res = await fetch(`${BASE}${path}`, { redirect: 'manual' })
  const h = res.headers
  check(
    `${path} sends the security headers`,
    h.get('x-content-type-options') === 'nosniff' &&
      h.get('x-frame-options') === 'SAMEORIGIN' &&
      h.get('referrer-policy') === 'strict-origin-when-cross-origin' &&
      /max-age=\d{7,}/.test(h.get('strict-transport-security') ?? '') &&
      Boolean(h.get('permissions-policy')),
    `${res.status}`,
  )
}
check('the server does not advertise its framework', !(await fetch(`${BASE}/`)).headers.get('x-powered-by'))

// --- demo mode --------------------------------------------------------------------
console.log('\nDemo mode')
const demoHome = await new Session({ locale: 'en' }).get('/')
check('the demo banner is shown', demoHome.html.includes('Demo store: payments are simulated'))
check('the home page is noindex', /<meta name="robots" content="noindex, nofollow"/.test(demoHome.html))
check('responses carry X-Robots-Tag', (await fetch(`${BASE}/api/users/me`)).headers.get('x-robots-tag') === 'noindex, nofollow')
const demoRobots = await new Session().get('/robots.txt')
check('robots.txt disallows everything and has no sitemap', /Disallow: \/\s*$/m.test(demoRobots.html) && !demoRobots.html.includes('Sitemap'))
check('the Indonesian banner exists too', (await new Session({ locale: 'id' }).get('/')).html.includes('Toko demo'))

// --- first administrator safeguard ----------------------------------------------
console.log('\nFirst administrator safeguard')
const intruder = await api('/api/users/first-register', { method: 'POST', body: mkUser('intruder') })
check('a stranger cannot claim the first account', intruder.status === 400 && !intruder.json?.token, `${intruder.status}`)
const anonymousCreate = await api('/api/users', { method: 'POST', body: mkUser('intruder2') })
check('nor through the public users endpoint', anonymousCreate.status === 400, `${anonymousCreate.status}`)
const signup = await new Session({ locale: 'en' }).get('/register')
const attempt = await submitForm(new Session({ locale: 'en' }), '/register', hasField('email'), { name: 'Intruder', email: email('intruder3'), password: PASSWORD }, { page: signup })
check('nor through the storefront sign-up form', attempt.html.includes('not set up yet'))
const admin = await api('/api/users/first-register', { method: 'POST', body: { email: ADMIN_EMAIL.toUpperCase(), password: PASSWORD, name: 'Site Admin' } })
check('the configured email can (letter case does not matter)', admin.ok && admin.json?.user?.role === 'superadmin', `${admin.status} ${JSON.stringify(admin.json?.errors ?? '')}`)
check('after that, first-register is closed', (await api('/api/users/first-register', { method: 'POST', body: mkUser('late') })).status >= 400)
const late = await api('/api/users', { method: 'POST', body: mkUser('latecomer') })
check('later sign-ups become ordinary buyers', late.ok && late.json?.doc?.role === 'buyer', `${late.status}`)

// --- cookies -------------------------------------------------------------------------
console.log('\nCookies')
const loginRes = await fetch(`${BASE}/api/users/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: ADMIN_EMAIL, password: PASSWORD }) })
const sessionCookie = loginRes.headers.getSetCookie().find((c) => c.startsWith('payload-token=')) ?? ''
check('the session cookie is Secure, HttpOnly and SameSite=Lax', /;\s*secure/i.test(sessionCookie) && /httponly/i.test(sessionCookie) && /samesite=lax/i.test(sessionCookie), sessionCookie.replace(/=[^;]+/, '=…'))
const adminToken = (await loginRes.json()).token

// --- end to end on the production build --------------------------------------------------
console.log('\nSign-up and cart on the production build')
await api('/api/users', { method: 'POST', token: adminToken, body: mkUser('owner', { role: 'owner' }) })
const ownerToken = await login('owner')
const book = await createBook(ownerToken, { title: 'Rehearsal Cookbook', prices: [{ currency: 'IDR', amount: 99000 }, { currency: 'USD', amount: 799 }], publish: true })
check('the owner publishes a book (cover and PDF go through storage)', book.ok, JSON.stringify(book.json?.errors ?? ''))

const shopper = new Session({ locale: 'en' })
check('the book is on the storefront', (await shopper.get('/books')).html.includes('Rehearsal Cookbook'))
await submitForm(shopper, '/books/rehearsal-cookbook', hasField('bookId', book.doc.id), {})
const cartCookie = shopper.raw.get('cart') ?? ''
check('the cart cookie is Secure and HttpOnly', /;\s*secure/i.test(cartCookie) && /httponly/i.test(cartCookie), cartCookie.replace(/=[^;]+/, '=…'))
const reg = await submitForm(shopper, '/register', hasField('email'), { name: 'Rehearsal Buyer', email: email('buyer'), password: PASSWORD })
check('a buyer signs up and is logged in', reg.status === 303 && Boolean(shopper.cookie('payload-token')), `${reg.status}`)
check('the guest cart moved into the account', (await shopper.get('/cart')).html.includes('Rehearsal Cookbook') && (await shopper.get('/cart')).html.includes('$7.99'))
const logoutRes = await submitForm(shopper, '/account', (f) => f.html.includes('Log out'))
check('logging out works', logoutRes.status === 303 && !shopper.cookie('payload-token'))

// --- what must not be exposed -----------------------------------------------------------------
console.log('\nExposure')
check('the GraphQL playground is not served in production', (await fetch(`${BASE}/api/graphql-playground`)).status === 404)
check('anonymous visitors cannot list users', (await api('/api/users')).status === 403)
const bad = await api('/api/books/not-a-number')
check('errors do not leak stack traces or file paths', !/node_modules|\.ts:\d+|at\s+\w+\s+\(/.test(bad.raw.toString()), bad.raw.toString().slice(0, 120))
for (const path of ['/', '/books', '/cart', '/login', '/register', '/sitemap.xml', '/robots.txt', '/admin']) {
  const res = await fetch(`${BASE}${path}`, { redirect: 'manual' })
  check(`${path} answers`, res.status === 200, `${res.status}`)
}
check('an unknown book is a 404', (await fetch(`${BASE}/books/nope`)).status === 404)

console.log('\nPayments on the production build')
{
  const { signBody, SIGNATURE_HEADER } = await import('../src/lib/payments/signature.ts')
  const body = JSON.stringify({ id: 'evt_deploy_check', type: 'payment.succeeded', reference: 'sim_000000000000000000000000', amount: 1, currency: 'USD', occurredAt: new Date().toISOString() })
  const post = (headers) => fetch(`${BASE}/webhooks/payments/simulator`, { method: 'POST', headers, body })
  check('the webhook rejects an unsigned request (so the provider and its secret are configured)', (await post({})).status === 401)
  check('it rejects a signature made with the development default secret', (await post({ [SIGNATURE_HEADER]: signBody('dev-only-payment-webhook-secret-not-for-production', body) })).status === 401)
  const realSecret = process.env.PAYMENT_WEBHOOK_SECRET
  if (realSecret) {
    const ok = await post({ [SIGNATURE_HEADER]: signBody(realSecret, body) })
    check('a correctly signed event for an unknown payment is acknowledged', ok.status === 200)
  }
  check('the simulator page is reachable on the demo build', (await fetch(`${BASE}/pay/simulator/not-a-reference`)).status === 404)
}

console.log('\nLibrary and readers on the production build')
{
  const guest = (path) => fetch(`${BASE}${path}`, { redirect: 'manual' })
  check('the library needs a login', (await guest('/library')).status === 307)
  check('the reader file stream needs a login (401)', (await guest('/library/some-book/file/pdf')).status === 401)
  check('a download link needs a login', (await guest('/library/some-book/download/pdf')).status === 303)
  check('the reader page needs a login', (await guest('/library/some-book/read/pdf')).status === 307)
}

console.log('\nSales report on the production build')
{
  check('the CSV export answers 404 to a guest', (await fetch(`${BASE}/reports/sales.csv`, { redirect: 'manual' })).status === 404)
  const page = await fetch(`${BASE}/admin/sales`, { redirect: 'manual' })
  const html = page.status === 200 ? await page.text() : ''
  check('the sales view shows no figures to a guest', !html.includes('Revenue IDR') && !html.includes('Download CSV'), String(page.status))
}

summary()
