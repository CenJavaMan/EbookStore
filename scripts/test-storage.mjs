/**
 * Black-box test for private object storage and signed URLs (PR4).
 * Run through the test runner (it provides a disposable S3 bucket):
 *
 *   npm test -- storage
 */
import { HeadObjectCommand, S3Client } from '@aws-sdk/client-s3'

import { bookFileKey, createBookFileUrl } from '../src/lib/storage/signed-url.ts'
import { s3ClientConfig, BUCKET, COVERS_PREFIX } from '../src/lib/storage/config.ts'

import { api, BASE, check, email, login, mkUser, pdfFile, png, summary, upload } from './lib/helpers.mjs'

const s3 = new S3Client(s3ClientConfig)
const objectExists = async (key) => {
  try {
    await s3.send(new HeadObjectCommand({ Bucket: BUCKET, Key: key }))
    return true
  } catch (error) {
    if (error?.$metadata?.httpStatusCode === 404 || error?.name === 'NotFound') return false
    throw error
  }
}
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

console.log(`Testing ${BASE} (bucket ${BUCKET})\n`)

// --- setup ---------------------------------------------------------------
const first = await api('/api/users/first-register', { method: 'POST', body: mkUser('superadmin') })
if (!first.ok) {
  console.log('Setup failed. The users table must be empty:', JSON.stringify(first.json))
  process.exit(2)
}
await api('/api/users', { method: 'POST', token: first.json.token, body: mkUser('owner', { role: 'owner' }) })
await api('/api/users', { method: 'POST', body: mkUser('buyer') })
await api('/api/users', { method: 'POST', body: mkUser('buyer2') })
const ownerToken = await login('owner')
const buyerToken = await login('buyer')

const book = await api('/api/books', {
  method: 'POST',
  token: ownerToken,
  body: { title: 'Storage Test Book', authors: ['A. Author'], description: 'x', prices: [{ currency: 'USD', amount: 100 }] },
})
const bookId = book.json?.doc?.id
const pdf = await upload('book-files', { book: bookId }, pdfFile(), ownerToken)
const file = pdf.json?.doc
check('setup: owner uploaded a PDF', pdf.ok && Boolean(file?.filename), JSON.stringify(pdf.json))

// --- where the bytes live ---------------------------------------------
console.log('Storage location')
const key = bookFileKey(file ?? {})
check('the PDF is stored in the bucket under book-files/', await objectExists(key), key)
const direct = await fetch(`${s3ClientConfig.endpoint}/${BUCKET}/${key}`)
check('the bucket refuses anonymous reads', !direct.ok, `HTTP ${direct.status}`)

// --- download endpoint ---------------------------------------------------
console.log('\nDownload endpoint (signed URL service)')
const endpoint = `/api/book-files/${file?.id}/download`
const anon = await api(endpoint)
check('anonymous users get 401', anon.status === 401, String(anon.status))
const buyer = await api(endpoint, { token: buyerToken })
check('a buyer without a purchase gets 404 (fails closed, hides existence)', buyer.status === 404, String(buyer.status))
const missing = await api('/api/book-files/999999/download', { token: ownerToken })
check('a missing file gets 404', missing.status === 404, String(missing.status))
const badId = await api('/api/book-files/not-a-number/download', { token: ownerToken })
check('a malformed id gets 404', badId.status === 404, String(badId.status))
const badPurpose = await api(`${endpoint}?purpose=hack`, { token: ownerToken })
check('an unknown purpose gets 400', badPurpose.status === 400, String(badPurpose.status))

const dl = await api(endpoint, { token: ownerToken })
check('staff get a signed URL', dl.ok && typeof dl.json?.url === 'string', JSON.stringify(dl.json))
check('the response is never cached', (dl.headers.get('cache-control') ?? '').includes('no-store'))
check('download URLs live 60 seconds', dl.json?.expiresIn === 60, String(dl.json?.expiresIn))
check('the suggested filename comes from the book slug', dl.json?.filename === 'storage-test-book.pdf', dl.json?.filename)

const fetched = await fetch(dl.json?.url ?? 'http://invalid.invalid')
const body = Buffer.from(await fetched.arrayBuffer())
check('the signed URL serves the file straight from storage', fetched.ok && body.subarray(0, 5).toString() === '%PDF-', `HTTP ${fetched.status}`)
const disposition = fetched.headers.get('content-disposition') ?? ''
check('download URLs force an attachment with the right name', /attachment/.test(disposition) && disposition.includes('storage-test-book.pdf'), disposition)

