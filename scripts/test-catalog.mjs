/**
 * Black-box test for categories, books, covers and book files (PR3).
 * Needs an EMPTY users table (it bootstraps the superadmin) and throwaway
 * upload folders. Never run it against real data:
 *
 *   docker exec ebookstore-postgres psql -U ebookstore -d postgres -c "DROP DATABASE IF EXISTS ebookstore_test WITH (FORCE)"
 *   docker exec ebookstore-postgres psql -U ebookstore -d postgres -c "CREATE DATABASE ebookstore_test"
 *   DATABASE_URL=postgresql://ebookstore:ebookstore_dev_password@localhost:5432/ebookstore_test \
 *   NEXT_PUBLIC_SERVER_URL=http://localhost:3100 UPLOADS_DIR=$TMP/up PRIVATE_UPLOADS_DIR=$TMP/priv \
 *     npx next dev -p 3100
 *   node scripts/test-catalog.mjs http://localhost:3100
 */
import { crc32 } from 'node:zlib'

import sharp from 'sharp'

import { formatAmount } from '../src/lib/currency.ts'

const BASE = process.argv[2] || 'http://localhost:3100'
const PASSWORD = 'Test-password-123!'
const run = Date.now()

let failed = 0
let passed = 0
const check = (name, condition, detail = '') => {
  if (condition) {
    passed++
    console.log(`  ok   ${name}`)
  } else {
    failed++
    console.log(`  FAIL ${name} ${detail}`)
  }
}

async function api(path, { method = 'GET', body, token, form } = {}) {
  const headers = {}
  if (token) headers.Authorization = `JWT ${token}`
  if (!form) headers['Content-Type'] = 'application/json'
  const res = await fetch(path.startsWith("http") ? path : `${BASE}${path}`, {
    method,
    headers,
    body: form ?? (body ? JSON.stringify(body) : undefined),
  })
  const raw = Buffer.from(await res.arrayBuffer())
  let json = null
  try {
    json = JSON.parse(raw.toString('utf8'))
  } catch {}
  return { status: res.status, ok: res.ok, json, raw }
}

const upload = (collection, data, file, token) => {
  const form = new FormData()
  form.append('_payload', JSON.stringify(data))
  form.append('file', new Blob([file.buffer], { type: file.type }), file.name)
  return api(`/api/${collection}`, { method: 'POST', form, token })
}

// --- sample files --------------------------------------------------------
const pdfFile = (name = 'sample.pdf') => ({
  name,
  type: 'application/pdf',
  buffer: Buffer.from(
    '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\nxref\n0 1\n0000000000 65535 f \ntrailer<</Root 1 0 R/Size 4>>\nstartxref\n0\n%%EOF\n',
  ),
})

/** Minimal valid EPUB container: a zip whose first entry is an uncompressed "mimetype". */
function epubFile(name = 'sample.epub') {
  const entries = [
    ['mimetype', 'application/epub+zip'],
    [
      'META-INF/container.xml',
      '<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>',
    ],
  ]
  const local = []
  const central = []
  let offset = 0
  for (const [entryName, content] of entries) {
    const nameBuf = Buffer.from(entryName)
    const data = Buffer.from(content)
    const crc = crc32(data)
    const lh = Buffer.alloc(30)
    lh.writeUInt32LE(0x04034b50, 0)
    lh.writeUInt16LE(20, 4)
    lh.writeUInt32LE(crc, 14)
    lh.writeUInt32LE(data.length, 18)
    lh.writeUInt32LE(data.length, 22)
    lh.writeUInt16LE(nameBuf.length, 26)
    local.push(lh, nameBuf, data)
    const ch = Buffer.alloc(46)
    ch.writeUInt32LE(0x02014b50, 0)
    ch.writeUInt16LE(20, 4)
    ch.writeUInt16LE(20, 6)
    ch.writeUInt32LE(crc, 16)
    ch.writeUInt32LE(data.length, 20)
    ch.writeUInt32LE(data.length, 24)
    ch.writeUInt16LE(nameBuf.length, 28)
    ch.writeUInt32LE(offset, 42)
    central.push(ch, nameBuf)
    offset += 30 + nameBuf.length + data.length
  }
  const centralBuf = Buffer.concat(central)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(entries.length, 8)
  end.writeUInt16LE(entries.length, 10)
  end.writeUInt32LE(centralBuf.length, 12)
  end.writeUInt32LE(offset, 16)
  return { name, type: 'application/epub+zip', buffer: Buffer.concat([...local, centralBuf, end]) }
}

