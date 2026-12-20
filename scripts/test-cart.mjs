/**
 * Black-box test for accounts and the shopping cart (PR6): registration, login,
 * guest cart cookie, merge on login, cart privacy, and cleanup. Forms are submitted
 * the way a browser without JavaScript does it, so this also proves the no-JS path.
 * Run through the test runner:
 *
 *   npm test -- cart
 */
import { api, BASE, check, createBook, email, login, mkUser, PASSWORD, summary } from './lib/helpers.mjs'
import { hasField, Session, submitForm } from './lib/web.mjs'

const EN = { locale: 'en' }
const guest = (extra = {}) => new Session({ ...EN, ...extra })
const cartIds = (s) => decodeURIComponent(s.cookie('cart') ?? '').split(',').filter(Boolean).map(Number)
const redirectPath = (res) => (res.location ? new URL(res.location, BASE).pathname : null)

console.log(`Testing ${BASE}\n`)

// --- before any account exists -----------------------------------------------
console.log('Setup guard')
{
  const s = guest()
  const res = await submitForm(s, '/register', hasField('email'), { name: 'Early Bird', email: email('early'), password: PASSWORD })
  check('public sign-up is refused while no administrator exists', res.html.includes('not set up yet'), `${res.status}`)
  check('no session was created', !s.cookie('payload-token'))
}

const first = await api('/api/users/first-register', { method: 'POST', body: mkUser('superadmin') })
check('the administrator can still be created afterwards (sign-up did not take that slot)', first.ok, JSON.stringify(first.json))
if (!first.ok) process.exit(2)
const superToken = first.json.token
await api('/api/users', { method: 'POST', token: superToken, body: mkUser('owner', { role: 'owner' }) })
const ownerToken = await login('owner')

const alpha = await createBook(ownerToken, { title: 'Alpha Tales', prices: [{ currency: 'IDR', amount: 149000 }, { currency: 'USD', amount: 999 }], publish: true })
const beta = await createBook(ownerToken, { title: 'Beta Guide', prices: [{ currency: 'IDR', amount: 85000 }], publish: true })
const gamma = await createBook(ownerToken, { title: 'Gamma Notes', prices: [{ currency: 'USD', amount: 1500 }], publish: true })
const draft = await createBook(ownerToken, { title: 'Secret Draft' })
check('setup: books created', [alpha, beta, gamma, draft].every((b) => b.ok))
const [A, B, G, D] = [alpha.doc.id, beta.doc.id, gamma.doc.id, draft.doc.id]

// --- password policy through the API ------------------------------------------
console.log('\nPassword policy')
const shortPw = await api('/api/users', { method: 'POST', body: { email: email('shortpw'), password: 'short', name: 'X' } })
check('the API rejects passwords shorter than 8 characters', shortPw.status === 400, `${shortPw.status}`)
const longPw = await api('/api/users', { method: 'POST', body: { email: email('longpw'), password: 'a'.repeat(129), name: 'X' } })
check('the API rejects passwords longer than 128 characters', longPw.status === 400, `${longPw.status}`)

// --- guest cart ------------------------------------------------------------------
console.log('\nGuest cart')
const g = guest()
const detail = await g.get('/books/alpha-tales')
check('the detail page offers "Add to cart"', detail.html.includes('Add to cart'))
const added = await submitForm(g, '/books/alpha-tales', hasField('bookId', A), {}, { page: detail })
check('adding a book stores it in the cart cookie', added.status === 200 && cartIds(g).join() === String(A), `${added.status} ${g.cookie('cart')}`)
const afterAdd = await g.get('/books/alpha-tales')
check('the page now says the book is in the cart', afterAdd.html.includes('In your cart') && !afterAdd.html.includes('>Add to cart<'))
check('the header shows the cart count', afterAdd.html.includes('aria-label="Cart, 1 book"'))
await submitForm(g, '/books/alpha-tales', hasField('bookId', A), {}, { page: detail }) // stale form, same book
check('adding the same book twice keeps one copy', cartIds(g).length === 1)
// Beta Guide is sold in IDR only, so it can only be added while browsing in Indonesian.
const enBeta = await g.get('/books/beta-guide')
check('an IDR-only book has no add button in English', !enBeta.html.includes('Add to cart') && enBeta.html.includes('Switch to Bahasa Indonesia'))
const gid = new Session({ locale: 'id', cart: g.cookie('cart') })
await submitForm(gid, '/books/beta-guide', hasField('bookId', B), {})
g.set('cart', gid.cookie('cart'))
check('a second book is added', cartIds(g).join() === `${A},${B}`, g.cookie('cart'))

