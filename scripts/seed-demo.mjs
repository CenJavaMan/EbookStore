/**
 * Fills the DEVELOPMENT database with demo culinary books so the storefront has
 * something to show. Idempotent: books that already exist (same slug) are skipped.
 * Titles, authors and blurbs are invented.
 *
 *   npm run seed:demo                 add the demo books
 *   npm run seed:demo -- --reset      first remove demo content from an earlier seed
 *
 * --reset only touches rows this script created: books whose publisher is "Demo Press",
 * their covers and files, and the demo categories once they have no books left.
 *
 * Safety: refuses to run in production, and refuses to upload to non-local storage
 * (for example your Cloudflare R2 bucket) unless you pass --allow-remote-storage.
 */
import nextEnv from '@next/env'
import sharp from 'sharp'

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

const DEMO_PUBLISHER = 'Demo Press'

const CATEGORIES = ['Indonesian Cuisine', 'Baking & Desserts', 'Everyday Cooking', 'Healthy Eating', 'Drinks & Coffee', 'Food Culture']

// Categories from earlier versions of this seed, removed by --reset when empty.
const RETIRED_CATEGORIES = ['Fiction', 'Non-Fiction', 'Technology', 'Children']

// [title, authors, category, IDR price, USD cents, description, [dark, light] cover colors]
const BOOKS = [
  ['Dapur Rempah', ['Sari Wulandari'], 'Indonesian Cuisine', 119000, 899, 'Everyday Indonesian cooking built on a handful of spice pastes. Learn bumbu dasar once, then cook forty home-style dishes from rendang to soto.', ['#7c2d12', '#fdba74']],
  ['The Sambal Bible', ['Budi Santoso'], 'Indonesian Cuisine', 89000, 699, 'Sixty chili sauces from across the archipelago, with notes on heat, fermentation and what to serve them with.', ['#7f1d1d', '#fca5a5']],
  ['Jajan Pasar', ['Ratna Dewi'], 'Indonesian Cuisine', 79000, null, 'Traditional market snacks, from klepon to kue lapis, with step-by-step methods and tips for getting the texture right. Sold in IDR only.', ['#14532d', '#bbf7d0']],
  ['Sourdough at Home', ['Clara Whitfield'], 'Baking & Desserts', 129000, 999, 'From first starter to open-crumb loaves. A calm, practical guide to bread baking in a small home kitchen.', ['#78350f', '#fde68a']],
  ['Pastry Without Fear', ['Elise Moreau'], 'Baking & Desserts', 139000, 1099, 'Laminated dough, choux and tarts explained through photos of what can go wrong, and how to fix it.', ['#9a3412', '#fed7aa']],
  ['Chocolate, Bean to Bar', ['Nora Beck'], 'Baking & Desserts', 149000, 1199, 'How cacao becomes chocolate, with recipes for ganache, brownies and a simple bean-to-bar method for curious home cooks.', ['#292524', '#d6a77a']],
  ['One-Pot Weeknights', ['Marcus Lee'], 'Everyday Cooking', 99000, 799, 'Fifty dinners that use a single pot and thirty minutes of attention. Shopping lists and swaps included.', ['#b45309', '#fef3c7']],
  ['Meal Prep for Busy Weeks', ['Tomas Berg'], 'Everyday Cooking', 109000, 899, 'Cook once on Sunday, eat well all week. Plans for one, two and four people, with freezer notes.', ['#0f766e', '#ccfbf1']],
  ['The Plant-Forward Kitchen', ['Anika Rao'], 'Healthy Eating', 119000, 899, 'Vegetable-led cooking that does not feel like a compromise: bowls, soups, grains and big salads.', ['#166534', '#d9f99d']],
  ['Cold Brew and Beyond', ['Diego Alvarez'], 'Drinks & Coffee', 89000, 699, 'Coffee, tea and non-alcoholic drinks for the home bar: syrups, infusions and a guide to brewing methods.', ['#1c1917', '#fbbf24']],
  ['Street Food Atlas', ['Mai Tran'], 'Food Culture', 139000, 1099, 'A traveling eater’s guide to Southeast Asian street food, with the stories behind forty beloved dishes.', ['#9f1239', '#fecdd3']],
  ['Kitchen Science for Curious Cooks', ['Helen Park'], 'Food Culture', null, 1499, 'Why onions caramelize, why bread rises and why salt matters: the chemistry of cooking, explained plainly. Sold in USD only.', ['#1e3a8a', '#bfdbfe']],
]

const PDF = Buffer.from(
  '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\nxref\n0 1\n0000000000 65535 f \ntrailer<</Root 1 0 R/Size 4>>\nstartxref\n0\n%%EOF\n',
)

const escapeXml = (text) => text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c])

function wrap(text, max) {
  const lines = []
  let line = ''
  for (const word of text.split(' ')) {
    if ((line + ' ' + word).trim().length > max) {
      lines.push(line)
      line = word
    } else line = (line + ' ' + word).trim()
  }
  if (line) lines.push(line)
  return lines
}

/** A simple typographic cover: gradient, a circle motif, title and author. */
async function makeCover(title, authors, [dark, light]) {
  const lines = wrap(title, 14)
  const titleSvg = lines
    .map((l, i) => `<text x="100" y="${620 + i * 120}" font-family="Georgia, 'Times New Roman', serif" font-size="104" font-weight="700" fill="${light}">${escapeXml(l)}</text>`)
    .join('')
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="1800" viewBox="0 0 1200 1800">
    <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${dark}"/><stop offset="1" stop-color="#000" stop-opacity="0.55"/></linearGradient></defs>
    <rect width="1200" height="1800" fill="${dark}"/><rect width="1200" height="1800" fill="url(#g)"/>
    <circle cx="900" cy="300" r="200" fill="none" stroke="${light}" stroke-width="10" opacity="0.9"/>
    <circle cx="900" cy="300" r="150" fill="${light}" opacity="0.18"/>
    <circle cx="900" cy="300" r="95" fill="none" stroke="${light}" stroke-width="4" opacity="0.6"/>
    ${titleSvg}
    <rect x="100" y="${660 + lines.length * 120}" width="140" height="8" fill="${light}"/>
    <text x="100" y="1640" font-family="Arial, Helvetica, sans-serif" font-size="56" letter-spacing="6" fill="${light}" opacity="0.85">${escapeXml(authors[0].toUpperCase())}</text>
  </svg>`
  return sharp(Buffer.from(svg)).png().toBuffer()
}

const slugify = (s) => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')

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

let created = 0
let skipped = 0
for (const [title, authors, category, idr, usd, description, colors] of BOOKS) {
  const existing = await payload.find({ collection: 'books', where: { slug: { equals: slugify(title) } }, limit: 1, overrideAccess: true })
  if (existing.docs.length) {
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
  await payload.create({
    collection: 'book-files',
    data: { book: book.id },
    file: { data: PDF, mimetype: 'application/pdf', name: `${book.slug}.pdf`, size: PDF.length },
    overrideAccess: true,
    context: { skipRevalidate: true },
  })
  await payload.update({ collection: 'books', id: book.id, data: { cover: cover.id, status: 'published' }, overrideAccess: true, context: { skipRevalidate: true } })
  created++
  console.log(`  created ${title}`)
}

console.log(`\nDone: ${created} created, ${skipped} already existed. If the storefront still shows old data, restart "npm run dev" (the catalog cache lasts up to an hour).`)
process.exit(0)