const png = async (name = 'cover.png') => ({
  name,
  type: 'image/png',
  buffer: await sharp({ create: { width: 1200, height: 1800, channels: 3, background: '#336699' } }).png().toBuffer(),
})

const email = (label) => `${label}-${run}@example.test`
const mkUser = (label, extra = {}) => ({ email: email(label), password: PASSWORD, name: `Test ${label}`, ...extra })
const login = async (label) => {
  const r = await api('/api/users/login', { method: 'POST', body: { email: email(label), password: PASSWORD } })
  return r.json?.token
}

console.log(`Testing ${BASE}\n`)

// --- setup ---------------------------------------------------------------
const first = await api('/api/users/first-register', { method: 'POST', body: mkUser('superadmin') })
if (!first.ok) {
  console.log('Setup failed. The users table must be empty:', JSON.stringify(first.json))
  process.exit(2)
}
const saToken = first.json.token
await api('/api/users', { method: 'POST', token: saToken, body: mkUser('owner', { role: 'owner' }) })
await api('/api/users', { method: 'POST', body: mkUser('buyer') })
const ownerToken = await login('owner')
const buyerToken = await login('buyer')

// --- categories -----------------------------------------------------------
console.log('Categories')
const cat = await api('/api/categories', { method: 'POST', token: ownerToken, body: { name: 'Science Fiction & Fantasy' } })
check('owner can create a category', cat.ok, JSON.stringify(cat.json))
check('category slug is generated', cat.json?.doc?.slug === 'science-fiction-fantasy', cat.json?.doc?.slug)
const catDup = await api('/api/categories', { method: 'POST', token: ownerToken, body: { name: 'Science Fiction & Fantasy' } })
check('duplicate category name is rejected', catDup.status === 400, String(catDup.status))
const catBuyer = await api('/api/categories', { method: 'POST', token: buyerToken, body: { name: 'Nope' } })
check('buyer cannot create a category', catBuyer.status === 403, String(catBuyer.status))
const catAnon = await api('/api/categories')
check('guests can list categories', catAnon.ok && catAnon.json.docs.length === 1)

// --- covers ---------------------------------------------------------------
console.log('\nCovers')
const coverRes = await upload('covers', { alt: 'Cover of Test Book' }, await png(), ownerToken)
check('owner can upload a cover', coverRes.ok, JSON.stringify(coverRes.json))
const cover = coverRes.json?.doc
check('cover has generated sizes', Boolean(cover?.sizes?.thumbnail?.url && cover?.sizes?.card?.url && cover?.sizes?.detail?.url))
const coverFile = await api(cover?.sizes?.card?.url ?? '/missing')
check('guests can fetch cover images', coverFile.ok && coverFile.raw.length > 100, String(coverFile.status))
const badCover = await upload('covers', { alt: 'x' }, { name: 'x.png', type: 'image/png', buffer: Buffer.from('not an image at all') }, ownerToken)
check('non-image content is rejected as a cover', badCover.status >= 400, String(badCover.status))
const coverBuyer = await upload('covers', { alt: 'x' }, await png('b.png'), buyerToken)
check('buyer cannot upload covers', coverBuyer.status === 403, String(coverBuyer.status))

