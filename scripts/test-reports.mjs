/**
 * Black-box test for the owner's sales report (PR10): the numbers per currency, refunds, periods and Jakarta day
 * boundaries, the best-seller list, access control, and the CSV export (including spreadsheet formula injection).
 * Run through the test runner:
 *
 *   npm test -- reports
 */
import { randomBytes } from 'node:crypto'

import pg from 'pg'

import { api, BASE, check, createBook, email, login, mkUser, PASSWORD, pdfFile, png, summary, upload } from './lib/helpers.mjs'
import { hasField, Session, submitForm } from './lib/web.mjs'
import { DEV_WEBHOOK_SECRET, SIGNATURE_HEADER, signBody } from '../src/lib/payments/signature.ts'
import { toCsv } from '../src/lib/reports/csv.ts'
import { addDays, dayOf, isValidDay, resolvePeriod, startOfDay } from '../src/lib/reports/period.ts'

console.log(`Testing ${BASE}\n`)

// --- pure rules: periods and CSV (no server needed) ------------------------------------------
console.log('Periods (Jakarta days)')
const NOW = new Date('2026-12-20T05:00:00Z') // 12:00 in Jakarta
check('"today" is the Jakarta calendar day', dayOf(new Date('2026-12-20T16:59:59Z')) === '2026-12-20' && dayOf(new Date('2026-12-20T17:00:00Z')) === '2026-12-21')
check('a day starts at 17:00 UTC the evening before', startOfDay('2026-12-20').toISOString() === '2026-12-19T17:00:00.000Z')
check('dates can be moved across month ends', addDays('2026-12-31', 1) === '2027-01-01' && addDays('2026-03-01', -1) === '2026-02-28')
check('only real calendar days are valid', isValidDay('2026-02-28') && !isValidDay('2026-02-30') && !isValidDay('2026-13-01') && !isValidDay('20-12-2026') && !isValidDay(undefined) && !isValidDay('2026-12-20T00:00'))
const p30 = resolvePeriod({}, NOW)
check('the default is the last 30 days including today', p30.key === '30d' && p30.fromDay === '2026-11-21' && p30.toDay === '2026-12-20' && p30.days === 30)
check('the end is exclusive: midnight after the last day', p30.to.toISOString() === '2026-12-20T17:00:00.000Z' && p30.from?.toISOString() === '2026-11-20T17:00:00.000Z')
check('7 and 90 day presets', resolvePeriod({ period: '7d' }, NOW).fromDay === '2026-12-14' && resolvePeriod({ period: '90d' }, NOW).days === 90)
const all = resolvePeriod({ period: 'all' }, NOW)
check('"all" has no start', all.key === 'all' && all.fromDay === null && all.from === null && all.days === null && all.toDay === '2026-12-20')
const custom = resolvePeriod({ from: '2026-12-01', to: '2026-12-31' }, NOW)
check('a custom range is kept', custom.key === 'custom' && custom.days === 31 && custom.fromDay === '2026-12-01')
const fallbacks = [{ period: 'bogus' }, { from: 'abc', to: 'xyz' }, { from: '2026-02-30', to: '2026-03-05' }, { from: '2026-12-31', to: '2026-12-01' }, { from: '2020-01-01', to: '2026-12-20' }, { from: '2026-12-01' }, { period: ['7d'], from: ['x'] }]
check('anything unexpected falls back safely to 30 days (or the preset)', fallbacks.every((q) => ['30d', '7d'].includes(resolvePeriod(q, NOW).key)), JSON.stringify(fallbacks.map((q) => resolvePeriod(q, NOW).key)))

console.log('\nCSV')
check('plain cells stay plain, quotes, commas and line breaks are escaped', toCsv([['a', 'b,c', 'say "hi"', 'x\ny']]) === '\uFEFFa,"b,c","say ""hi""","x\ny"\r\n')
check('text that spreadsheets run as a formula is neutralised', ['=1+1', '+1', '-1', '@SUM(A1)', '\tcmd', '\rcmd'].every((v) => toCsv([[v]]).slice(1).startsWith("'") || toCsv([[v]]).slice(1).startsWith('"\'')))
check('numbers are written as numbers (a negative amount is not mangled)', toCsv([[-5, 12, 0.5]]) === '\uFEFF-5,12,0.5\r\n')
check('empty cells and non-finite numbers are blank', toCsv([[null, undefined, Number.NaN, '']]) === '\uFEFF,,,\r\n')

// --- server setup ------------------------------------------------------------------------------
const SECRET = process.env.PAYMENT_WEBHOOK_SECRET || DEV_WEBHOOK_SECRET
const db = new pg.Client({ connectionString: process.env.DATABASE_URL })
await db.connect()
const sql = async (text, params = []) => (await db.query(text, params)).rows

