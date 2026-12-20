/**
 * Fills the DEVELOPMENT database with demo culinary books so the storefront has
 * something to show. Idempotent: books that already exist (same slug) are skipped.
 * Titles, authors and blurbs are invented.
 *
 *   npm run seed:demo                 add the demo books
 *   npm run seed:demo -- --reset      first remove demo content from an earlier seed
 *   npm run seed:demo -- --refresh-files   give existing demo books fresh PDF and EPUB files (keeps books and orders)
 *
 * --reset only touches rows this script created: books whose publisher is "Demo Press",
 * their covers and files, and the demo categories once they have no books left.
 *
 * Safety: refuses to run in production, and refuses to upload to non-local storage
 * (for example your Cloudflare R2 bucket) unless you pass --allow-remote-storage.
 */
import nextEnv from '@next/env'

import { BOOKS, CATEGORIES, DEMO_PUBLISHER, makeCover, makeEpub, makePdf, RETIRED_CATEGORIES, slugify } from './lib/demo-data.mjs'

nextEnv.loadEnvConfig(process.cwd(), false, { info() {}, error: console.error })

const dbUrl = process.env.DATABASE_URL || ''
const storage = process.env.S3_ENDPOINT || ''
const isLocal = (url) => /^(https?:\/\/|postgres(ql)?:\/\/[^@]*@)(localhost|127\.0\.0\.1|\[::1\])([:/]|$)/.test(url)

if (process.env.NODE_ENV === 'production') {
  console.error('Refusing to seed demo data in production.')
  process.exit(1)
}
if (!isLocal(dbUrl)) {
  console.error('Refusing to seed: DATABASE_URL is not a local database.')
  process.exit(1)
}
if (!storage) {
  console.error('S3_ENDPOINT is not set. Start local storage (docker compose up -d) or configure R2 in .env.')
  process.exit(1)
}
if (!isLocal(storage) && !process.argv.includes('--allow-remote-storage')) {
  console.error(
    `Storage is ${new URL(storage).host}, which is not local. Demo files would be uploaded there.\n` +
      'Point .env at the local S3 container (see .env.example), or pass --allow-remote-storage if you really mean it.',
  )
  process.exit(1)
}

const { getPayload } = await import('payload')
const { default: config } = await import('../src/payload.config.ts')
const payload = await getPayload({ config })

if (process.argv.includes('--reset')) {
  const demoBooks = await payload.find({ collection: 'books', where: { publisher: { equals: DEMO_PUBLISHER } }, limit: 500, depth: 0, overrideAccess: true, context: { skipRevalidate: true } })
  const coverIds = demoBooks.docs.map((b) => (typeof b.cover === 'object' && b.cover ? b.cover.id : b.cover)).filter(Boolean)
  for (const book of demoBooks.docs) {
    await payload.delete({ collection: 'books', id: book.id, overrideAccess: true, context: { skipRevalidate: true } })
  }
  for (const id of coverIds) {
    await payload.delete({ collection: 'covers', id, overrideAccess: true, context: { skipRevalidate: true } }).catch(() => {})
  }
  for (const name of [...CATEGORIES, ...RETIRED_CATEGORIES]) {
    const found = await payload.find({ collection: 'categories', where: { name: { equals: name } }, limit: 1, depth: 0, overrideAccess: true })
    const category = found.docs[0]
    if (!category) continue
    const inUse = await payload.count({ collection: 'books', where: { categories: { contains: category.id } }, overrideAccess: true })
    if (inUse.totalDocs === 0) await payload.delete({ collection: 'categories', id: category.id, overrideAccess: true, context: { skipRevalidate: true } })
  }
  console.log(`Removed ${demoBooks.docs.length} demo books and their covers and files.\n`)
}

const categoryIds = {}
for (const name of CATEGORIES) {
  const existing = await payload.find({ collection: 'categories', where: { name: { equals: name } }, limit: 1, overrideAccess: true })
  categoryIds[name] = existing.docs[0]?.id ?? (await payload.create({ collection: 'categories', data: { name }, overrideAccess: true })).id
}

/**
 * Gives a demo book both formats with the current demo content. A format that already exists is replaced IN
 * PLACE (a published book may never be left without a file, so deleting first is not allowed); a missing one is added.
 */
async function putFiles(book, source) {
  const old = await payload.find({ collection: 'book-files', where: { book: { equals: book.id } }, limit: 10, depth: 0, overrideAccess: true })
  for (const [data, mimetype, ext] of [
    [makePdf(source), 'application/pdf', 'pdf'],
    [makeEpub(source), 'application/epub+zip', 'epub'],
  ]) {
    const file = { data, mimetype, name: `${book.slug}.${ext}`, size: data.length }
    const existing = old.docs.find((doc) => doc.format === ext)
    if (existing) await payload.update({ collection: 'book-files', id: existing.id, data: {}, file, overrideAccess: true, context: { skipRevalidate: true } })
    else await payload.create({ collection: 'book-files', data: { book: book.id }, file, overrideAccess: true, context: { skipRevalidate: true } })
  }
}

const refreshFiles = process.argv.includes('--refresh-files')
let created = 0
let skipped = 0
let refreshed = 0
for (const [title, authors, category, idr, usd, description, colors] of BOOKS) {
  const existing = await payload.find({ collection: 'books', where: { slug: { equals: slugify(title) } }, limit: 1, overrideAccess: true })
  if (existing.docs.length) {
    if (refreshFiles && existing.docs[0].publisher === DEMO_PUBLISHER) {
      await putFiles(existing.docs[0], { title, authors, description })
      refreshed++
      console.log(`  refreshed files of ${title}`)
    }
    skipped++
    continue
  }
  const prices = [
    ...(idr ? [{ currency: 'IDR', amount: idr }] : []),
    ...(usd ? [{ currency: 'USD', amount: usd }] : []),
  ]
  const book = await payload.create({
    collection: 'books',
    data: { title, authors, description, prices, categories: [categoryIds[category]], language: 'en', pageCount: 180 + (title.length % 7) * 40, publisher: DEMO_PUBLISHER, status: 'draft' },
    overrideAccess: true,
    context: { skipRevalidate: true },
  })
  const png = await makeCover(title, authors, colors)
  const cover = await payload.create({
    collection: 'covers',
    data: { alt: `Cover of ${title}` },
    file: { data: png, mimetype: 'image/png', name: `${book.slug}.png`, size: png.length },
    overrideAccess: true,
    context: { skipRevalidate: true },
  })
  await putFiles(book, { title, authors, description })
  await payload.update({ collection: 'books', id: book.id, data: { cover: cover.id, status: 'published' }, overrideAccess: true, context: { skipRevalidate: true } })
  created++
  console.log(`  created ${title}`)
}

console.log(`\nDone: ${created} created, ${skipped} already existed${refreshFiles ? `, ${refreshed} had their files refreshed` : ''}. If the storefront still shows old data, restart "npm run dev" (the catalog cache lasts up to an hour).`)
process.exit(0)
