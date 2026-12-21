/**
 * Black-box test for the library, downloads and reader delivery (PR9).
 * Ownership decides everything, on every request: the library page, the byte stream the in-browser readers use
 * (with Range support), the download redirect and the reader pages. A revoked library entry loses access at once.
 * Run through the test runner:
 *
 *   npm test -- library
 */
import { randomBytes } from 'node:crypto'

import pg from 'pg'

import { api, BASE, check, createBook, email, login, mkUser, PASSWORD, png, summary, upload } from './lib/helpers.mjs'
import { makeEpub, makePdf } from './lib/demo-content.mjs'
import { hasField, Session, submitForm } from './lib/web.mjs'
import { DEV_WEBHOOK_SECRET, SIGNATURE_HEADER, signBody } from '../src/lib/payments/signature.ts'

console.log(`Testing ${BASE}\n`)

const SECRET = process.env.PAYMENT_WEBHOOK_SECRET || DEV_WEBHOOK_SECRET
const db = new pg.Client({ connectionString: process.env.DATABASE_URL })
await db.connect()
const sql = async (text, params = []) => (await db.query(text, params)).rows

const orderNumberOf = (res) => res.location?.match(/\/orders\/(CS-[0-9A-HJKMNP-TV-Z]{10})/)?.[1] ?? null
const isCheckoutForm = (f) => f.inputs.some((i) => i.name?.startsWith('$ACTION_ID')) && !hasField('bookId')(f) && !f.buttons.some((b) => b.name === 'locale')
const checkout = (s) => submitForm(s, '/cart', isCheckoutForm)
const addBook = (s, book) => submitForm(s, `/books/${book.slug}`, hasField('bookId', book.id), {})
const payForm = (f) => hasField('orderNumber')(f) && f.html.includes('Pay now')

// --- setup -----------------------------------------------------------------------------
const first = await api('/api/users/first-register', { method: 'POST', body: mkUser('superadmin') })
if (!first.ok) {
  console.log('Could not create the administrator', JSON.stringify(first.json))
  process.exit(2)
}
const superToken = first.json.token
await api('/api/users', { method: 'POST', token: superToken, body: mkUser('owner', { role: 'owner' }) })
const ownerToken = await login('owner')

/** A published book with a real PDF and (optionally) EPUB, so the bytes can be compared. */
async function mk(title, { epub = true } = {}) {
  const r = await createBook(ownerToken, { title, prices: [{ currency: 'IDR', amount: 100000 }, { currency: 'USD', amount: 1000 }] })
  if (!r.ok) throw new Error(`could not create ${title}: ${JSON.stringify(r.json)}`)
  const book = { id: r.doc.id, slug: r.doc.slug, title }
  const source = { title, authors: ['Test Author'], description: 'A book used by the automated tests.' }
  book.pdf = makePdf(source)
  book.epub = makeEpub(source)
  const files = [{ name: `${book.slug}.pdf`, type: 'application/pdf', buffer: book.pdf }]
  if (epub) files.push({ name: `${book.slug}.epub`, type: 'application/epub+zip', buffer: book.epub })
  for (const file of files) {
    const up = await upload('book-files', { book: book.id }, file, ownerToken)
    if (!up.ok) throw new Error(`${file.name} upload failed: ${JSON.stringify(up.json)}`)
  }
  const cover = await upload('covers', { alt: `Cover of ${title}` }, await png(), ownerToken)
  const live = await api(`/api/books/${book.id}`, { method: 'PATCH', token: ownerToken, body: { cover: cover.json?.doc?.id, status: 'published' } })
  if (!live.ok) throw new Error(`could not publish ${title}: ${JSON.stringify(live.json)}`)
  return book
}
const A = await mk('Alpha Tales')
const B = await mk('Beta Guide', { epub: false })
const C = await mk('Gamma Notes')
console.log('Setup: three published books (A: PDF+EPUB, B: PDF only, C: PDF+EPUB)\n')