const read = await api(`${endpoint}?purpose=read`, { token: ownerToken })
check('read URLs live 15 minutes', read.json?.expiresIn === 900, String(read.json?.expiresIn))
const readRes = await fetch(read.json?.url ?? 'http://invalid.invalid')
check('read URLs are served inline for in-browser readers', /inline/.test(readRes.headers.get('content-disposition') ?? ''), readRes.headers.get('content-disposition'))

// --- signed URL security --------------------------------------------------
console.log('\nSigned URL security')
const short = await createBookFileUrl({ file, downloadName: 'x.pdf', purpose: 'download', expiresIn: 2 })
check('a fresh short-lived URL works', (await fetch(short.url)).ok)
await sleep(3500)
const expired = await fetch(short.url)
check('the URL stops working after it expires', !expired.ok, `HTTP ${expired.status}`)

const clamped = await createBookFileUrl({ file, downloadName: 'x.pdf', purpose: 'read', expiresIn: 999999 })
check('the lifetime is capped at 15 minutes', clamped.expiresIn === 900, String(clamped.expiresIn))

const tampered = new URL(dl.json.url)
tampered.searchParams.set('X-Amz-Signature', '0'.repeat(64))
check('a forged signature is rejected', !(await fetch(tampered)).ok)

const swapped = new URL(dl.json.url)
swapped.pathname = swapped.pathname.replace(file.filename, 'other-file.pdf')
check('a signed URL cannot be reused for a different file', !(await fetch(swapped)).ok)

// --- Payload's own file route ---------------------------------------------
console.log('\nPayload file route')
const routeAnon = await api(file.url, { redirect: 'manual' })
check('guests are refused on the file route', routeAnon.status === 403 || routeAnon.status === 401, String(routeAnon.status))
const routeBuyer = await api(file.url, { token: buyerToken, redirect: 'manual' })
check('buyers are refused on the file route', routeBuyer.status === 403, String(routeBuyer.status))
const routeOwner = await api(file.url, { token: ownerToken, redirect: 'manual' })
const location = routeOwner.headers.get('location') ?? ''
check('staff are redirected to a signed URL', routeOwner.status === 302 && location.includes('X-Amz-Signature'), `${routeOwner.status} ${location.slice(0, 60)}`)
check('that redirect lives 60 seconds', new URL(location || 'http://x').searchParams.get('X-Amz-Expires') === '60')

// --- covers ---------------------------------------------------------------
console.log('\nCovers')
const coverRes = await upload('covers', { alt: 'Storage cover' }, await png(), ownerToken)
const cover = coverRes.json?.doc
check('a cover uploads to storage', coverRes.ok, JSON.stringify(coverRes.json))
check('the cover is stored under covers/', await objectExists(`${COVERS_PREFIX}/${cover?.filename}`), cover?.filename)
check('the generated sizes are stored too', await objectExists(`${COVERS_PREFIX}/${cover?.sizes?.card?.filename}`), cover?.sizes?.card?.filename)
const coverGuest = await fetch(cover?.sizes?.card?.url ?? 'http://invalid.invalid')
check('guests can view covers through the app', coverGuest.ok && (coverGuest.headers.get('content-type') ?? '').startsWith('image/'), `HTTP ${coverGuest.status}`)
const coverDirect = await fetch(`${s3ClientConfig.endpoint}/${BUCKET}/${COVERS_PREFIX}/${cover?.filename}`)
check('covers are not publicly readable straight from the bucket', !coverDirect.ok, `HTTP ${coverDirect.status}`)

// --- cleanup of stored objects ---------------------------------------------
console.log('\nDeleting')
const delCover = await api(`/api/covers/${cover?.id}`, { method: 'DELETE', token: ownerToken })
check('deleting a cover removes it from storage', delCover.ok && !(await objectExists(`${COVERS_PREFIX}/${cover?.filename}`)))
const delBook = await api(`/api/books/${bookId}`, { method: 'DELETE', token: ownerToken })
check('deleting a book succeeds', delBook.ok, String(delBook.status))
check('deleting a book removes its files from storage', !(await objectExists(key)))
const afterDelete = await api(endpoint, { token: ownerToken })
check('a deleted file no longer yields URLs', afterDelete.status === 404, String(afterDelete.status))

summary()
