/**
 * Black-box test for orders and checkout (PR7): the order collections are closed to every API caller,
 * checkout computes everything on the server, only buyers can buy, unpaid orders expire after 24 hours,
 * the status can only follow the state machine, and entitlements gate downloads.
 * Forms are submitted the way a browser without JavaScript does it.
 *
 * Direct database access is used only to set up situations the storefront cannot create on its own
 * (an order older than 24 hours) and to read back what was stored. Run through the test runner:
 *
 *   npm test -- orders
 */
import pg from 'pg'

// The server already created the schema. Keep this process from trying to push it as well.
process.env.NODE_ENV = 'production'
// The Local API only needs a secret to start. Sessions are not verified here, so any value works.
process.env.PAYLOAD_SECRET ||= 'orders-test-suite-secret-not-used-for-anything'

import { api, BASE, check, createBook, email, login, mkUser, PASSWORD, summary } from './lib/helpers.mjs'
import { hasField, Session, submitForm } from './lib/web.mjs'

console.log(`Testing ${BASE}\n`)

const db = new pg.Client({ connectionString: process.env.DATABASE_URL })
await db.connect()
const sql = async (text, params = []) => (await db.query(text, params)).rows
const orderRows = (userId) => sql('select * from orders where user_id = $1 order by id', [userId])
const itemRows = (orderId) => sql('select * from order_items where order_id = $1 order by id', [orderId])

// Server-side code paths (hooks and the state machine) are exercised through the Local API.
const { getPayload } = await import('payload')
const config = (await import('../src/payload.config.ts')).default
const payload = await getPayload({ config })
const rejects = async (promise) => {
  try {
    await promise
    return null
  } catch (error) {
    return error instanceof Error ? error.message : String(error)
  }
}

const orderNumberOf = (res) => res.location?.match(/\/orders\/(CS-[0-9A-HJKMNP-TV-Z]{10})(?:$|\?)/)?.[1] ?? null
const isCheckoutForm = (f) =>
  f.inputs.some((i) => i.name?.startsWith('$ACTION_ID')) && !hasField('bookId')(f) && !f.buttons.some((b) => b.name === 'locale')
// The order page has two forms with an order number: "Pay now" first, "Cancel order" last.
const isCancelForm = (f, _i, all) => hasField('orderNumber')(f) && all.filter(hasField('orderNumber')).at(-1) === f
const checkout = (s, fields = {}) => submitForm(s, '/cart', isCheckoutForm, fields)
const addBook = (s, book) => submitForm(s, `/books/${book.slug}`, hasField('bookId', book.id), {})

// --- setup ----------------------------------------------------------------------
const first = await api('/api/users/first-register', { method: 'POST', body: mkUser('superadmin') })
if (!first.ok) {
  console.log('Could not create the administrator', JSON.stringify(first.json))
  process.exit(2)
}
const superToken = first.json.token
await api('/api/users', { method: 'POST', token: superToken, body: mkUser('owner', { role: 'owner' }) })
const ownerToken = await login('owner')

const mk = async (title, prices, extra = {}) => {
  const r = await createBook(ownerToken, { title, prices, publish: true, ...extra })
  if (!r.ok) throw new Error(`could not create ${title}: ${JSON.stringify(r.json)}`)
  return { id: r.doc.id, slug: r.doc.slug }
}
const A = await mk('Alpha Tales', [{ currency: 'IDR', amount: 149000 }, { currency: 'USD', amount: 999 }])
const B = await mk('Beta Guide', [{ currency: 'IDR', amount: 85000 }])
const G = await mk('Gamma Notes', [{ currency: 'USD', amount: 1500 }])
const E = await mk('Epsilon Eats', [{ currency: 'IDR', amount: 50000 }, { currency: 'USD', amount: 500 }])
const F = await mk('Zeta Bakes', [{ currency: 'IDR', amount: 70000 }, { currency: 'USD', amount: 700 }])
console.log('Setup: five published books\n')

async function makeBuyer(label, locale = 'en') {
  await api('/api/users', { method: 'POST', body: mkUser(label) })
  const r = await api('/api/users/login', { method: 'POST', body: { email: email(label), password: PASSWORD } })
  const s = new Session({ locale })
  await submitForm(s, '/login', hasField('email'), { email: email(label), password: PASSWORD })
  return { s, id: r.json.user.id, token: r.json.token, label }
}
const b1 = await makeBuyer('buyer1')
const b2 = await makeBuyer('buyer2')

