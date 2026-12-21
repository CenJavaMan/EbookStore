/**
 * Fills a database with dummy ACTIVITY so the admin panel, the sales report and the library have something to
 * show: customers, carts, orders in every status, payments, payment events, library entries and a few books in
 * unusual states (draft, PDF only, EPUB only). Everything is invented.
 *
 *   npm run seed:activity                    add the dummy activity
 *   npm run seed:activity -- --remove        delete ONLY what this script created
 *
 * Needs published books first (npm run seed:demo) and an existing administrator account.
 *
 * Safety: a database that is not on this machine is refused unless you pass --allow-remote. Nothing that is
 * not marked as dummy data (emails ending in @dummy.cookshelf.test) is ever changed or removed.
 * To log in as one of the dummy customers, set SEED_BUYER_PASSWORD before seeding; otherwise each gets a
 * random password nobody knows.
 */
import { randomBytes } from 'node:crypto'

import nextEnv from '@next/env'

import { makeCover, makeEpub, makePdf, slugify } from './lib/demo-data.mjs'

nextEnv.loadEnvConfig(process.cwd(), false, { info() {}, error: console.error })

const DOMAIN = '@dummy.cookshelf.test'
const EXTRA_PUBLISHER = 'Dummy Press'
const DAY = 86_400_000
const HOUR = 3_600_000
const TTL = 24 * HOUR

const dbUrl = process.env.DATABASE_URL || ''
const isLocal = /^postgres(ql)?:\/\/[^@]*@(localhost|127\.0\.0\.1|\[::1\])([:/]|$)/.test(dbUrl)
if (!dbUrl) {
  console.error('DATABASE_URL is not set.')
  process.exit(1)
}
if (!isLocal && !process.argv.includes('--allow-remote')) {
  console.error(`The database is on ${new URL(dbUrl).host}, not on this machine. Pass --allow-remote if you really mean to add dummy data there.`)
  process.exit(1)
}

// Outside production Payload "pushes" schema changes straight into the database. That must never happen to a
// deployed database (it is managed by migrations), so run in production mode for anything that is not local.
if (!isLocal) process.env.NODE_ENV = 'production'

const { getPayload } = await import('payload')
const { sql } = await import('@payloadcms/db-postgres')
const { default: config } = await import('../src/payload.config.ts')
const payload = await getPayload({ config })

// A long run against a remote database can lose a connection. Every Payload write is one transaction, so a
// dropped one did not happen and can simply be tried again.
payload.db.pool?.on('error', () => {})
const TRANSIENT = /terminated|ECONNRESET|ECONNREFUSED|ETIMEDOUT|EPIPE|ENOTFOUND|EAI_AGAIN|connection/i
const retry = async (operation) => {
  for (let attempt = 1; ; attempt++) {
    try {
      return await operation()
    } catch (error) {
      const why = [error?.message, error?.code, error?.cause?.message, error?.cause?.code].join(' ')
      if (attempt >= 6 || !TRANSIENT.test(why)) throw error
      console.warn(`  connection dropped, trying again (${attempt})`)
      await new Promise((resolve) => setTimeout(resolve, attempt * 2000))
    }
  }
}
for (const name of ['create', 'update', 'find', 'findByID', 'count', 'delete']) {
  const original = payload[name].bind(payload)
  // Fresh copies per attempt: Payload writes into the objects it is given.
  payload[name] = (args) => retry(() => original({ ...args, ...(args.data ? { data: { ...args.data } } : {}), ...(args.context ? { context: { ...args.context } } : {}) }))
}
const run = (query) => retry(async () => (await payload.db.drizzle.execute(query)).rows)
// A NEW object for every call: the storage plugin writes a "skip the upload" flag into req.context, so a shared
// context object would silently leave later covers and ebook files out of storage.
const quiet = () => ({ overrideAccess: true, depth: 0, context: { skipRevalidate: true } })