const cartEn = await g.get('/cart')
check('the cart lists both books', cartEn.html.includes('Alpha Tales') && cartEn.html.includes('Beta Guide'))
check('English prices the cart in USD', cartEn.html.includes('$9.99'))
check('a book without a USD price is flagged and not counted', cartEn.html.includes('Not available in USD') && /\$9\.99<\/span>/.test(cartEn.html))
const idSession = new Session({ locale: 'id', cart: g.cookie('cart') })
const cartId = await idSession.get('/cart')
check('Indonesian prices the cart in IDR and sums it', /Rp\s?234\.000/.test(cartId.html) && cartId.html.includes('Keranjang Anda'))

const gammaPage = await g.get('/books/gamma-notes')
check('a USD-only book cannot be added in IDR mode', !/Add to cart/.test((await idSession.get('/books/gamma-notes')).html) && (await idSession.get('/books/gamma-notes')).html.includes('Ganti ke English'))
check('in USD mode it can', gammaPage.html.includes('Add to cart'))

const removed = await submitForm(g, '/cart', hasField('bookId', B), {}, { page: cartEn })
check('removing a book updates the cookie', removed.status === 200 && cartIds(g).join() === String(A), g.cookie('cart'))
await submitForm(g, '/cart', hasField('bookId', A), {})
check('removing the last book clears the cookie', g.cookie('cart') === undefined)
const emptyCart = await g.get('/cart')
check('an empty cart says so', emptyCart.html.includes('Your cart is empty'))

console.log('\nForged and broken input')
const form = async (s, fields, opts) => submitForm(s, '/books/alpha-tales', hasField('bookId'), fields, opts)
const f1 = guest()
for (const [label, value] of [['an unpublished book', D], ['a book that does not exist', 99999999], ['a non-numeric id', 'abc'], ['a negative id', '-3'], ['an id with junk', '4; DROP TABLE books'], ['an empty id', '']]) {
  const res = await form(f1, { bookId: String(value) })
  check(`adding ${label} is ignored`, res.status < 500 && !f1.cookie('cart'), `${res.status} ${f1.cookie('cart')}`)
}
const tampered = guest({ cart: `abc,-1,0,1.5,99999999999,${A},${A},,` })
const tamperedCart = await tampered.get('/cart')
check('a tampered cart cookie keeps only valid ids', tamperedCart.status === 200 && tamperedCart.html.includes('Alpha Tales') && !tamperedCart.html.includes('Beta Guide'))
const huge = await guest({ cart: 'x'.repeat(5000) }).get('/cart')
check('an oversized cart cookie is ignored, not an error', huge.status === 200 && huge.html.includes('Your cart is empty'))
const full = guest({ cart: Array.from({ length: 50 }, (_, i) => 1000001 + i).join(',') })
await form(full, { bookId: String(A) })
check('a cart is capped at 50 books', cartIds(full).length === 50 && !cartIds(full).includes(A))
const foreign = guest()
const foreignRes = await form(foreign, {}, { origin: 'http://evil.example' })
check('a form posted from another origin is rejected', !foreign.cookie('cart'), `${foreignRes.status}`)

// --- registration ---------------------------------------------------------------
console.log('\nRegistration')
const s1 = guest()
await submitForm(s1, '/books/alpha-tales', hasField('bookId', A), {}) // guest cart before signing up
const reg = (s, fields) => submitForm(s, '/register', hasField('email'), fields)
const weak = await reg(s1, { name: 'Buyer One', email: email('buyer1'), password: '1234567' })
check('a 7 character password is rejected', weak.html.includes('8 to 128 characters') && !s1.cookie('payload-token'))
const weakLong = await reg(s1, { name: 'Buyer One', email: email('buyer1'), password: 'a'.repeat(129) })
check('a 129 character password is rejected', weakLong.html.includes('8 to 128 characters') && !s1.cookie('payload-token'))
const badEmail = await reg(s1, { name: 'Buyer One', email: 'not-an-email', password: PASSWORD })
check('an invalid email is rejected', badEmail.html.includes('check your details') && !s1.cookie('payload-token'))
const noName = await reg(s1, { name: '   ', email: email('buyer1'), password: PASSWORD })
check('a blank name is rejected', noName.html.includes('check your details'))
check('the form keeps what was typed (but never the password)', badEmail.html.includes('value="not-an-email"') && !badEmail.html.includes(PASSWORD))

