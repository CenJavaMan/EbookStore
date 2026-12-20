/**
 * Fills a RUNNING site (for example your Vercel demo) with the demo cookbooks, through its
 * public REST API. You only need an owner or superadmin login: no database or storage
 * credentials are used on your machine.
 *
 *   npm run seed:demo:remote -- https://cookshelf.vercel.app
 *   npm run seed:demo:remote -- https://cookshelf.vercel.app --reset   remove earlier demo books first
 *
 * Email comes from SEED_EMAIL (or a prompt). The password is asked for with hidden input,
 * or read from SEED_PASSWORD. It is never accepted as a command line argument, because
 * arguments end up in shell history.
 *
 * Idempotent: books that already exist (same slug) are skipped. Covers and PDFs are small,
 * so they fit within Vercel's 4.5 MB request limit.
 */
import readline from 'node:readline'
import { Writable } from 'node:stream'

import { BASE, api, upload } from './lib/helpers.mjs'
import { BOOKS, CATEGORIES, DEMO_PUBLISHER, RETIRED_CATEGORIES, makeCover, makeEpub, makePdf, slugify } from './lib/demo-data.mjs'

const target = process.argv[2]
if (!target || !/^https?:\/\//.test(target)) {
  console.error('Usage: npm run seed:demo:remote -- https://your-site.example [--reset | --refresh-files]')
  process.exit(2)
}
const url = new URL(target)
const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
if (url.protocol !== 'https:' && !local) {
  console.error('Refusing to send a password over plain http. Use an https:// address.')
  process.exit(2)
}
const reset = process.argv.includes('--reset')
const refreshFiles = process.argv.includes('--refresh-files')

function ask(question, { hidden = false } = {}) {
  return new Promise((resolve) => {
    let muted = false
    const output = new Writable({
      write(chunk, _encoding, callback) {
        if (!muted) process.stdout.write(chunk)
        callback()
      },
    })
    const rl = readline.createInterface({ input: process.stdin, output, terminal: true })
    rl.question(question, (answer) => {
      rl.close()
      if (hidden) process.stdout.write('\n')
      resolve(answer.trim())
    })
    muted = hidden
  })
}

const email = process.env.SEED_EMAIL || (await ask('Owner or superadmin email: '))
const password = process.env.SEED_PASSWORD || (await ask('Password (hidden): ', { hidden: true }))
if (!email || !password) {
  console.error('Email and password are required.')
  process.exit(2)
}

const loginResult = await api('/api/users/login', { method: 'POST', body: { email, password } })
const token = loginResult.json?.token
const role = loginResult.json?.user?.role
if (!token) {
  console.error(`Login failed (${loginResult.status}). Check the email and password.`)
  process.exit(1)
}
if (role !== 'owner' && role !== 'superadmin') {
  console.error(`This account is a "${role}". Use an owner or superadmin account.`)
  process.exit(1)
}
console.log(`Logged in as ${role} on ${BASE}\n`)

const fail = (what, result) => {
  console.error(`\n${what} failed (${result.status}): ${JSON.stringify(result.json?.errors ?? result.json ?? '').slice(0, 300)}`)
  process.exit(1)
}

if (reset) {
  const books = await api(`/api/books?where[publisher][equals]=${encodeURIComponent(DEMO_PUBLISHER)}&limit=500&depth=0`, { token })
  const coverIds = (books.json?.docs ?? []).map((b) => b.cover).filter(Boolean)
  for (const book of books.json?.docs ?? []) {
    const res = await api(`/api/books/${book.id}`, { method: 'DELETE', token })
    if (!res.ok) fail(`Deleting "${book.title}"`, res)
  }
  for (const id of coverIds) await api(`/api/covers/${id}`, { method: 'DELETE', token })
  for (const name of [...CATEGORIES, ...RETIRED_CATEGORIES]) {
    const found = await api(`/api/categories?where[name][equals]=${encodeURIComponent(name)}&limit=1&depth=0`, { token })
    const category = found.json?.docs?.[0]
    if (!category) continue
    const inUse = await api(`/api/books?where[categories][contains]=${category.id}&limit=1&depth=0`, { token })
    if (inUse.json?.totalDocs === 0) await api(`/api/categories/${category.id}`, { method: 'DELETE', token })
  }
  console.log(`Removed ${books.json?.docs?.length ?? 0} demo books.\n`)
}