const dummyUsers = async () => (await payload.find({ collection: 'users', where: { email: { like: DOMAIN } }, limit: 500, pagination: false, depth: 0, ...quiet() })).docs

// --- remove ------------------------------------------------------------------------------------
if (process.argv.includes('--remove')) {
  const users = await dummyUsers()
  if (users.length) {
    const ids = sql.join(users.map((u) => sql`${u.id}`), sql`, `)
    const orders = sql`select id from orders where user_id in (${ids})`
    // Orders, payments and events refuse deletion through the application on purpose, so these rows (dummy
    // ones only, selected through the dummy accounts) are removed in the database, children first.
    await run(sql`delete from payment_events where order_id in (${orders})`)
    await run(sql`delete from payments where order_id in (${orders})`)
    await run(sql`delete from entitlements where user_id in (${ids})`)
    await run(sql`delete from order_items where order_id in (${orders})`)
    await run(sql`delete from orders where user_id in (${ids})`)
    await run(sql`delete from cart_items where user_id in (${ids})`)
    for (const user of users) await payload.delete({ collection: 'users', id: user.id, ...quiet() })
  }
  const extra = await payload.find({ collection: 'books', where: { publisher: { equals: EXTRA_PUBLISHER } }, limit: 50, depth: 0, ...quiet() })
  let books = 0
  for (const book of extra.docs) {
    const cover = typeof book.cover === 'object' ? book.cover?.id : book.cover
    try {
      await payload.delete({ collection: 'books', id: book.id, ...quiet() })
      if (cover) await payload.delete({ collection: 'covers', id: cover, ...quiet() }).catch(() => {})
      books++
    } catch (error) {
      console.warn(`  kept "${book.title}": ${error.message}`)
    }
  }
  console.log(`Removed ${users.length} dummy customers with their carts, orders, payments and library entries, and ${books} dummy books.`)
  process.exit(0)
}

// --- preconditions -----------------------------------------------------------------------------
if ((await payload.count({ collection: 'users', ...quiet() })).totalDocs === 0) {
  console.error('Create the administrator account first (open /admin): the first account ever created becomes the superadmin.')
  process.exit(1)
}
if ((await dummyUsers()).length) {
  console.error('Dummy activity already exists. Remove it first:  npm run seed:activity -- --remove')
  process.exit(1)
}

// A fixed sequence of "random" numbers, so every run produces the same picture.
let state = 20261220
const random = () => {
  state = (Math.imul(state, 1664525) + 1013904223) >>> 0
  return state / 4294967296
}
const between = (min, max) => min + Math.floor(random() * (max - min + 1))
const pick = (list) => list[Math.floor(random() * list.length)]

const now = Date.now()
const iso = (time) => new Date(time).toISOString()

// --- books in unusual states ---------------------------------------------------------------------
const categories = (await payload.find({ collection: 'categories', limit: 50, depth: 0, ...quiet() })).docs
const EXTRA_BOOKS = [
  { title: 'Fermentation Diaries', files: [], cover: false, publish: false, idr: 129000, usd: 999 },
  { title: 'The Noodle Atlas', files: ['pdf', 'epub'], cover: true, publish: false, idr: 139000, usd: 1099 },
  { title: 'Market Morning Breakfasts', files: ['pdf'], cover: true, publish: true, idr: 79000, usd: 599 },
  { title: 'Weekend Grill Notes', files: ['epub'], cover: true, publish: true, idr: 99000, usd: 799 },
]
let extraBooks = 0
for (const extra of EXTRA_BOOKS) {
  const slug = slugify(extra.title)
  if ((await payload.count({ collection: 'books', where: { slug: { equals: slug } }, ...quiet() })).totalDocs) continue
  const source = { title: extra.title, authors: ['Dummy Author'], description: 'A sample book for trying out the admin panel. The text is invented.' }
  const book = await payload.create({
    collection: 'books',
    data: {
      ...source,
      prices: [{ currency: 'IDR', amount: extra.idr }, { currency: 'USD', amount: extra.usd }],
      categories: categories.length ? [pick(categories).id] : [],
      language: 'en',
      pageCount: between(90, 260),
      publisher: EXTRA_PUBLISHER,
      status: 'draft',
    },
    ...quiet(),
  })
  for (const ext of extra.files) {
    const data = ext === 'pdf' ? makePdf(source) : makeEpub(source)
    const mimetype = ext === 'pdf' ? 'application/pdf' : 'application/epub+zip'
    await payload.create({ collection: 'book-files', data: { book: book.id }, file: { data, mimetype, name: `${slug}.${ext}`, size: data.length }, ...quiet() })
  }
  if (extra.cover) {
    const png = await makeCover(extra.title, source.authors, ['#3f2d20', '#f3d9b1'])
    const cover = await payload.create({ collection: 'covers', data: { alt: `Cover of ${extra.title}` }, file: { data: png, mimetype: 'image/png', name: `${slug}.png`, size: png.length }, ...quiet() })
    await payload.update({ collection: 'books', id: book.id, data: { cover: cover.id, ...(extra.publish ? { status: 'published' } : {}) }, ...quiet() })
  }
  extraBooks++
}