const orderNumberOf = (res) => res.location?.match(/\/orders\/(CS-[0-9A-HJKMNP-TV-Z]{10})/)?.[1] ?? null
const isCheckoutForm = (f) => f.inputs.some((i) => i.name?.startsWith('$ACTION_ID')) && !hasField('bookId')(f) && !f.buttons.some((b) => b.name === 'locale')
const addBook = (s, book) => submitForm(s, `/books/${book.slug}`, hasField('bookId', book.id), {})
const payForm = (f) => hasField('orderNumber')(f) && (f.html.includes('Pay now') || f.html.includes('Bayar sekarang'))

const first = await api('/api/users/first-register', { method: 'POST', body: mkUser('superadmin') })
if (!first.ok) {
  console.log('Could not create the administrator', JSON.stringify(first.json))
  process.exit(2)
}
await api('/api/users', { method: 'POST', token: first.json.token, body: mkUser('owner', { role: 'owner' }) })
const ownerToken = await login('owner')

async function mk(title, idr, usd) {
  const r = await createBook(ownerToken, { title, prices: [{ currency: 'IDR', amount: idr }, { currency: 'USD', amount: usd }] })
  if (!r.ok) throw new Error(`could not create ${title}: ${JSON.stringify(r.json)}`)
  const pdf = await upload('book-files', { book: r.doc.id }, pdfFile(`${r.doc.slug}.pdf`), ownerToken)
  const cover = await upload('covers', { alt: title }, await png(), ownerToken)
  const live = await api(`/api/books/${r.doc.id}`, { method: 'PATCH', token: ownerToken, body: { cover: cover.json?.doc?.id, status: 'published' } })
  if (!pdf.ok || !live.ok) throw new Error(`could not publish ${title}: ${JSON.stringify(pdf.json?.errors ?? live.json?.errors)}`)
  return { id: r.doc.id, slug: r.doc.slug, title }
}
const A = await mk('Alpha Tales', 100000, 1000)
const B = await mk('Beta Guide', 50000, 500)
const C = await mk('Gamma Notes', 20000, 200)
const EVIL = '=HYPERLINK("http://evil.example","click")'
const D = await mk(EVIL, 30000, 300)
console.log('Setup: four published books (one with a title that is a spreadsheet formula)\n')

async function makeBuyer(label, locale) {
  await api('/api/users', { method: 'POST', body: mkUser(label) })
  const r = await api('/api/users/login', { method: 'POST', body: { email: email(label), password: PASSWORD } })
  const s = new Session({ locale })
  await submitForm(s, '/login', hasField('email'), { email: email(label), password: PASSWORD })
  return { s, id: r.json.user.id }
}
async function send(payment, type) {
  const body = JSON.stringify({ id: `evt_${randomBytes(8).toString('hex')}`, type, reference: payment.reference, amount: Number(payment.amount), currency: payment.currency, occurredAt: new Date().toISOString() })
  return fetch(`${BASE}/webhooks/payments/simulator`, { method: 'POST', headers: { [SIGNATURE_HEADER]: signBody(SECRET, body) }, body })
}
/** Real purchase path. `outcome`: paid, refunded or pending. */
async function order(label, locale, books, outcome = 'paid') {
  const buyer = await makeBuyer(label, locale)
  for (const book of books) await addBook(buyer.s, book)
  const number = orderNumberOf(await submitForm(buyer.s, '/cart', isCheckoutForm))
  if (!number) throw new Error(`checkout failed for ${label}`)
  if (outcome !== 'pending') {
    await submitForm(buyer.s, `/orders/${number}`, payForm, {}, { page: await buyer.s.get(`/orders/${number}`) })
    const [o] = await sql('select id from orders where order_number = $1', [number])
    const [payment] = await sql('select * from payments where order_id = $1 order by id desc limit 1', [o.id])
    if ((await send(payment, 'payment.succeeded')).status !== 200) throw new Error('payment failed')
    if (outcome === 'refunded' && (await send(payment, 'payment.refunded')).status !== 200) throw new Error('refund failed')
  }
  return { ...buyer, number }
}

await order('b1', 'id', [A, B]) // IDR 150000 paid
await order('b2', 'id', [A], 'refunded') // IDR 100000 refunded
await order('b3', 'en', [B, C]) // USD 700 paid
await order('b4', 'en', [A], 'pending') // not a sale
const b5 = await order('b5', 'id', [C, D]) // IDR 50000 paid, then moved 40 days into the past
await sql("update orders set paid_at = now() - interval '40 days', created_at = now() - interval '40 days' where order_number = $1", [b5.number])
console.log('Setup: b1 IDR 150.000, b2 IDR 100.000 refunded, b3 USD 7.00, b4 unpaid, b5 IDR 50.000 paid 40 days ago\n')