async function makeBuyer(label) {
  await api('/api/users', { method: 'POST', body: mkUser(label) })
  const r = await api('/api/users/login', { method: 'POST', body: { email: email(label), password: PASSWORD } })
  const s = new Session({ locale: 'en' })
  await submitForm(s, '/login', hasField('email'), { email: email(label), password: PASSWORD })
  return { s, id: r.json.user.id, token: r.json.token }
}

async function send(payment, type) {
  const body = JSON.stringify({ id: `evt_${randomBytes(8).toString('hex')}`, type, reference: payment.reference, amount: Number(payment.amount), currency: payment.currency, occurredAt: new Date().toISOString() })
  return fetch(`${BASE}/webhooks/payments/simulator`, { method: 'POST', headers: { [SIGNATURE_HEADER]: signBody(SECRET, body) }, body })
}

/** The real purchase path: cart, checkout, pay, signed webhook. Returns the order and its payment. */
async function buy(buyer, books) {
  for (const book of books) await addBook(buyer.s, book)
  const number = orderNumberOf(await checkout(buyer.s))
  const page = await buyer.s.get(`/orders/${number}`)
  await submitForm(buyer.s, `/orders/${number}`, payForm, {}, { page })
  const [order] = await sql('select * from orders where order_number = $1', [number])
  const [payment] = await sql('select * from payments where order_id = $1 order by id desc limit 1', [order.id])
  const res = await send(payment, 'payment.succeeded')
  if (res.status !== 200) throw new Error(`payment webhook failed: ${res.status}`)
  return { number, order, payment }
}

/** Binary request as this session (the Session helper only returns text). */
const raw = async (s, path, headers = {}) => {
  const res = await fetch(`${BASE}${path}`, { redirect: 'manual', // Browsers always send Sec-Fetch-Site; Payload relies on it to accept cookie sessions.
    headers: { 'Sec-Fetch-Site': 'same-origin', ...(s?.jar.size ? { Cookie: s.header() } : {}), ...headers } })
  return { status: res.status, headers: res.headers, body: Buffer.from(await res.arrayBuffer()), location: res.headers.get('location') }
}

const u1 = await makeBuyer('reader')
const u2 = await makeBuyer('empty')
const u3 = await makeBuyer('other')
const purchase1 = await buy(u1, [A, B])
await buy(u3, [C])
console.log('Setup: reader owns A and B, other owns C, empty owns nothing\n')

// --- the library page -----------------------------------------------------------------------
console.log('Library page')
const guestLib = await new Session({ locale: 'en' }).get('/library')
check('a guest is sent to log in', guestLib.status === 307 && guestLib.location === '/login?next=/library', `${guestLib.status} ${guestLib.location}`)
const emptyLib = await u2.s.get('/library')
check('a buyer with no books sees an empty library with a way to browse', emptyLib.status === 200 && emptyLib.html.includes('Your library is empty') && emptyLib.html.includes('href="/books"'))
const lib = await u1.s.get('/library')
check('the library lists the books that were bought', lib.status === 200 && lib.html.includes('Alpha Tales') && lib.html.includes('Beta Guide'))
check("and not someone else's book", !lib.html.includes('Gamma Notes'))
check('each owned format has a read link and a download link', [A.slug].every((slug) => ['read', 'download'].every((verb) => ['pdf', 'epub'].every((f) => lib.html.includes(`href="/library/${slug}/${verb}/${f}"`)))))
check('a book without an EPUB offers only the PDF', lib.html.includes(`/library/${B.slug}/read/pdf`) && !lib.html.includes(`/library/${B.slug}/read/epub`) && !lib.html.includes(`/library/${B.slug}/download/epub`))
check('the library page carries no storage address or signed URL', !/X-Amz|amazonaws|r2\.cloudflarestorage/i.test(lib.html))
const ownerSession = new Session({ locale: 'en' })
await submitForm(ownerSession, '/login', hasField('email'), { email: email('owner'), password: PASSWORD })
const staffLib = await ownerSession.get('/library')
check('staff accounts own no books: the page sends them to their account', staffLib.status === 307 && staffLib.location === '/account', `${staffLib.status} ${staffLib.location}`)
check('the header shows the library link to buyers', lib.html.includes('href="/library"'))
const orderPage = await u1.s.get(`/orders/${purchase1.number}`)
check('a paid order links to the library', orderPage.html.includes('href="/library"') && !orderPage.html.includes('next update'))
const ownedBookPage = await u1.s.get(`/books/${A.slug}`)
check('the shop page of an owned book points to the library instead of selling it again', ownedBookPage.html.includes('In your library') && !ownedBookPage.html.includes('Add to cart'))

