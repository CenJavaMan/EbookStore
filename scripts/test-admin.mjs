/**
 * Black-box test for the admin panel's owner experience (PR11): the home page (greeting, quick actions, 30 day
 * figures, "needs attention", latest orders), readable lists (status pills, money, customers, Jakarta time),
 * the book form helpers (publish checklist, price preview), menu grouping and access.
 * Run through the test runner:
 *
 *   npm test -- admin
 */
import { randomBytes } from 'node:crypto'

import pg from 'pg'

import { api, BASE, check, createBook, email, epubFile, login, mkUser, PASSWORD, pdfFile, png, summary, upload } from './lib/helpers.mjs'
import { hasField, Session, submitForm } from './lib/web.mjs'
import { DEV_WEBHOOK_SECRET, SIGNATURE_HEADER, signBody } from '../src/lib/payments/signature.ts'

console.log(`Testing ${BASE}\n`)

const SECRET = process.env.PAYMENT_WEBHOOK_SECRET || DEV_WEBHOOK_SECRET
const db = new pg.Client({ connectionString: process.env.DATABASE_URL })
await db.connect()
const sql = async (text, params = []) => (await db.query(text, params)).rows

const orderNumberOf = (res) => res.location?.match(/\/orders\/(CS-[0-9A-HJKMNP-TV-Z]{10})/)?.[1] ?? null
const isCheckoutForm = (f) => f.inputs.some((i) => i.name?.startsWith('$ACTION_ID')) && !hasField('bookId')(f) && !f.buttons.some((b) => b.name === 'locale')
const addBook = (s, book) => submitForm(s, `/books/${book.slug}`, hasField('bookId', book.id), {})
const payForm = (f) => hasField('orderNumber')(f) && (f.html.includes('Pay now') || f.html.includes('Bayar sekarang'))
const cancelForm = (f, _i, all) => hasField('orderNumber')(f) && all.filter(hasField('orderNumber')).at(-1) === f

const first = await api('/api/users/first-register', { method: 'POST', body: mkUser('superadmin', { name: 'Sri Admin' }) })
if (!first.ok) {
  console.log('Could not create the administrator', JSON.stringify(first.json))
  process.exit(2)
}
await api('/api/users', { method: 'POST', token: first.json.token, body: mkUser('owner', { role: 'owner', name: 'Dewi Owner' }) })
const ownerToken = await login('owner')

const price = (idr, usd) => [{ currency: 'IDR', amount: idr }, { currency: 'USD', amount: usd }]
async function publishedBook(title, prices, withEpub) {
  const r = await createBook(ownerToken, { title, prices, authors: ['Test Author', 'Second Author'] })
  if (!r.ok) throw new Error(`could not create ${title}`)
  await upload('book-files', { book: r.doc.id }, pdfFile(`${r.doc.slug}.pdf`), ownerToken)
  if (withEpub) await upload('book-files', { book: r.doc.id }, epubFile(`${r.doc.slug}.epub`), ownerToken)
  const cover = await upload('covers', { alt: title }, await png(), ownerToken)
  const live = await api(`/api/books/${r.doc.id}`, { method: 'PATCH', token: ownerToken, body: { cover: cover.json?.doc?.id, status: 'published' } })
  if (!live.ok) throw new Error(`could not publish ${title}`)
  return { id: r.doc.id, slug: r.doc.slug, title }
}
const A = await publishedBook('Alpha Tales', price(100000, 1000), true)
const B = await publishedBook('Beta Guide', price(50000, 500), false)
const draft = await createBook(ownerToken, { title: 'Draft Notes', prices: [{ currency: 'USD', amount: 700 }] })
const D = { id: draft.doc.id, slug: draft.doc.slug }
console.log('Setup: two published books (one without an EPUB) and one empty draft\n')