const staff = new Session({ locale: 'en' })
await submitForm(staff, '/login', hasField('email'), { email: email('owner'), password: PASSWORD })
const text = (html) => html.replace(/<style[\s\S]*?<\/style>/g, ' ').replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/g, ' ').replace(/\s+/g, ' ')
const section = (html, id) => {
  const start = html.indexOf(`id="cs-${id}"`)
  if (start < 0) return null
  const end = html.indexOf('</section>', start)
  return text(html.slice(start, end))
}
const money = (t, label) => t.match(new RegExp(`${label}\\s+((?:Rp|\\$)\\s?[\\d.,]+)`))?.[1]?.replace(/\s/g, ' ')
const count = (t, label) => Number(t.match(new RegExp(`${label}\\s+(\\d+)`))?.[1])
const report = async (query = '') => (await staff.get(`/admin/sales${query}`)).html

// --- the numbers ---------------------------------------------------------------------------------------
console.log('Last 30 days')
const r30 = await report()
check('the report page opens for the owner', r30.includes('Jakarta time') && r30.includes('Download CSV'))
const idr = section(r30, 'IDR')
check('IDR: gross 250.000, refunded 100.000, net 150.000', money(idr, 'Gross sales') === 'Rp 250.000' && money(idr, 'Refunded') === 'Rp 100.000' && money(idr, 'Net revenue') === 'Rp 150.000', idr?.slice(0, 200))
check('IDR: 2 paid orders, 2 books still sold, 2 buyers, average 150.000 per kept order', count(idr, 'Paid orders') === 2 && count(idr, 'Books sold') === 2 && count(idr, 'Buyers') === 2 && money(idr, 'Average order') === 'Rp 150.000')
check('IDR: the refunded order is counted as one refund', /Refunded Rp 100\.000 1 order/.test(idr))
check('the order from 40 days ago is not in this period', !idr.includes('Rp 300.000') && !idr.includes('Rp 200.000'))
const usd = section(r30, 'USD')
check('USD: gross, net $7.00, nothing refunded, 1 order, 2 books', money(usd, 'Gross sales') === '$7.00' && money(usd, 'Net revenue') === '$7.00' && money(usd, 'Refunded') === '$0.00' && count(usd, 'Paid orders') === 1 && count(usd, 'Books sold') === 2 && count(usd, 'Buyers') === 1)
check('currencies are never mixed in one section', !idr.includes('$') && !usd.includes('Rp'))
const orders30 = text(r30.slice(r30.indexOf('id="cs-orders"')))
check('orders placed: 4 in 30 days, 3 paid, conversion 75%', count(orders30, 'Orders placed') === 4 && orders30.includes('75.0%'), orders30.slice(0, 200))
check('new customers: all 5 accounts, and 1 order is still waiting', count(orders30, 'New customers') === 5 && count(orders30, 'Open orders now') === 1)
check('status breakdown lists paid, pending and refunded', /paid 2 · pending 1 · refunded 1/.test(orders30), orders30.match(/Orders placed by status:[^.]*/)?.[0])
const top = text(r30.slice(r30.indexOf('id="cs-top"')))
check('best sellers are ordered by copies still sold, ties by title (Beta 2, then Alpha 1, Gamma 1)', top.indexOf('Beta Guide') < top.indexOf('Alpha Tales') && top.indexOf('Alpha Tales') < top.indexOf('Gamma Notes'), top.slice(0, 300))
check('a refunded sale is not a best seller sale (Alpha sold once, to b1)', /Alpha Tales Test Author 1 Rp 100\.000/.test(top), top.slice(0, 400))
check('revenue per currency per book (Beta: Rp 50.000 and $5.00)', /Beta Guide Test Author 2 Rp 50\.000 \$5\.00/.test(top))

console.log('\nOther periods')
const r90 = await report('?period=90d')
const idr90 = section(r90, 'IDR')
check('90 days adds the old order: gross 300.000, net 200.000, 3 orders, 4 books, 3 buyers', money(idr90, 'Gross sales') === 'Rp 300.000' && money(idr90, 'Net revenue') === 'Rp 200.000' && count(idr90, 'Paid orders') === 3 && count(idr90, 'Books sold') === 4 && count(idr90, 'Buyers') === 3, idr90?.slice(0, 200))
const r7 = await report('?period=7d')
check('7 days gives the same figures as 30 days here', money(section(r7, 'IDR'), 'Net revenue') === 'Rp 150.000')
const rall = await report('?period=all')
check('"all time" includes everything and charts by day while the span is short', money(section(rall, 'IDR'), 'Net revenue') === 'Rp 200.000' && rall.includes('Net revenue per day'))
const orders90 = text(r90.slice(r90.indexOf('id="cs-orders"')))
check('orders placed in 90 days: 5, conversion 80%', count(orders90, 'Orders placed') === 5 && orders90.includes('80.0%'))
const old = await report('?from=2020-01-01&to=2020-01-31')
check('a range with no sales says so', old.includes('No paid orders in this period yet.'))
const today = dayOf(new Date())
const todayOnly = await report(`?from=${today}&to=${today}`)
check('a custom one-day range (today) works', money(section(todayOnly, 'IDR'), 'Net revenue') === 'Rp 150.000')
const garbage = await report('?from=2026-02-30&to=nope')
check('a bad range falls back to 30 days instead of failing', money(section(garbage, 'IDR'), 'Net revenue') === 'Rp 150.000')
const injection = await report(`?from=${encodeURIComponent('"><script>alert(1)</script>')}&to=x`)
check('query values are never echoed as markup', !injection.includes('<script>alert(1)') && injection.includes('Jakarta time'))