// --- the byte stream used by the readers --------------------------------------------------------
console.log('\nReader file stream')
const guestFile = await raw(null, `/library/${A.slug}/file/pdf`)
check('a guest gets 401', guestFile.status === 401, String(guestFile.status))
const emptyFile = await raw(u2.s, `/library/${A.slug}/file/pdf`)
check('a buyer who does not own the book gets 404', emptyFile.status === 404, String(emptyFile.status))
const pdfRes = await raw(u1.s, `/library/${A.slug}/file/pdf`)
check('the owner receives the exact PDF bytes', pdfRes.status === 200 && pdfRes.body.equals(A.pdf), String(pdfRes.status))
check('with the right type and a private, non-cacheable, non-sniffable response', pdfRes.headers.get('content-type') === 'application/pdf' && /private/.test(pdfRes.headers.get('cache-control') ?? '') && /no-store/.test(pdfRes.headers.get('cache-control') ?? '') && pdfRes.headers.get('x-content-type-options') === 'nosniff')
check('shown inline, announces byte ranges, and is sandboxed by CSP', /^inline/.test(pdfRes.headers.get('content-disposition') ?? '') && pdfRes.headers.get('accept-ranges') === 'bytes' && /sandbox/.test(pdfRes.headers.get('content-security-policy') ?? ''))
const epubRes = await raw(u1.s, `/library/${A.slug}/file/epub`)
check('the owner receives the exact EPUB bytes with the EPUB type', epubRes.status === 200 && epubRes.body.equals(A.epub) && epubRes.headers.get('content-type') === 'application/epub+zip')

const range = (value) => raw(u1.s, `/library/${A.slug}/file/pdf`, { Range: value })
const r1 = await range('bytes=0-99')
check('a byte range answers 206 with the right slice and Content-Range', r1.status === 206 && r1.body.equals(A.pdf.subarray(0, 100)) && r1.headers.get('content-range') === `bytes 0-99/${A.pdf.length}`, `${r1.status} ${r1.headers.get('content-range')}`)
const r2 = await range('bytes=100-')
check('an open-ended range returns the rest', r2.status === 206 && r2.body.equals(A.pdf.subarray(100)))
const r3 = await range('bytes=-50')
check('a suffix range returns the last bytes', r3.status === 206 && r3.body.equals(A.pdf.subarray(A.pdf.length - 50)))
const r4 = await range('bytes=0-5,10-20')
check('multiple ranges are ignored and the whole file is sent', r4.status === 200 && r4.body.equals(A.pdf))
const r5 = await range('bytes=abc-def')
check('a malformed range is ignored', r5.status === 200 && r5.body.equals(A.pdf))
const r6 = await range(`bytes=${A.pdf.length + 1000}-`)
check('a range past the end is 416', r6.status === 416, String(r6.status))
const r7 = await range('bytes=50-10')
check('a backwards range is ignored', r7.status === 200)
const ownerFile = await raw(ownerSession, `/library/${A.slug}/file/pdf`)
check('the store owner can open any book (to check how it reads)', ownerFile.status === 200 && ownerFile.body.equals(A.pdf))