async function makeBuyer(label, locale) {
  await api('/api/users', { method: 'POST', body: mkUser(label, { name: `Buyer ${label}` }) })
  const r = await api('/api/users/login', { method: 'POST', body: { email: email(label), password: PASSWORD } })
  const s = new Session({ locale })
  await submitForm(s, '/login', hasField('email'), { email: email(label), password: PASSWORD })
  return { s, id: r.json.user.id, token: r.json.token }
}
const send = async (payment, type) => {
  const body = JSON.stringify({ id: `evt_${randomBytes(8).toString('hex')}`, type, reference: payment.reference, amount: Number(payment.amount), currency: payment.currency, occurredAt: new Date().toISOString() })
  return fetch(`${BASE}/webhooks/payments/simulator`, { method: 'POST', headers: { [SIGNATURE_HEADER]: signBody(SECRET, body) }, body })
}
async function order(label, locale, books, outcome) {
  const buyer = await makeBuyer(label, locale)
  for (const book of books) await addBook(buyer.s, book)
  const number = orderNumberOf(await submitForm(buyer.s, '/cart', isCheckoutForm))
  if (outcome === 'pending') return { ...buyer, number }
  await submitForm(buyer.s, `/orders/${number}`, payForm, {}, { page: await buyer.s.get(`/orders/${number}`) })
  const [o] = await sql('select id from orders where order_number = $1', [number])
  const [payment] = await sql('select * from payments where order_id = $1 order by id desc limit 1', [o.id])
  if (outcome === 'late') {
    await submitForm(buyer.s, `/orders/${number}`, cancelForm, {}, { page: await buyer.s.get(`/orders/${number}`) })
    await send(payment, 'payment.succeeded')
  } else {
    await send(payment, outcome === 'failed' ? 'payment.failed' : 'payment.succeeded')
  }
  return { ...buyer, number }
}
const o1 = await order('b1', 'id', [A, B], 'paid') // IDR 150000
const o2 = await order('b2', 'en', [B], 'failed')
const o3 = await order('b3', 'en', [A], 'pending')
const o4 = await order('b4', 'en', [B], 'late')
console.log('Setup: one paid order, one failed, one waiting for payment, one paid after cancelling\n')
const [latePay] = await sql("select status from payments where order_id = (select id from orders where order_number = $1)", [o4.number])
check('setup: money that arrived after cancelling paid the order', latePay?.status === 'succeeded', latePay?.status)

const login2 = async (label) => {
  const s = new Session({ locale: 'en' })
  await submitForm(s, '/login', hasField('email'), { email: email(label), password: PASSWORD })
  return s
}
const staff = await login2('owner')
const text = (html) => html.replace(/<style[\s\S]*?<\/style>/g, ' ').replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ')

// --- home page ----------------------------------------------------------------------------------------
console.log('Admin home')
const home = (await staff.get('/admin')).html
const homeText = text(home)
check('it greets the owner by first name', /Good (morning|afternoon|evening), Dewi/.test(homeText), homeText.slice(0, 120))
check('quick actions for the common jobs, linking to the right places', ['/admin/add-book', '/admin/collections/orders', '/admin/sales'].every((href) => home.includes(`href="${href}"`)) && home.includes('Open the store') && home.includes('Add a book'))
check('the store link opens in a new tab safely', /href="\/"[^>]*target="_blank"[^>]*rel="noopener"|target="_blank"[^>]*rel="noopener"[^>]*href="\/"/.test(home))
const actions = home.slice(home.indexOf('aria-label="Quick actions"'), home.indexOf('</nav>', home.indexOf('aria-label="Quick actions"')))
check('an owner is not offered the accounts shortcut (superadmin only)', actions.includes('Add a book') && !actions.includes('/admin/collections/users'))
check('last 30 days: revenue per currency, new customers and conversion', homeText.includes('Revenue IDR Rp 150.000 1 paid order') && homeText.includes('Revenue USD $5.00 1 paid order') && homeText.includes('New customers 4') && /Checkout conversion 50%/.test(homeText), homeText.slice(homeText.indexOf('Last 30 days'), homeText.indexOf('Last 30 days') + 400))
const attention = homeText.slice(homeText.indexOf('Needs your attention'), homeText.indexOf('Latest orders'))
check('nothing on the home page talks about refunds', !/refund/i.test(homeText))
check('attention: one order is waiting for payment', /1 order is waiting for payment/.test(attention))
check('attention: the draft book is mentioned', /1 book is still a draft/.test(attention))
check('attention: the published book without an EPUB is mentioned', /1 published book has no EPUB/.test(attention))
const latest = home.slice(home.indexOf('Latest orders'))
check('latest orders list every order with customer name', [o1, o2, o3, o4].every((o) => latest.includes(o.number)) && text(latest).includes('Buyer b1'))
check('with money in each order\'s own currency and status pills', text(latest).includes('Rp 150.000') && text(latest).includes('$5.00') && latest.includes('cs-pill--good') && latest.includes('cs-pill--warn') && latest.includes('cs-pill--bad'))
check('times are in Jakarta time', /\d{1,2} \w{3} \d{4}, \d{2}:\d{2} WIB/.test(text(latest)))