// --- closed to every API caller ----------------------------------------------------
console.log('Order collections are closed to the API')
for (const collection of ['orders', 'order-items', 'entitlements']) {
  check(`guests cannot read ${collection}`, (await api(`/api/${collection}`)).status === 403)
  for (const [who, token] of [['the owner', ownerToken], ['a superadmin', superToken]]) {
    const created = await api(`/api/${collection}`, { method: 'POST', token, body: { status: 'paid' } })
    check(`${who} cannot create ${collection}`, created.status === 403, String(created.status))
    check(`${who} cannot edit ${collection}`, (await api(`/api/${collection}/1`, { method: 'PATCH', token, body: { status: 'paid' } })).status === 403)
    check(`${who} cannot delete ${collection}`, (await api(`/api/${collection}/1`, { method: 'DELETE', token })).status === 403)
  }
}

// --- checkout: who may buy -------------------------------------------------------
console.log('\nWho may check out')
{
  const guest = new Session({ locale: 'en' })
  await addBook(guest, A)
  const res = await checkout(guest)
  check('a guest is sent to log in', res.status === 303 && res.location?.startsWith('/login?next='), `${res.status} ${res.location}`)
  check('the guest cart is untouched', decodeURIComponent(guest.cookie('cart') ?? '') === String(A.id))
  const cartPage = await guest.get('/cart')
  check('the guest sees "Log in to check out"', cartPage.html.includes('Log in to check out'))
}
{
  const owner = new Session({ locale: 'en' })
  await submitForm(owner, '/login', hasField('email'), { email: email('owner'), password: PASSWORD })
  await addBook(owner, A)
  const cartPage = await owner.get('/cart')
  check('staff see why they cannot buy', cartPage.html.includes('cannot buy books'))
  check('the checkout button is disabled for staff', /<button[^>]*disabled[^>]*>\s*Checkout/.test(cartPage.html))
  const res = await checkout(owner)
  check('a staff checkout is refused', res.status === 303 && res.location === '/cart?checkout=not-buyer', `${res.status} ${res.location}`)
  const ownerRow = await sql('select id from users where email = $1', [email('owner')])
  check('no order was created for staff', (await orderRows(ownerRow[0].id)).length === 0)
  const refused = await owner.get('/cart?checkout=not-buyer')
  check('the refusal is explained on the cart page', refused.html.includes('role="alert"') && refused.html.includes('cannot buy books'))
}

// --- checkout: computed on the server --------------------------------------------
console.log('\nServer-side checkout (English, USD)')
await addBook(b1.s, A)
b1.s.set('locale', 'id')
await addBook(b1.s, B) // IDR only: it can only be added from the Indonesian storefront
b1.s.set('locale', 'en')
await addBook(b1.s, G)
const cartEn = await b1.s.get('/cart')
check('the cart flags the book that has no USD price', cartEn.html.includes('Not available in USD'))
const co1 = await checkout(b1.s, { total: '1', currency: 'IDR', status: 'paid', user: '1', price: '1' })
const n1 = orderNumberOf(co1)
check('checkout redirects to the new order', co1.status === 303 && n1 !== null, `${co1.status} ${co1.location}`)
const [o1] = await orderRows(b1.id)
check('the order is pending, in USD, owned by the buyer', o1?.status === 'pending' && o1.currency === 'USD' && o1.user_id === b1.id, JSON.stringify(o1))
check('the total is computed from the catalog (999 + 1500 cents), ignoring forged fields', Number(o1?.total) === 2499, String(o1?.total))
check('a forged "paid" status was ignored and paid_at is empty', o1?.status === 'pending' && o1.paid_at === null)
const items1 = await itemRows(o1.id)
check('only the two USD books are on the order', items1.length === 2 && items1.map((i) => i.book_id).sort().join() === [A.id, G.id].sort().join())
check('lines snapshot title, authors and price', items1.some((i) => i.title === 'Alpha Tales' && Number(i.unit_amount) === 999 && i.authors === 'Test Author'))
const [ttl] = await sql('select extract(epoch from (expires_at - created_at)) as s from orders where id = $1', [o1.id])
check('the order expires 24 hours after it is placed', Math.abs(Number(ttl.s) - 86400) < 5, String(ttl.s))
check('the order number is unguessable CS- plus 10 characters', /^CS-[0-9A-HJKMNP-TV-Z]{10}$/.test(o1.order_number))
check('the cart is kept until the order is paid', (await b1.s.get('/cart')).html.includes('Alpha Tales'))