const books = (await payload.find({ collection: 'books', where: { status: { equals: 'published' } }, limit: 200, pagination: false, depth: 0, ...quiet() })).docs
if (books.length < 6) {
  console.error('Not enough published books. Run "npm run seed:demo" first.')
  process.exit(1)
}
const priceOf = (book, currency) => book.prices?.find((p) => p.currency === currency)?.amount

// --- customers -----------------------------------------------------------------------------------
// [name, currency they shop in]
const PEOPLE = [
  ['Ayu Lestari', 'IDR'], ['Bagus Pratama', 'IDR'], ['Citra Anggraini', 'IDR'], ['Dimas Saputra', 'IDR'], ['Eka Wijaya', 'IDR'],
  ['Fajar Nugroho', 'IDR'], ['Gita Permata', 'IDR'], ['Hendra Gunawan', 'IDR'], ['Indah Maharani', 'IDR'], ['Joko Susilo', 'IDR'],
  ['Kartika Sari', 'IDR'], ['Lukman Hakim', 'IDR'], ['Maya Puspita', 'IDR'], ['Nanda Kusuma', 'IDR'], ['Oki Ramadhan', 'IDR'],
  ['Putri Amelia', 'IDR'], ['Rizky Aditya', 'IDR'], ['Sinta Oktaviani', 'IDR'], ['Teguh Firmansyah', 'IDR'], ['Wulan Safitri', 'IDR'],
  ['Alice Morgan', 'USD'], ['Ben Carter', 'USD'], ['Chloe Nguyen', 'USD'], ['Daniel Okafor', 'USD'], ['Emma Larsson', 'USD'],
  ['Felix Romero', 'USD'], ['Grace Kim', 'USD'], ['Hugo Martin', 'USD'], ['Isla Thompson', 'USD'], ['Jonas Weber', 'USD'],
  ['Kira Novak', 'USD'], ['Liam O Brien', 'USD'], ['Mira Haddad', 'USD'], ['Noah Fischer', 'USD'],
  // These only browse: two with a full cart, two that never did anything.
  ['Omar Cart', 'USD'], ['Prita Keranjang', 'IDR'], ['Quinn Visitor', 'USD'], ['Ratih Pengunjung', 'IDR'],
]

const password = process.env.SEED_BUYER_PASSWORD
if (password && password.length < 12) {
  console.error('SEED_BUYER_PASSWORD must be at least 12 characters.')
  process.exit(1)
}

const buyers = []
for (const [index, [name, currency]] of PEOPLE.entries()) {
  const email = `${slugify(name).replace(/-/g, '.')}${DOMAIN}`
  const user = await payload.create({ collection: 'users', data: { name, email, password: password || randomBytes(18).toString('base64url') }, ...quiet() })
  // Registrations spread over the last 90 days, a few very recent.
  const joined = now - (index % 9 === 0 ? between(0, 5) : between(6, 95)) * DAY - between(0, 20) * HOUR
  await run(sql`update users set created_at = ${iso(joined)}::timestamptz, updated_at = ${iso(joined)}::timestamptz where id = ${user.id}`)
  buyers.push({ ...user, currency, joined, owned: new Map() })
}
const shoppers = buyers.slice(0, -4)