const ok = await reg(s1, { name: 'Buyer One', email: email('buyer1'), password: PASSWORD, role: 'superadmin' })
check('registering signs the buyer in and redirects', ok.status === 303 && redirectPath(ok) === '/' && Boolean(s1.cookie('payload-token')), `${ok.status} ${ok.location}`)
const meBuyer1 = await api('/api/users/login', { method: 'POST', body: { email: email('buyer1'), password: PASSWORD } })
check('a "role" field in the form cannot make an administrator', meBuyer1.json?.user?.role === 'buyer', meBuyer1.json?.user?.role)
check('the guest cart moved into the account and the cookie is gone', s1.cookie('cart') === undefined)
const accountPage = await s1.get('/account')
check('the account page shows the signed-in buyer', accountPage.status === 200 && accountPage.html.includes(email('buyer1')) && accountPage.html.includes('Customer'))
check('the merged cart contains the book', (await s1.get('/cart')).html.includes('Alpha Tales'))
check('the header shows the account link', (await s1.get('/')).html.includes('aria-label="Account"'))
check('a logged-in visitor is sent away from /login', (await s1.get('/login')).status >= 300 && redirectPath(await s1.get('/login')) === '/')

const dup = await reg(guest(), { name: 'Copy', email: email('buyer1'), password: PASSWORD })
check('registering an existing email is refused', dup.html.includes('already exists'))
const dupCase = await reg(guest(), { name: 'Copy', email: email('buyer1').toUpperCase(), password: PASSWORD })
check('email matching ignores letter case', dupCase.html.includes('already exists'))

const s2 = guest()
const reg2 = await reg(s2, { name: '<b>Buyer</b> Two', email: email('buyer2'), password: PASSWORD })
check('a second buyer registers', reg2.status === 303)
const acc2 = await s2.get('/account')
check('names are escaped on the account page', !acc2.html.includes('<b>Buyer</b>') && acc2.html.includes('&lt;b&gt;Buyer&lt;/b&gt; Two'))

// --- login, logout, redirects ----------------------------------------------------
console.log('\nLogin')
const log = (s, fields, path = '/login') => submitForm(s, path, hasField('password'), fields)
const wrong = await log(guest(), { email: email('buyer1'), password: 'wrong-password' })
const unknown = await log(guest(), { email: email('nobody'), password: 'wrong-password' })
const msg = (html) => /role="alert"[^>]*>([^<]*)</.exec(html)?.[1]
check('a wrong password gives a generic error', Boolean(msg(wrong.html)) && msg(wrong.html).includes('Incorrect email or password'))
check('an unknown email gives the very same error (no account enumeration)', msg(wrong.html) === msg(unknown.html))
check('login requires an email', (await log(guest(), { email: '', password: 'x' })).html.includes('check your details'))

const victim = guest()
await reg(victim, { name: 'Victim', email: email('victim'), password: PASSWORD })
for (let i = 0; i < 5; i++) await log(guest(), { email: email('victim'), password: `wrong-${i}-password` })
const locked = guest()
const lockedTry = await log(locked, { email: email('victim'), password: PASSWORD })
check('after 5 failed attempts the account is locked, even with the right password', !locked.cookie('payload-token') && Boolean(msg(lockedTry.html)))
check('a locked account looks the same as a wrong password', msg(lockedTry.html) === msg(wrong.html))