// --- no probing ------------------------------------------------------------------------------------
console.log('\nNo probing')
const notMine = await raw(u1.s, `/library/${C.slug}/file/pdf`)
const noSuchBook = await raw(u1.s, '/library/no-such-book/file/pdf')
const noSuchFormat = await raw(u1.s, `/library/${B.slug}/file/epub`)
check("someone else's book, a missing book and a missing format all look the same (404)", [notMine, noSuchBook, noSuchFormat].every((r) => r.status === 404) && notMine.body.equals(noSuchBook.body) && noSuchBook.body.equals(noSuchFormat.body))
check('an unknown format is a 404', (await raw(u1.s, `/library/${A.slug}/file/exe`)).status === 404 && (await raw(u1.s, `/library/${A.slug}/file/PDF`)).status === 404)
check('odd slugs are a 404, never an error', (await Promise.all(['..%2F..%2Fetc', '%00', 'A_B', 'x'.repeat(300), '%E0%A4%A'].map((slug) => raw(u1.s, `/library/${slug}/file/pdf`)))).every((r) => r.status === 404 || r.status === 400), 'a slug caused a 5xx')
check('the guessed id route of the API still needs ownership too', (await api('/api/book-files/1/download', { token: u2.token })).status === 404)

// --- downloads ---------------------------------------------------------------------------------------
console.log('\nDownloads')
const guestDl = await raw(null, `/library/${A.slug}/download/pdf`)
check('a guest is sent to log in', guestDl.status === 303 && /\/login\?next=/.test(guestDl.location ?? ''), `${guestDl.status} ${guestDl.location}`)
check('a buyer who does not own the book gets 404', (await raw(u2.s, `/library/${A.slug}/download/pdf`)).status === 404)
const dl = await raw(u1.s, `/library/${A.slug}/download/pdf`)
check('the owner is redirected to a short-lived signed URL', dl.status === 302 && /X-Amz-Signature=/.test(dl.location ?? '') && /X-Amz-Expires=60(&|$)/.test(dl.location ?? ''), `${dl.status} ${dl.location?.slice(0, 80)}`)
check('the redirect is never cached', /no-store/.test(dl.headers.get('cache-control') ?? ''))
const file = await fetch(dl.location)
const fileBytes = Buffer.from(await file.arrayBuffer())
check('the signed URL downloads the exact file as an attachment named after the book', file.status === 200 && fileBytes.equals(A.pdf) && /attachment/.test(file.headers.get('content-disposition') ?? '') && (file.headers.get('content-disposition') ?? '').includes(`${A.slug}.pdf`), `${file.status} ${file.headers.get('content-disposition')}`)
const dlEpub = await raw(u1.s, `/library/${A.slug}/download/epub`)
const epubFetched = await fetch(dlEpub.location)
check('the EPUB downloads the same way', dlEpub.status === 302 && Buffer.from(await epubFetched.arrayBuffer()).equals(A.epub))
check('a format the book does not have is a 404', (await raw(u1.s, `/library/${B.slug}/download/epub`)).status === 404)

// --- reader pages ----------------------------------------------------------------------------------------
console.log('\nReader pages')
const guestRead = await new Session({ locale: 'en' }).get(`/library/${A.slug}/read/pdf`)
check('a guest is sent to log in and comes back to the book', guestRead.status === 307 && guestRead.location === `/login?next=${encodeURIComponent(`/library/${A.slug}/read/pdf`)}`, `${guestRead.status} ${guestRead.location}`)
const read = await u1.s.get(`/library/${A.slug}/read/pdf`)
check('the owner gets the reader page with the title, a switch to the other format and a download link', read.status === 200 && read.html.includes('Alpha Tales') && read.html.includes('Open as EPUB') && read.html.includes(`/library/${A.slug}/download/pdf`))
check('the reader page carries no storage address or signed URL', !/X-Amz|amazonaws|r2\.cloudflarestorage/i.test(read.html))
check('a book with one format offers no switch', !(await u1.s.get(`/library/${B.slug}/read/pdf`)).html.includes('Open as EPUB'))
check('a buyer who does not own the book gets 404', (await u2.s.get(`/library/${A.slug}/read/pdf`)).status === 404)
check('an unknown format or book gets 404', (await u1.s.get(`/library/${A.slug}/read/exe`)).status === 404 && (await u1.s.get('/library/no-such-book/read/pdf')).status === 404)
const idLib = new Session({ ...Object.fromEntries(u1.s.jar), locale: 'id' })
const idLibPage = await idLib.get('/library')
check('(Indonesian) title and buttons are translated', idLibPage.html.includes('Perpustakaan saya') && idLibPage.html.includes('Baca PDF') && idLibPage.html.includes('Unduh EPUB'))