const categoryIds = {}
for (const name of CATEGORIES) {
  const found = await api(`/api/categories?where[name][equals]=${encodeURIComponent(name)}&limit=1&depth=0`, { token })
  const existing = found.json?.docs?.[0]
  if (existing) {
    categoryIds[name] = existing.id
    continue
  }
  const created = await api('/api/categories', { method: 'POST', token, body: { name } })
  if (!created.ok) fail(`Creating category "${name}"`, created)
  categoryIds[name] = created.json.doc.id
}

/**
 * Gives a demo book both formats with the current demo content. A format that already exists is replaced IN PLACE
 * (a published book may never be left without a file, so deleting first is not allowed); a missing one is added.
 */
async function putFiles(bookId, slug, source) {
  const old = await api(`/api/book-files?where[book][equals]=${bookId}&limit=10&depth=0`, { token })
  for (const [buffer, type, ext] of [
    [makePdf(source), 'application/pdf', 'pdf'],
    [makeEpub(source), 'application/epub+zip', 'epub'],
  ]) {
    const existing = (old.json?.docs ?? []).find((doc) => doc.format === ext)
    const form = new FormData()
    form.append('_payload', JSON.stringify(existing ? {} : { book: bookId }))
    form.append('file', new Blob([buffer], { type }), `${slug}.${ext}`)
    const res = await api(existing ? `/api/book-files/${existing.id}` : '/api/book-files', { method: existing ? 'PATCH' : 'POST', form, token })
    if (!res.ok) fail(`${existing ? 'Replacing' : 'Uploading'} the ${ext.toUpperCase()} for "${slug}"`, res)
  }
}

let createdCount = 0
let skipped = 0
let refreshed = 0
for (const [title, authors, category, idr, usd, description, colors] of BOOKS) {
  const slug = slugify(title)
  const exists = await api(`/api/books?where[slug][equals]=${slug}&limit=1&depth=0`, { token })
  if (exists.json?.totalDocs > 0) {
    if (refreshFiles && exists.json.docs[0].publisher === DEMO_PUBLISHER) {
      await putFiles(exists.json.docs[0].id, slug, { title, authors, description })
      refreshed++
      console.log(`  refreshed files of ${title}`)
    }
    skipped++
    continue
  }
  const prices = [...(idr ? [{ currency: 'IDR', amount: idr }] : []), ...(usd ? [{ currency: 'USD', amount: usd }] : [])]
  const book = await api('/api/books', {
    method: 'POST',
    token,
    body: { title, authors, description, prices, categories: [categoryIds[category]], language: 'en', pageCount: 180 + (title.length % 7) * 40, publisher: DEMO_PUBLISHER, status: 'draft' },
  })
  if (!book.ok) fail(`Creating "${title}"`, book)

  const png = await makeCover(title, authors, colors)
  if (png.length > 3.5 * 1024 * 1024) console.warn(`  warning: the cover for "${title}" is ${Math.round(png.length / 1024)} KB, close to Vercel's 4.5 MB limit`)
  const cover = await upload('covers', { alt: `Cover of ${title}` }, { name: `${slug}.png`, type: 'image/png', buffer: png }, token)
  if (!cover.ok) fail(`Uploading the cover for "${title}"`, cover)
  await putFiles(book.json.doc.id, slug, { title, authors, description })

  const published = await api(`/api/books/${book.json.doc.id}`, { method: 'PATCH', token, body: { cover: cover.json.doc.id, status: 'published' } })
  if (!published.ok) fail(`Publishing "${title}"`, published)
  createdCount++
  console.log(`  created ${title}`)
}
console.log(`\nDone: ${createdCount} created, ${skipped} already existed${refreshFiles ? `, ${refreshed} had their files refreshed` : ''}. Open ${BASE}/books`)