// --- lists -------------------------------------------------------------------------------------------------
console.log('\nLists')
const orders = (await staff.get('/admin/collections/orders')).html
const ordersText = text(orders)
check('orders: status pills instead of raw codes', orders.includes('cs-pill--good') && ordersText.includes('Paid') && ordersText.includes('Waiting for payment') && ordersText.includes('Failed'))
check('orders: totals are formatted (Rp 150.000, $5.00), not stored units (150000, 500)', ordersText.includes('Rp 150.000') && ordersText.includes('$5.00'))
check('orders: the customer shows by name with their email', ordersText.includes('Buyer b1') && ordersText.includes(email('b1')))
check('orders: no explanation paragraph under the title', !ordersText.includes('Created at checkout'))
check('orders: the column headings are friendly (Customer, Paid, Placed)', ['Customer', 'Paid', 'Placed'].every((h) => ordersText.includes(h)))
const books = (await staff.get('/admin/collections/books')).html
const booksText = text(books)
check('books: authors are listed, not shown as JSON', booksText.includes('Test Author, Second Author') && !booksText.includes('["Test Author"'))
check('books: prices show in both currencies', booksText.includes('Rp 100.000 · $10.00'))
check('books: status pills for published and draft', books.includes('cs-pill--good') && books.includes('cs-pill--warn'))
const payments = text((await staff.get('/admin/collections/payments')).html)
check('payments: statuses are written in words', payments.includes('Succeeded') && payments.includes('Failed'))
const libs = (await staff.get('/admin/collections/entitlements')).html
check('customer libraries: customer and book titles, not ids', text(libs).includes('Buyer b1') && text(libs).includes('Alpha Tales') && text(libs).includes('Test Author, Second Author') === false || text(libs).includes('Test Author'))
const users = text((await staff.get('/admin/collections/users')).html)
check('accounts: a "Joined" column in Jakarta time', users.includes('Joined') && /WIB/.test(users))

// --- book form -----------------------------------------------------------------------------------------------
console.log('\nBook form')
const done = text((await staff.get(`/admin/collections/books/${A.id}`)).html)
check('a complete book says it is ready to publish, with every item ticked', done.includes('Ready to publish') && done.includes('PDF file') && done.includes('EPUB file'))
const noEpub = (await staff.get(`/admin/collections/books/${B.id}`)).html
check('a book without an EPUB is still ready, with the EPUB shown as optional', text(noEpub).includes('Ready to publish') && /EPUB file \(optional\)/.test(text(noEpub)))
const draftPage = (await staff.get(`/admin/collections/books/${D.id}`)).html
check('an empty draft lists what is missing and where to upload the file', text(draftPage).includes('Not ready to publish yet') && draftPage.includes('is-missing') && draftPage.includes('/admin/collections/book-files/create'))
check('the price form explains what customers see per store language', text(noEpub).includes('What customers will see') && text(noEpub).includes('Indonesian store (IDR)') && text(noEpub).includes('English store (USD)'))
check('field labels are plain (ISBN, Pages)', text(noEpub).includes('ISBN') && text(noEpub).includes('Pages'))
const newBook = text((await staff.get('/admin/collections/books/create')).html)
check('a new book tells you to save first', newBook.includes('Before publishing') && newBook.includes('Save the book first'))