// --- orders, payments, events, library -------------------------------------------------------------
const counts = { orders: 0, payments: 0, events: 0, entitlements: 0, carts: 0, status: {} }

const event = async (order, payment, type, outcome, at) => {
  const row = await payload.create({ collection: 'payment-events', data: { provider: 'simulator', eventId: `evt_${randomBytes(12).toString('hex')}`, type, reference: payment.reference, order: order.id, outcome }, ...quiet() })
  await run(sql`update payment_events set created_at = ${iso(at)}::timestamptz, updated_at = ${iso(at)}::timestamptz where id = ${row.id}`)
  counts.events++
}

async function createPayment(order, at) {
  const reference = `sim_${randomBytes(12).toString('hex')}`
  const payment = await payload.create({
    collection: 'payments',
    data: { order: order.id, provider: 'simulator', reference, redirectUrl: `/pay/simulator/${reference}`, amount: order.total, currency: order.currency, status: 'pending' },
    ...quiet(),
  })
  await run(sql`update payments set created_at = ${iso(at)}::timestamptz, updated_at = ${iso(at)}::timestamptz where id = ${payment.id}`)
  counts.payments++
  return payment
}
const setPayment = (payment, status) => payload.update({ collection: 'payments', id: payment.id, data: { status }, ...quiet() })
const setOrder = (order, status) => payload.update({ collection: 'orders', id: order.id, data: { status }, ...quiet() })

async function grant(buyer, order, items, at) {
  for (const item of items) {
    const known = buyer.owned.get(item.book.id)
    let id = known
    if (known) {
      // Bought again after a refund: the same library entry comes back to life.
      await payload.update({ collection: 'entitlements', id: known, data: { status: 'active', order: order.id, grantedAt: iso(at), revokedAt: null }, ...quiet() })
    } else {
      id = (await payload.create({ collection: 'entitlements', data: { user: buyer.id, book: item.book.id, order: order.id, status: 'active', grantedAt: iso(at) }, ...quiet() })).id
      buyer.owned.set(item.book.id, id)
      counts.entitlements++
    }
    await run(sql`update entitlements set created_at = ${iso(at)}::timestamptz where id = ${id}`)
  }
}