// --- access ---------------------------------------------------------------------------------------------------
console.log('\nAccess')
const guest = new Session({ locale: 'en' })
const guestPage = await guest.get('/admin/sales')
check('a guest cannot see the report (sent to log in)', guestPage.status !== 200 || !guestPage.html.includes('Net revenue'), String(guestPage.status))
const buyerPage = await makeBuyer('curious', 'en')
const bp = await buyerPage.s.get('/admin/sales')
check('a buyer cannot see any figures', !bp.html.includes('Net revenue') && !bp.html.includes('Rp 150.000'))
const superSession = new Session({ locale: 'en' })
await submitForm(superSession, '/login', hasField('email'), { email: email('superadmin'), password: PASSWORD })
check('the superadmin can open it too', (await superSession.get('/admin/sales')).html.includes('Net revenue'))
const home = await staff.get('/admin')
check('the admin home shows a 30 day summary with a link to the report', home.html.includes('Last 30 days') && home.html.includes('/admin/sales'))

// --- CSV export --------------------------------------------------------------------------------------------------
console.log('\nCSV export')
const csvRaw = async (s, query = '') => {
  const res = await fetch(`${BASE}/reports/sales.csv${query}`, { redirect: 'manual', headers: { 'Sec-Fetch-Site': 'same-origin', ...(s?.jar.size ? { Cookie: s.header() } : {}) } })
  return { status: res.status, headers: res.headers, text: await res.text() }
}
check('guests and buyers get 404', (await csvRaw(null)).status === 404 && (await csvRaw(buyerPage.s)).status === 404)
const csv = await csvRaw(staff, '?period=90d')
check('staff get a CSV download that is never cached', csv.status === 200 && /text\/csv/.test(csv.headers.get('content-type')) && /attachment; filename="cookshelf-sales-/.test(csv.headers.get('content-disposition')) && /no-store/.test(csv.headers.get('cache-control')))
/** Minimal CSV reader (quotes, doubled quotes, CRLF). */
const parseCsv = (input) => {
  const rows = []
  let row = [], cell = '', quoted = false
  const s = input.replace(/^\uFEFF/, '')
  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    if (quoted) {
      if (c === '"' && s[i + 1] === '"') { cell += '"'; i++ } else if (c === '"') quoted = false
      else cell += c
    } else if (c === '"') quoted = true
    else if (c === ',') { row.push(cell); cell = '' }
    else if (c === '\n' || c === '\r') { if (c === '\r' && s[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = '' }
    else cell += c
  }
  if (cell || row.length) { row.push(cell); rows.push(row) }
  return rows
}
const rows = parseCsv(csv.text)
const [header, ...lines] = rows
check('the header names every column', header.join() === 'order_number,paid_at_utc,status,currency,book_id,book_title,unit_amount_minor_units')
const dbLines = await sql("select count(*)::int n from order_items i join orders o on o.id = i.order_id where o.status in ('paid','refunded')")
check('one row per book sold, matching the database (7 lines, refunds included)', lines.length === 7 && lines.length === dbLines[0].n, String(lines.length))
const sumBy = (cur) => lines.filter((l) => l[3] === cur).reduce((n, l) => n + Number(l[6]), 0)
check('amounts add up to the same gross as the report (IDR 300.000, USD 700)', sumBy('IDR') === 300000 && sumBy('USD') === 700)
check('rows are in paid order, oldest first', lines.every((l, i) => i === 0 || lines[i - 1][1] <= l[1]) && lines[0][0] === b5.number)
const evil = lines.find((l) => l[4] === String(D.id))
check('a book title that is a spreadsheet formula is exported as text, not as a formula', evil && evil[5] === `'${EVIL}`, evil?.[5])
const narrow = await csvRaw(staff, '?period=7d')
check('the CSV honours the period (7 days: 5 lines without the old order)', parseCsv(narrow.text).length - 1 === 5)
check('an empty period is a header only', parseCsv((await csvRaw(staff, '?from=2020-01-01&to=2020-01-31')).text).length === 1)

await db.end()
summary()