console.log('\nIdempotent checkout')
const again = await checkout(b1.s)
check('checking out the same basket again returns the same order', orderNumberOf(again) === n1, `${again.location}`)
check('no duplicate order was created', (await orderRows(b1.id)).length === 1)
await addBook(b1.s, E)
const co1b = await checkout(b1.s)
check('a different basket creates a new order', orderNumberOf(co1b) && orderNumberOf(co1b) !== n1)
check('the buyer now has two pending orders', (await orderRows(b1.id)).length === 2)

console.log('\nIndonesian buyer pays in rupiah')
const b3 = await makeBuyer('buyer3', 'id')
await addBook(b3.s, A)
await addBook(b3.s, B)
b3.s.set('locale', 'en')
await addBook(b3.s, G) // USD only: it can only be added from the English storefront
b3.s.set('locale', 'id')
const co3 = await checkout(b3.s)
const [o3] = await orderRows(b3.id)
check('the currency follows the language', co3.status === 303 && o3?.currency === 'IDR')
check('the IDR total is 149000 + 85000', Number(o3?.total) === 234000, String(o3?.total))
check('the USD-only book is left out', (await itemRows(o3.id)).length === 2)

console.log('\nPrice changes between cart and checkout')
const b4 = await makeBuyer('buyer4', 'id')
await addBook(b4.s, F)
const patched = await api(`/api/books/${F.id}`, {
  method: 'PATCH',
  token: ownerToken,
  body: { prices: [{ currency: 'IDR', amount: 99000 }, { currency: 'USD', amount: 700 }] },
})
check('setup: the owner changed the price', patched.ok, JSON.stringify(patched.json?.errors))
await checkout(b4.s)
const [o4] = await orderRows(b4.id)
check('checkout charges the current catalog price', Number(o4?.total) === 99000, String(o4?.total))

console.log('\nLimits')
const b5 = await makeBuyer('buyer5')
for (let i = 0; i < 5; i++) {
  await sql(
    `insert into orders (order_number, user_id, status, currency, total, expires_at, updated_at, created_at)
     values ($1, $2, 'pending', 'USD', 100, now() + interval '24 hours', now(), now())`,
    [`CS-FILLER000${i}`, b5.id],
  )
}
await addBook(b5.s, A)
const capped = await checkout(b5.s)
check('a sixth unpaid order is refused', capped.location === '/cart?checkout=too-many-pending', capped.location ?? '')
check('the refusal names the limit', (await b5.s.get(capped.location)).html.includes('5 unpaid orders'))
check('no sixth order exists', (await orderRows(b5.id)).length === 5)

// --- ownership ------------------------------------------------------------------------
console.log('\nEntitlements')
const b6 = await makeBuyer('buyer6')
const grant = (userId, bookId, orderId) =>
  payload.create({
    collection: 'entitlements',
    data: { user: userId, book: bookId, order: orderId, status: 'active', grantedAt: new Date().toISOString() },
    overrideAccess: true,
  })
// An entitlement needs an order: borrow buyer6's own pending order, created through checkout.
await addBook(b6.s, E)
await checkout(b6.s)
const [o6seed] = await orderRows(b6.id)
const e6 = await grant(b6.id, E.id, o6seed.id)
check('server code can grant an entitlement', e6.status === 'active')
const dup = await rejects(grant(b6.id, E.id, o6seed.id))
check('one entitlement per user and book', dup !== null, 'a duplicate was accepted')
check('buyers can read their own entitlements', (await api('/api/entitlements', { token: b6.token })).json?.totalDocs === 1)
check('buyers cannot see anyone else\'s entitlements', (await api('/api/entitlements', { token: b1.token })).json?.totalDocs === 0)

const ownedCart = await b6.s.get('/cart')
check('an owned book is labelled in the cart', ownedCart.html.includes('In your library'))
check('an owned book shows no price and is explained', !ownedCart.html.includes('$5.00') && ownedCart.html.includes('Books you already own are not charged again.'))
const ownedOnly = await checkout(b6.s)
check('a basket with nothing left to buy is refused', ownedOnly.location === '/cart?checkout=empty', ownedOnly.location ?? '')
check('the refusal is explained', (await b6.s.get('/cart?checkout=empty')).html.includes('Nothing to check out'))
await addBook(b6.s, F)
await checkout(b6.s)
const o6 = (await orderRows(b6.id)).at(-1)
const items6 = await itemRows(o6.id)
check('checkout skips the owned book and charges only the new one', items6.length === 1 && items6[0].book_id === F.id && Number(o6.total) === 700, JSON.stringify(items6.map((i) => i.book_id)))