// --- books ----------------------------------------------------------------
console.log('\nBooks')
const bookData = {
  title: 'Test Book: A Guide',
  authors: ['Jane Author', 'John Writer'],
  description: 'A book used by the automated tests.',
  prices: [
    { currency: 'IDR', amount: 149000 },
    { currency: 'USD', amount: 999 },
  ],
  categories: [cat.json?.doc?.id],
  cover: cover?.id,
  isbn: '978-0-306-40615-7',
}
const book = await api('/api/books', { method: 'POST', token: ownerToken, body: bookData })
check('owner can create a draft book', book.ok, JSON.stringify(book.json))
const b = book.json?.doc
check('book slug is generated from the title', b?.slug === 'test-book-a-guide', b?.slug)
check('new books are drafts', b?.status === 'draft')
check('ISBN is normalised', b?.isbn === '9780306406157', b?.isbn)
const sameTitle = await api('/api/books', { method: 'POST', token: ownerToken, body: { ...bookData, categories: [] } })
check('duplicate slug is rejected', sameTitle.status === 400, String(sameTitle.status))
const price = (prices, title) => api('/api/books', { method: 'POST', token: ownerToken, body: { ...bookData, title, prices } })
check('book stores one price per currency', b?.prices?.length === 2 && b.prices[0].currency === 'IDR' && b.prices[1].amount === 999, JSON.stringify(b?.prices))
check('negative price is rejected', (await price([{ currency: 'IDR', amount: -5 }], 'Negative')).status === 400)
check('fractional amount is rejected', (await price([{ currency: 'USD', amount: 10.5 }], 'Fraction')).status === 400)
check('a book without prices is rejected', (await price([], 'No price')).status === 400)
check('duplicate currency is rejected', (await price([{ currency: 'USD', amount: 1 }, { currency: 'USD', amount: 2 }], 'Dup cur')).status === 400)
check('unsupported currency is rejected', (await price([{ currency: 'EUR', amount: 100 }], 'Euro')).status === 400)
check('a single-currency book is allowed', (await price([{ currency: 'IDR', amount: 50000 }], 'Only rupiah')).ok)
check('formatAmount renders IDR without decimals', /^Rp\s?149\.000$/.test(formatAmount(149000, 'IDR')), formatAmount(149000, 'IDR'))
check('formatAmount renders USD cents', formatAmount(999, 'USD') === '$9.99', formatAmount(999, 'USD'))
const badIsbn = await api('/api/books', { method: 'POST', token: ownerToken, body: { ...bookData, title: 'Bad isbn', isbn: '123' } })
check('invalid ISBN is rejected', badIsbn.status === 400, String(badIsbn.status))
const buyerBook = await api('/api/books', { method: 'POST', token: buyerToken, body: { ...bookData, title: 'Buyer book' } })
check('buyer cannot create a book', buyerBook.status === 403, String(buyerBook.status))
const publishEarly = await api('/api/books', { method: 'POST', token: ownerToken, body: { ...bookData, title: 'Too early', status: 'published' } })
check('cannot publish at creation (no files yet)', publishEarly.status === 400, String(publishEarly.status))

console.log('\nDraft visibility')
const anonDraft = await api(`/api/books?where[slug][equals]=${b?.slug}`)
check('guests cannot see draft books', anonDraft.ok && anonDraft.json.docs.length === 0)
const anonDraftById = await api(`/api/books/${b?.id}`)
check('guests cannot fetch a draft by id', [403, 404].includes(anonDraftById.status), String(anonDraftById.status))
const ownerDraft = await api(`/api/books/${b?.id}`, { token: ownerToken })
check('owner can see drafts', ownerDraft.ok)

console.log('\nPublishing rules')
const publishNoFiles = await api(`/api/books/${b?.id}`, { method: 'PATCH', token: ownerToken, body: { status: 'published' } })
check('cannot publish without an ebook file', publishNoFiles.status === 400, String(publishNoFiles.status))

// --- book files -----------------------------------------------------------
console.log('\nBook files')
const pdf = await upload('book-files', { book: b?.id }, pdfFile(), ownerToken)
check('owner can upload a PDF', pdf.ok, JSON.stringify(pdf.json))
check('PDF format is detected', pdf.json?.doc?.format === 'pdf', pdf.json?.doc?.format)
const pdf2 = await upload('book-files', { book: b?.id }, pdfFile('second.pdf'), ownerToken)
check('a second PDF for the same book is rejected', pdf2.status === 400, String(pdf2.status))
const epub = await upload('book-files', { book: b?.id }, epubFile(), ownerToken)
check('owner can upload an EPUB', epub.ok, JSON.stringify(epub.json))
check('EPUB format is detected', epub.json?.doc?.format === 'epub', epub.json?.doc?.format)
const txtAsPdf = await upload('book-files', { book: b?.id }, { name: 'fake.pdf', type: 'application/pdf', buffer: Buffer.from('just some text, not a pdf') }, ownerToken)
check('a text file renamed to .pdf is rejected', txtAsPdf.status >= 400, String(txtAsPdf.status))
const exeAsPdf = await upload('book-files', { book: b?.id }, { name: 'evil.pdf', type: 'application/pdf', buffer: Buffer.concat([Buffer.from('MZ'), Buffer.alloc(200)]) }, ownerToken)
check('an executable renamed to .pdf is rejected', exeAsPdf.status >= 400, String(exeAsPdf.status))
const fileBuyer = await upload('book-files', { book: b?.id }, pdfFile('buyer.pdf'), buyerToken)
check('buyer cannot upload book files', fileBuyer.status === 403, String(fileBuyer.status))