// --- reading lists -------------------------------------------------------------------------------------
console.log('\nWant to read, finished, downloaded')
const shelfForm = (bookId, shelf) => (f) => hasField('bookId', bookId)(f) && hasField('shelf', shelf)(f)
const rowOf = async (userId, bookId) => (await sql('select shelf, downloaded_at from entitlements where user_id = $1 and book_id = $2', [userId, bookId]))[0]
check('downloading a book earlier in this test was recorded', (await rowOf(u1.id, A.id)).downloaded_at !== null)
await submitForm(u1.s, '/library', shelfForm(A.id, 'want_to_read'))
check('"Want to read" is saved for this buyer', (await rowOf(u1.id, A.id)).shelf === 'want_to_read')
await submitForm(u1.s, '/library', shelfForm(A.id, 'finished'))
check('"Finished" replaces it', (await rowOf(u1.id, A.id)).shelf === 'finished')
const finishedTab = (await u1.s.get('/library?shelf=finished')).html
check('the Finished filter lists only finished books', finishedTab.includes('Alpha Tales') && !finishedTab.includes('Beta Guide'))
const downloadedTab = (await u1.s.get('/library?shelf=downloaded')).html
check('the Downloaded filter lists downloaded books with the date', downloadedTab.includes('Alpha Tales') && downloadedTab.includes('Downloaded '))
await submitForm(u1.s, '/library', shelfForm(A.id, 'none'))
check('pressing the active button takes the book off the list', (await rowOf(u1.id, A.id)).shelf === null)
const stolen = (await u1.s.get('/library')).html
await submitForm(u2.s, '/library', shelfForm(A.id, 'finished'), {}, { page: { html: stolen } }).catch(() => null)
check("another account cannot mark someone else's book", (await rowOf(u1.id, A.id)).shelf === null)

// --- unpublished books stay available to those who paid -------------------------------------------------
console.log('\nUnpublished books and revoked access')
const unpublish = await api(`/api/books/${B.id}`, { method: 'PATCH', token: ownerToken, body: { status: 'draft' } })
check('setup: the owner unpublishes book B', unpublish.ok, JSON.stringify(unpublish.json?.errors ?? ''))
check('the buyer still reads and downloads a book that left the shop', (await raw(u1.s, `/library/${B.slug}/file/pdf`)).status === 200 && (await u1.s.get('/library')).html.includes('Beta Guide'))

// --- a revoked library entry takes access away --------------------------------------------------------------
await sql("update entitlements set status = 'revoked', revoked_at = now() where order_id = $1", [purchase1.order.id])
check('once revoked the file stream is 404 at once', (await raw(u1.s, `/library/${A.slug}/file/pdf`)).status === 404 && (await raw(u1.s, `/library/${B.slug}/file/pdf`)).status === 404)
check('and the download link, the reader page and the library listing too', (await raw(u1.s, `/library/${A.slug}/download/pdf`)).status === 404 && (await u1.s.get(`/library/${A.slug}/read/pdf`)).status === 404 && !(await u1.s.get('/library')).html.includes('Alpha Tales'))
check('a range request cannot sneak past either', (await raw(u1.s, `/library/${A.slug}/file/pdf`, { Range: 'bytes=0-10' })).status === 404)
check("other buyers' libraries are untouched", (await raw(u3.s, `/library/${C.slug}/file/pdf`)).status === 200)
const rebuy = await buy(u1, [A])
check('buying the book again gives access back', rebuy.order.id !== purchase1.order.id && (await raw(u1.s, `/library/${A.slug}/file/pdf`)).status === 200)

await db.end()
summary()