console.log('\nEntitlements gate downloads')
const files = await api(`/api/book-files?where[book][equals]=${E.id}`, { token: ownerToken })
const fileId = files.json?.docs?.[0]?.id
check('setup: the book has a file', Boolean(fileId))
const dl = (token) => api(`/api/book-files/${fileId}/download`, { token })
check('a buyer who owns the book gets a signed URL', (await dl(b6.token)).json?.url?.includes('X-Amz-Signature') === true)
check('a buyer who does not own it gets 404', (await dl(b1.token)).status === 404)
await payload.update({ collection: 'entitlements', id: e6.id, data: { status: 'revoked' }, overrideAccess: true })
const [revoked] = await sql('select status, revoked_at from entitlements where id = $1', [e6.id])
check('revoking stamps revoked_at', revoked.status === 'revoked' && revoked.revoked_at !== null)
check('after a revoke the download is refused again', (await dl(b6.token)).status === 404)
const delEnt = await rejects(payload.delete({ collection: 'entitlements', id: e6.id, overrideAccess: true }))
check('entitlements cannot be deleted, even by server code', delEnt !== null)

// --- reading orders ----------------------------------------------------------------------
console.log('\nOrder pages')
const list1 = await b1.s.get('/orders')
check('the buyer sees their orders', list1.status === 200 && list1.html.includes(n1))
check('the list shows the total and the status', list1.html.includes('$24.99') && list1.html.includes('Awaiting payment'))
check('the list never shows other buyers\' orders', !list1.html.includes(o3.order_number))
const detail = await b1.s.get(`/orders/${n1}`)
check('the order page shows lines, total and deadline', detail.status === 200 && detail.html.includes('Alpha Tales') && detail.html.includes('Gamma Notes') && detail.html.includes('$24.99') && detail.html.includes('Pay before'))
check('the order page is not indexable', detail.html.includes('noindex'))
check("another buyer cannot open it (404)", (await b2.s.get(`/orders/${n1}`)).status === 404)
check('staff cannot open a buyer order through the storefront page (404)', await (async () => {
  const owner = new Session({ locale: 'en' })
  await submitForm(owner, '/login', hasField('email'), { email: email('owner'), password: PASSWORD })
  return (await owner.get(`/orders/${n1}`)).status === 404
})())
const anon = await new Session({ locale: 'en' }).get(`/orders/${n1}`)
check('a guest is sent to log in', anon.status === 307 && anon.location?.startsWith('/login'), `${anon.status} ${anon.location}`)
check('a malformed order number is a 404', (await b1.s.get('/orders/not-an-order')).status === 404)
check('buyers can read only their own orders through the API', (await api('/api/orders', { token: b1.token })).json?.docs?.every((d) => d.user === b1.id || d.user?.id === b1.id))
check('and only their own order lines', (await api('/api/order-items', { token: b2.token })).json?.totalDocs === 0)
check('the owner can read every order', (await api('/api/orders?limit=100', { token: ownerToken })).json?.totalDocs >= 8)
check('/orders is excluded in robots.txt', (await (await fetch(`${BASE}/robots.txt`)).text()).includes('Disallow: /orders'))
check('the account page links to the orders', (await b1.s.get('/account')).html.includes('href="/orders"'))
check('an empty list says so', (await b2.s.get('/orders')).html.includes('not placed any orders'))

// --- cancel -----------------------------------------------------------------------------------
console.log('\nCancelling')
await addBook(b2.s, A)
const coB2 = await checkout(b2.s)
const nB2 = orderNumberOf(coB2)
const forged = await submitForm(b1.s, `/orders/${n1}`, isCancelForm, { orderNumber: nB2 })
check("a forged form cannot cancel someone else's order", (await sql('select status from orders where order_number = $1', [nB2]))[0].status === 'pending', String(forged.status))
const cancelled = await submitForm(b1.s, `/orders/${n1}`, isCancelForm, {})
check('a buyer can cancel their own unpaid order', (await sql('select status from orders where order_number = $1', [n1]))[0].status === 'cancelled', String(cancelled.status))
const cancelledPage = await b1.s.get(`/orders/${n1}`)
check('the page says it was cancelled and offers no cancel button', cancelledPage.html.includes('You cancelled this order') && !cancelledPage.html.includes('Cancel order'))
await submitForm(b1.s, `/orders/${n1}`, isCancelForm, {}, { page: detail }) // stale form
check('cancelling twice changes nothing', (await sql('select status from orders where order_number = $1', [n1]))[0].status === 'cancelled')