/** Creates one order in the given final state, with everything that state implies. Returns false if it could not. */
async function makeOrder(buyer, scenario, createdAt, { books: wanted, rebuy } = {}) {
  const currency = buyer.currency
  const sellable = books.filter((b) => priceOf(b, currency) !== undefined && (rebuy || !buyer.owned.has(b.id)))
  const chosen = wanted ?? []
  const size = wanted ? wanted.length : [1, 1, 1, 2, 2, 3][between(0, 5)]
  while (chosen.length < size && sellable.length > chosen.length) {
    const book = pick(sellable)
    if (!chosen.includes(book)) chosen.push(book)
  }
  if (!chosen.length) return false
  const items = chosen.map((book) => ({ book, amount: priceOf(book, currency) }))
  const total = items.reduce((sum, item) => sum + item.amount, 0)

  const order = await payload.create({
    collection: 'orders',
    data: { user: buyer.id, currency, total, status: 'pending', expiresAt: iso(createdAt + TTL) },
    ...quiet(),
  })
  for (const item of items) {
    const row = await payload.create({ collection: 'order-items', data: { order: order.id, book: item.book.id, title: item.book.title, authors: item.book.authors.join(', '), unitAmount: item.amount }, ...quiet() })
    await run(sql`update order_items set created_at = ${iso(createdAt)}::timestamptz where id = ${row.id}`)
  }

  const payAt = createdAt + between(2, 90) * 60_000
  let paidAt = null
  if (scenario === 'paid' || scenario === 'refunded') {
    const payment = await createPayment(order, createdAt + 60_000)
    await setPayment(payment, 'succeeded')
    await setOrder(order, 'paid')
    paidAt = Math.min(payAt, now - 60_000)
    await grant(buyer, order, items, paidAt)
    await event(order, payment, 'payment.succeeded', 'applied: Order paid and access granted.', paidAt)
    if (scenario === 'refunded') {
      const refundAt = Math.min(paidAt + between(1, 4) * DAY, now - 30_000)
      await setPayment(payment, 'refunded')
      await setOrder(order, 'refunded')
      for (const item of items) {
        const id = buyer.owned.get(item.book.id)
        await payload.update({ collection: 'entitlements', id, data: { status: 'revoked', revokedAt: iso(refundAt) }, ...quiet() })
      }
      await event(order, payment, 'payment.refunded', 'applied: Payment refunded and access revoked.', refundAt)
    }
  } else if (scenario === 'failed') {
    const payment = await createPayment(order, createdAt + 60_000)
    await setPayment(payment, 'failed')
    await setOrder(order, 'failed')
    await event(order, payment, 'payment.failed', 'applied: Order marked failed.', payAt)
  } else if (scenario === 'expired') {
    if (random() < 0.6) {
      const payment = await createPayment(order, createdAt + 60_000)
      await setPayment(payment, 'expired')
      await event(order, payment, 'payment.expired', 'applied: Order marked expired.', createdAt + TTL)
    }
    await setOrder(order, 'expired')
  } else if (scenario === 'cancelled') {
    if (random() < 0.5) await setPayment(await createPayment(order, createdAt + 60_000), 'expired')
    await setOrder(order, 'cancelled')
  } else if (scenario === 'late-cancelled' || scenario === 'late-expired') {
    // Money arrived after the order was closed: nothing is unlocked, the owner has to refund it.
    const closed = scenario === 'late-cancelled' ? 'cancelled' : 'expired'
    const payment = await createPayment(order, createdAt + 60_000)
    await setPayment(payment, 'expired')
    await setOrder(order, closed)
    await setPayment(payment, 'late')
    await event(order, payment, 'payment.succeeded', `applied: Needs review: payment received for a ${closed} order. No access granted.`, Math.min(createdAt + TTL + between(1, 10) * HOUR, now - 60_000))
  } else if (scenario === 'open-paying') {
    await createPayment(order, createdAt + 60_000)
  }

  await run(sql`update orders set created_at = ${iso(createdAt)}::timestamptz, updated_at = ${iso(paidAt ?? createdAt)}::timestamptz, paid_at = ${paidAt ? iso(paidAt) : null}::timestamptz where id = ${order.id}`)
  counts.orders++
  const status = scenario.startsWith('late') ? `${scenario.slice(5)} (paid late)` : scenario.startsWith('open') ? 'pending' : scenario
  counts.status[status] = (counts.status[status] ?? 0) + 1
  return true
}

/** A moment between `maxDays` and `minDays` ago, never before the customer registered. */
const when = (buyer, minDays, maxDays) => {
  const time = now - (minDays + random() * (maxDays - minDays)) * DAY
  return Math.min(Math.max(time, buyer.joined + HOUR), now - 10 * 60_000)
}
const veteran = () => pick(shoppers.filter((b) => b.joined < now - 30 * DAY))