// --- menu, login, access -----------------------------------------------------------------------------------
console.log('\nMenu, sign in and access')
const loginPage = ""
check('the sign in page says who it is for', (await new Session({ locale: 'en' }).get('/admin/login')).html.includes('Store owner and administrator sign in'), loginPage.slice(0, 80))
const menuOf = (html) => {
  const start = html.indexOf('aria-label="Admin"')
  return start < 0 ? '' : html.slice(start, html.indexOf('</nav>', start))
}
const menu = text(`<x ${menuOf(home)}`)
const titles = ['Overview', 'Sales', 'Catalog', 'People'].map((title) => menu.indexOf(title))
check('the sidebar is grouped in order: Overview, Sales, Catalog, People', titles.every((at, i) => at >= 0 && (i === 0 || at > titles[i - 1])), titles.join())
check('with plain names and the common pages', ['Home', 'Sales report', 'Orders', 'Payments', 'Customer libraries', 'Books', 'Ebook files', 'Accounts'].every((label) => menu.includes(label)))
check('badges count waiting orders and drafts', /Orders 1 waiting for payment/.test(menu) && /Books 1 drafts/.test(menu) && !/Payments \d/.test(menu), menu)
check('an owner sees no carts or technical tables in the sidebar', !menu.includes('Carts') && !menu.includes('Technical'))
check('the sidebar offers adding a book, opening the store and logging out', home.includes('cs-nav__add') && home.includes('href="/admin/logout"') && home.includes('Store owner'))
const superSession = await login2('superadmin')
const superHome = (await superSession.get('/admin')).html
check('the superadmin also gets the accounts shortcut', superHome.slice(superHome.indexOf('aria-label="Quick actions"')).split('</nav>')[0].includes('/admin/collections/users'))
const superMenu = text(`<x ${menuOf(superHome)}`)
check('and the carts and technical tables in the sidebar', superMenu.includes('Carts') && superMenu.includes('Technical') && superMenu.includes('Payment events'))
const buyer = await login2('b1')
const buyerHome = text((await buyer.get('/admin')).html)
check('a buyer sees none of it', !buyerHome.includes('Latest orders') && !buyerHome.includes('Revenue IDR') && !buyerHome.includes('Needs your attention'))
const guestHome = text((await new Session({ locale: 'en' }).get('/admin')).html)
check('a guest sees none of it either', !guestHome.includes('Latest orders') && !guestHome.includes('Revenue IDR'))
// --- Indonesian ---------------------------------------------------------------------------------------------
console.log('\nIndonesian')
const idStaff = await login2('owner')
idStaff.jar.set('payload-lng', 'id')
const idHome = text((await idStaff.get('/admin')).html)
check('the home page and sidebar follow the chosen language', ['Tambah buku', 'Perlu perhatian Anda', 'Pesanan terbaru', 'Pendapatan IDR', 'Laporan penjualan'].every((label) => idHome.includes(label)), idHome.slice(0, 200))
const idSales = text((await idStaff.get('/admin/sales')).html)
check('so does the sales report', ['Penjualan', 'Unduh CSV', 'Buku terlaris'].every((label) => idSales.includes(label)))
const idOrders = text((await idStaff.get('/admin/collections/orders')).html)
check('and the lists: headings and statuses', idOrders.includes('Pelanggan') && idOrders.includes('Lunas') && idOrders.includes('Menunggu pembayaran'))
const cssRes = await staff.get('/admin')
check('the admin pages carry no secrets or storage addresses', !/X-Amz|PAYMENT_WEBHOOK_SECRET|PAYLOAD_SECRET/.test(cssRes.html))

// --- add a book ---------------------------------------------------------------------------------------------
console.log('\nAdd a book page and upload addresses')
const addPage = (await staff.get('/admin/add-book')).html
check('the owner gets the one-screen form', addPage.includes('About the book') && addPage.includes('Put it on sale now') && addPage.includes('EPUB file'))
check('a buyer does not', !(await buyer.get('/admin/add-book')).html.includes('Put it on sale now'))
const askUpload = (token) => api('/api/storage-s3-generate-signed-url', { method: 'POST', token, body: { collectionSlug: 'book-files', filename: 'x.pdf', filesize: 100, mimeType: 'application/pdf' } })
const buyerLogin = await api('/api/users/login', { method: 'POST', body: { email: email('b1'), password: PASSWORD } })
check('only staff can get an upload address for the bucket', (await askUpload(ownerToken)).status === 200 && (await askUpload(buyerLogin.json.token)).status === 403 && (await askUpload(undefined)).status === 403)

await db.end()
summary()