// --- expiry --------------------------------------------------------------------------------------
console.log('\nExpiry after 24 hours')
const b8 = await makeBuyer('buyer8')
await addBook(b8.s, A)
const nB8 = orderNumberOf(await checkout(b8.s))
await sql("update orders set expires_at = now() - interval '1 minute' where order_number = $1", [nB8])
check('before anyone looks, the stored status is still pending', (await sql('select status from orders where order_number = $1', [nB8]))[0].status === 'pending')
const expiredPage = await b8.s.get(`/orders/${nB8}`)
check('opening the order shows it as expired', expiredPage.html.includes('Expired') && expiredPage.html.includes('This order expired'))
check('the status was stored as expired', (await sql('select status from orders where order_number = $1', [nB8]))[0].status === 'expired')
check('an expired order offers no cancel button', !expiredPage.html.includes('Cancel order'))
const renewed = orderNumberOf(await checkout(b8.s))
check('checking out again creates a fresh order instead of reusing the expired one', renewed !== null && renewed !== nB8)

// --- state machine ------------------------------------------------------------------------------------
console.log('\nStatus changes follow the state machine')
const idOf = async (n) => (await sql('select id from orders where order_number = $1', [n]))[0].id
const set = (id, data) => rejects(payload.update({ collection: 'orders', id, data, overrideAccess: true }))
const smId = await idOf(nB2)
check('pending can become paid', (await set(smId, { status: 'paid' })) === null)
const [paid] = await sql('select status, paid_at from orders where id = $1', [smId])
check('paying stamps paid_at', paid.status === 'paid' && paid.paid_at !== null)
check('paid cannot go back to pending', (await set(smId, { status: 'pending' })) !== null)
check('paid cannot become expired or cancelled', (await set(smId, { status: 'expired' })) !== null && (await set(smId, { status: 'cancelled' })) !== null)
check('the total cannot be edited', (await set(smId, { total: 1 })) !== null)
check('the currency cannot be edited', (await set(smId, { currency: 'IDR' })) !== null)
check('the order cannot be moved to another account', (await set(smId, { user: b1.id })) !== null)
check('the expiry cannot be edited', (await set(smId, { expiresAt: new Date(Date.now() + 1e9).toISOString() })) !== null)
check('the order number cannot be edited', (await set(smId, { orderNumber: 'CS-0000000000' })) !== null)
check('paid is final: there is no refunded status', (await set(smId, { status: 'refunded' })) !== null)
const expId = await idOf(nB8)
check('an expired order cannot go back to pending', (await set(expId, { status: 'pending' })) !== null)
check('but money that arrives late still pays it', (await set(expId, { status: 'paid' })) === null)
const cancId = await idOf(n1)
check('the same goes for a cancelled order', (await set(cancId, { status: 'pending' })) !== null && (await set(cancId, { status: 'paid' })) === null)
const createPaid = await rejects(
  payload.create({
    collection: 'orders',
    data: { orderNumber: 'CS-ABCDEFGHJK', user: b1.id, status: 'paid', currency: 'USD', total: 1, expiresAt: new Date().toISOString() },
    overrideAccess: true,
  }),
)
check('an order cannot be created already paid', createPaid !== null)
check('orders cannot be deleted, even by server code', (await rejects(payload.delete({ collection: 'orders', id: smId, overrideAccess: true }))) !== null)
const bulk = await payload.delete({ collection: 'order-items', where: { order: { equals: smId } }, overrideAccess: true })
check('order lines cannot be deleted', bulk.errors.length > 0 && bulk.docs.length === 0 && (await itemRows(smId)).length > 0, JSON.stringify(bulk.errors))

// --- protecting history ----------------------------------------------------------------------------------
console.log('\nHistory is protected')
const delUser = await api(`/api/users/${b1.id}`, { method: 'DELETE', token: superToken })
check('an account with orders cannot be deleted', delUser.status >= 400 && JSON.stringify(delUser.json).includes('has orders'), `${delUser.status} ${JSON.stringify(delUser.json)}`)
check('the account still exists', (await sql('select 1 from users where id = $1', [b1.id])).length === 1)
const delBook = await api(`/api/books/${A.id}`, { method: 'DELETE', token: ownerToken })
check('a book that was ordered cannot be deleted', delBook.status >= 400 && JSON.stringify(delBook.json).includes('Unpublish'), `${delBook.status} ${JSON.stringify(delBook.json)}`)
const spare = await mk('Unsold Spare', [{ currency: 'IDR', amount: 10000 }])
check('a book nobody ordered can still be deleted', (await api(`/api/books/${spare.id}`, { method: 'DELETE', token: ownerToken })).ok)
const b9 = await makeBuyer('buyer9')
check('an account without orders can still be deleted', (await api(`/api/users/${b9.id}`, { method: 'DELETE', token: superToken })).ok)

await payload.destroy?.()
await db.end()
summary()