// Sales over the last three months, busier recently; enough in the last week and today for short periods.
for (let i = 0; i < 40; i++) {
  const buyer = veteran()
  await makeOrder(buyer, 'paid', when(buyer, 30, 88))
}
for (let i = 0; i < 24; i++) {
  const buyer = pick(shoppers)
  await makeOrder(buyer, 'paid', when(buyer, 7, 30))
}
for (let i = 0; i < 16; i++) {
  const buyer = pick(shoppers)
  await makeOrder(buyer, 'paid', when(buyer, 1, 7))
}
for (let i = 0; i < 4; i++) {
  const buyer = pick(shoppers)
  await makeOrder(buyer, 'paid', Math.max(buyer.joined + HOUR, now - between(20, 300) * 60_000))
}
for (const [scenario, amount, minDays, maxDays] of [['refunded', 8, 3, 60], ['failed', 9, 1, 60], ['expired', 12, 2, 60], ['cancelled', 9, 1, 60], ['late-cancelled', 2, 2, 20], ['late-expired', 2, 2, 20]]) {
  for (let i = 0; i < amount; i++) {
    const buyer = pick(shoppers)
    await makeOrder(buyer, scenario, when(buyer, minDays, maxDays))
  }
}
// Refunded, then bought again: the library entry is reactivated.
{
  const buyer = shoppers[20]
  const book = books.find((b) => priceOf(b, buyer.currency) !== undefined && !buyer.owned.has(b.id))
  if (book) {
    await makeOrder(buyer, 'refunded', when(buyer, 12, 20), { books: [book] })
    await makeOrder(buyer, 'paid', when(buyer, 2, 5), { books: [book], rebuy: true })
  }
}
// Waiting for payment right now (created within the last 20 hours, so not expired).
for (let i = 0; i < 7; i++) {
  const buyer = shoppers[i * 4]
  await makeOrder(buyer, i < 4 ? 'open-paying' : 'open', Math.max(buyer.joined, now - between(10, 20 * 60) * 60_000))
}

// --- reading lists and downloads -----------------------------------------------------------------
let shelved = 0
let downloaded = 0
for (const buyer of shoppers) {
  for (const id of buyer.owned.values()) {
    const roll = random()
    const shelf = roll < 0.25 ? 'finished' : roll < 0.45 ? 'want_to_read' : null
    const downloads = random() < 0.35
    if (!shelf && !downloads) continue
    // A copy can only be saved after the book was bought.
    let saved = null
    if (downloads) {
      const granted = new Date((await payload.findByID({ collection: 'entitlements', id, depth: 0, ...quiet() })).grantedAt).getTime()
      saved = iso(granted + Math.floor(random() * Math.max(now - granted, 1)))
    }
    await payload.update({ collection: 'entitlements', id, data: { shelf, downloadedAt: saved }, ...quiet() })
    if (shelf) shelved++
    if (saved) downloaded++
  }
}

// --- carts ---------------------------------------------------------------------------------------
for (const [index, buyer] of [...buyers.slice(-4, -2), ...shoppers.filter((_, i) => i % 4 === 1)].entries()) {
  const sellable = books.filter((b) => priceOf(b, buyer.currency) !== undefined && !buyer.owned.has(b.id))
  const size = index < 2 ? 5 : between(1, 3)
  const chosen = new Set()
  while (chosen.size < Math.min(size, sellable.length)) chosen.add(pick(sellable))
  for (const book of chosen) {
    const row = await payload.create({ collection: 'cart-items', data: { user: buyer.id, book: book.id }, user: { ...buyer, collection: 'users' }, ...quiet() })
    await run(sql`update cart_items set created_at = ${iso(now - between(1, 200) * HOUR)}::timestamptz where id = ${row.id}`)
    counts.carts++
  }
}

console.log(`Reading lists: ${shelved} books marked, ${downloaded} recorded as downloaded.`)
console.log(`Added ${buyers.length} customers, ${counts.orders} orders, ${counts.payments} payments, ${counts.events} payment events, ${counts.entitlements} library entries, ${counts.carts} cart rows and ${extraBooks} extra books.`)
console.log('Orders by state:', Object.entries(counts.status).sort().map(([k, v]) => `${k} ${v}`).join(', '))
console.log(password ? `Dummy customers log in with the password you set, e.g. ayu.lestari${DOMAIN}` : 'Dummy customers have random passwords (set SEED_BUYER_PASSWORD to log in as one).')
process.exit(0)