const s1b = guest({ cart: String(B) }) // guest cart holds Beta, the account cart holds Alpha
const loggedIn = await log(s1b, { email: email('buyer1'), password: PASSWORD })
check('a correct login redirects home', loggedIn.status === 303 && redirectPath(loggedIn) === '/' && Boolean(s1b.cookie('payload-token')), `${loggedIn.status} ${loggedIn.location}`)
check('the guest cart was merged and its cookie cleared', s1b.cookie('cart') === undefined)
const merged = await s1b.get('/cart')
check('the account now has both books, without duplicates', merged.html.includes('Alpha Tales') && merged.html.includes('Beta Guide') && merged.html.includes('2 books'))
const s1c = guest({ cart: `${A},${B}` })
await log(s1c, { email: email('buyer1'), password: PASSWORD })
check('merging books that are already in the account adds no duplicates', (await s1c.get('/cart')).html.includes('2 books'))

const nextOk = await log(guest(), { email: email('buyer1'), password: PASSWORD, next: '/cart' })
check('login can return to a same-site page', redirectPath(nextOk) === '/cart', nextOk.location)
for (const evil of ['//evil.example', 'https://evil.example/x', '/\\evil.example', 'javascript:alert(1)', '/%0d%0aLocation:%20http://evil.example']) {
  const res = await log(guest(), { email: email('buyer1'), password: PASSWORD, next: evil })
  const loc = res.location ? new URL(res.location, BASE) : null
  check(`next=${evil.slice(0, 24)} cannot leave the site`, res.status === 303 && loc?.origin === new URL(BASE).origin, res.location)
}
const nextForm = await guest().get('/login?next=//evil.example')
check('the login page sanitizes next before rendering it', /name="next" value="\/"/.test(nextForm.html))
const anon = await guest().get('/account')
check('the account page needs a login and returns afterwards', anon.status >= 300 && anon.location?.includes('/login') && /next=(%2F|\/)account/.test(anon.location), anon.location)

const sessionCookie = s1b.raw.get('payload-token') ?? ''
const expiresAt = new Date(/expires=([^;]+)/i.exec(sessionCookie)?.[1] ?? 0).getTime()
check('the session cookie lasts about two hours and is HttpOnly', Math.abs(expiresAt - Date.now() - 2 * 3600 * 1000) < 300_000 && /httponly/i.test(sessionCookie) && /samesite=lax/i.test(sessionCookie), sessionCookie.replace(/payload-token=[^;]+/, 'payload-token=…'))
const crossSite = await s1b.get('/account', { headers: { 'Sec-Fetch-Site': 'cross-site', 'Sec-Fetch-Mode': 'cors' } })
check('a cross-site request does not carry the session', crossSite.status >= 300 && crossSite.location?.includes('/login'), `${crossSite.status}`)
const out = await submitForm(s1b, '/account', (f) => f.inputs.some((i) => i.type === 'hidden' && i.name.startsWith('$ACTION')) && f.html.includes('Log out'))
check('logging out redirects home and removes the session', out.status === 303 && !s1b.cookie('payload-token'), `${out.status}`)
check('the account page is closed again', (await s1b.get('/account')).status >= 300)
const s1d = guest()
await log(s1d, { email: email('buyer1'), password: PASSWORD })
check('the cart survives logging out and in again', (await s1d.get('/cart')).html.includes('2 books'))