console.log('\nBook file privacy')
const pdfUrl = pdf.json?.doc?.url
const dlOwner = await api(pdfUrl, { token: ownerToken })
check('owner can download an ebook file', dlOwner.ok && dlOwner.raw.subarray(0, 5).toString() === '%PDF-', String(dlOwner.status))
const dlAnon = await api(pdfUrl)
check('guests cannot download an ebook file', dlAnon.status === 403 || dlAnon.status === 401, String(dlAnon.status))
const dlBuyer = await api(pdfUrl, { token: buyerToken })
check('a buyer without a purchase cannot download', dlBuyer.status === 403, String(dlBuyer.status))
const listAnon = await api('/api/book-files')
check('guests cannot list book files', listAnon.status === 403 || (listAnon.json?.docs?.length ?? 0) === 0, String(listAnon.status))
const listBuyer = await api('/api/book-files', { token: buyerToken })
check('buyers cannot list book files', listBuyer.status === 403 || (listBuyer.json?.docs?.length ?? 0) === 0, String(listBuyer.status))
const staticGuess = await api(`/private-uploads/book-files/${pdf.json?.doc?.filename}`)
check('files are not reachable as static assets', staticGuess.status === 404, String(staticGuess.status))
const bookNoLeak = await api(`/api/books/${b?.id}`, { token: ownerToken })
check('book documents do not embed file URLs', !JSON.stringify(bookNoLeak.json).includes('book-files/file'))

console.log('\nPublish and guest visibility')
const publish = await api(`/api/books/${b?.id}`, { method: 'PATCH', token: ownerToken, body: { status: 'published' } })
check('owner can publish a complete book', publish.ok, JSON.stringify(publish.json))
check('publishedAt is set', Boolean(publish.json?.doc?.publishedAt))
const pubList = await api('/api/books?depth=1')
check('guests see the published book', pubList.ok && pubList.json.docs.length === 1 && pubList.json.docs[0].slug === 'test-book-a-guide', JSON.stringify(pubList.json?.docs?.length))
const filtered = await api(`/api/books?where[categories][in]=${cat.json?.doc?.id}`)
check('catalog can be filtered by category', filtered.ok && filtered.json.docs.length === 1)
check('guests cannot see ebook file data on a book', !JSON.stringify(pubList.json).includes('book-files'))
const delLast = await api(`/api/book-files/${epub.json?.doc?.id}`, { method: 'DELETE', token: ownerToken })
check('one file of a live book can be removed while another remains', delLast.ok, String(delLast.status))
const delLastReal = await api(`/api/book-files/${pdf.json?.doc?.id}`, { method: 'DELETE', token: ownerToken })
check('the last file of a live book cannot be removed', delLastReal.status === 400, String(delLastReal.status))
const unpublishCover = await api(`/api/books/${b?.id}`, { method: 'PATCH', token: ownerToken, body: { cover: null } })
check('a live book cannot lose its cover', unpublishCover.status === 400, String(unpublishCover.status))
const patchTitle = await api(`/api/books/${b?.id}`, { method: 'PATCH', token: ownerToken, body: { title: 'Renamed Test Book' } })
check('editing the title keeps the slug stable', patchTitle.json?.doc?.slug === 'test-book-a-guide', patchTitle.json?.doc?.slug)

console.log('\nDeleting a book')
const draftBook = await api('/api/books', { method: 'POST', token: ownerToken, body: { ...bookData, title: 'To be deleted', cover: undefined, categories: [] } })
const draftFile = await upload('book-files', { book: draftBook.json?.doc?.id }, epubFile('gone.epub'), ownerToken)
check('setup: draft book with a file', draftBook.ok && draftFile.ok)
const delBook = await api(`/api/books/${draftBook.json?.doc?.id}`, { method: 'DELETE', token: ownerToken })
check('owner can delete a book', delBook.ok, String(delBook.status))
const orphan = await api(`/api/book-files/${draftFile.json?.doc?.id}`, { token: ownerToken })
check('deleting a book removes its files', orphan.status === 404, String(orphan.status))

console.log(`\n${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