// --- privacy through the API -------------------------------------------------------
console.log('\nCart privacy')
const t1 = await login('buyer1')
const t2 = await login('buyer2')
const own1 = await api('/api/cart-items?depth=0&limit=50', { token: t1 })
check('a buyer can read their own cart rows', own1.ok && own1.json.totalDocs === 2, JSON.stringify(own1.json?.totalDocs))
check('an anonymous visitor cannot read carts', (await api('/api/cart-items')).status === 403)
check("another buyer cannot see someone else's cart", (await api('/api/cart-items?depth=0', { token: t2 })).json?.totalDocs === 0)
check("the owner cannot read buyers' carts", (await api('/api/cart-items?depth=0', { token: ownerToken })).json?.totalDocs === 0)
check('a superadmin can', (await api('/api/cart-items?depth=0', { token: superToken })).json?.totalDocs >= 2)
const buyer1Id = meBuyer1.json.user.id
const buyer2Id = (await api('/api/users/me', { token: t2 })).json.user.id
const forgedOwner = await api('/api/cart-items', { method: 'POST', token: t2, body: { book: G, user: buyer1Id } })
check('a buyer cannot create cart rows for someone else', forgedOwner.ok && (forgedOwner.json.doc.user === buyer2Id || forgedOwner.json.doc.user?.id === buyer2Id), JSON.stringify(forgedOwner.json?.doc?.user))
check("the forged row did not land in the victim's cart", (await api('/api/cart-items?depth=0', { token: t1 })).json?.totalDocs === 2)
check('a draft cannot be added through the API', (await api('/api/cart-items', { method: 'POST', token: t2, body: { book: D } })).status === 400)
check('a duplicate cannot be added through the API', (await api('/api/cart-items', { method: 'POST', token: t2, body: { book: G } })).status === 400)
check('an anonymous visitor cannot add rows', (await api('/api/cart-items', { method: 'POST', body: { book: A } })).status === 403)
const row1 = own1.json.docs[0].id
check("rows cannot be edited", (await api(`/api/cart-items/${row1}`, { method: 'PATCH', token: t1, body: { book: G } })).status === 403)
const stolenDelete = await api(`/api/cart-items/${row1}`, { method: 'DELETE', token: t2 })
check("a buyer cannot delete someone else's row", !stolenDelete.ok && (await api('/api/cart-items?depth=0', { token: t1 })).json?.totalDocs === 2, `${stolenDelete.status}`)

// --- cart follows the catalog ------------------------------------------------------
console.log('\nCart and catalog')
const cartCountLabel = async (s) => /aria-label="Cart, (\d+) books?"/.exec((await s.get('/')).html)?.[1] ?? '0'
check('the header count matches before unpublishing', (await cartCountLabel(s1d)) === '2')
await api(`/api/books/${A}`, { method: 'PATCH', token: ownerToken, body: { status: 'draft' } })
const afterUnpublish = await s1d.get('/cart')
check('an unpublished book disappears from the cart', !afterUnpublish.html.includes('Alpha Tales') && afterUnpublish.html.includes('Beta Guide'))
check('and from the header count', (await cartCountLabel(s1d)) === '1')
await api(`/api/books/${A}`, { method: 'PATCH', token: ownerToken, body: { status: 'published' } })
check('republishing brings it back', (await s1d.get('/cart')).html.includes('Alpha Tales'))

const temp = await createBook(ownerToken, { title: 'Temporary Book', prices: [{ currency: 'IDR', amount: 50000 }, { currency: 'USD', amount: 399 }], publish: true })
const tempPage = await s1d.get('/books/temporary-book')
await submitForm(s1d, '/books/temporary-book', hasField('bookId', temp.doc.id), {}, { page: tempPage })
check('a third book is in the account cart', (await s1d.get('/cart')).html.includes('3 books'))
const delBook = await api(`/api/books/${temp.doc.id}`, { method: 'DELETE', token: ownerToken })
check('deleting a book that sits in carts succeeds', delBook.ok, `${delBook.status} ${JSON.stringify(delBook.json)}`)
check('and removes it from the cart', (await s1d.get('/cart')).html.includes('2 books'))

const delUser = await api(`/api/users/${buyer2Id}`, { method: 'DELETE', token: superToken })
check('deleting a user with cart rows succeeds', delUser.ok, `${delUser.status} ${JSON.stringify(delUser.json)}`)
const leftover = await api(`/api/cart-items?depth=0&where[user][equals]=${buyer2Id}`, { token: superToken })
check('and removes their cart rows', leftover.json?.totalDocs === 0)

// --- SEO ----------------------------------------------------------------------------------
console.log('\nPrivate pages')
for (const path of ['/cart', '/login', '/register']) {
  const res = await guest().get(path)
  check(`${path} is not indexed`, /<meta name="robots" content="noindex/.test(res.html), `${res.status}`)
}
const robots = await guest().get('/robots.txt')
check('robots.txt keeps crawlers out of private pages', ['/cart', '/account', '/login', '/register'].every((p) => robots.html.includes(`Disallow: ${p}`)))
const loginPage = await guest().get('/login')
check('form fields have labels and autocomplete hints', /for="email"/.test(loginPage.html) && /autocomplete="email"/i.test(loginPage.html) && /autocomplete="current-password"/i.test(loginPage.html))

summary()
