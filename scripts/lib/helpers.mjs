/** Shared helpers for the black-box test suites. */
import { crc32 } from 'node:zlib'

import sharp from 'sharp'

export const BASE = process.argv[2] || 'http://localhost:3100'
export const PASSWORD = 'Test-password-123!'
const run = Date.now()


let failed = 0
let passed = 0
export const check = (name, condition, detail = '') => {
  if (condition) {
    passed++
    console.log(`  ok   ${name}`)
  } else {
    failed++
    console.log(`  FAIL ${name} ${detail}`)
  }
}

export async function api(path, { method = 'GET', body, token, form, redirect = 'follow' } = {}) {
  const headers = {}
  if (token) headers.Authorization = `JWT ${token}`
  if (!form) headers['Content-Type'] = 'application/json'
  const res = await fetch(path.startsWith("http") ? path : `${BASE}${path}`, {
    method,
    headers,
    body: form ?? (body ? JSON.stringify(body) : undefined),
    redirect,
  })
  const raw = Buffer.from(await res.arrayBuffer())
  let json = null
  try {
    json = JSON.parse(raw.toString('utf8'))
  } catch {}
  return { status: res.status, ok: res.ok, json, raw, headers: res.headers }
}

export const upload = (collection, data, file, token) => {
  const form = new FormData()
  form.append('_payload', JSON.stringify(data))
  form.append('file', new Blob([file.buffer], { type: file.type }), file.name)
  return api(`/api/${collection}`, { method: 'POST', form, token })
}

// --- sample files --------------------------------------------------------
export const pdfFile = (name = 'sample.pdf') => ({
  name,
  type: 'application/pdf',
  buffer: Buffer.from(
    '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\nxref\n0 1\n0000000000 65535 f \ntrailer<</Root 1 0 R/Size 4>>\nstartxref\n0\n%%EOF\n',
  ),
})

/** Minimal valid EPUB container: a zip whose first entry is an uncompressed "mimetype". */
export function epubFile(name = 'sample.epub') {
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

export const png = async (name = 'cover.png') => ({
  name,
  type: 'image/png',
  buffer: await sharp({ create: { width: 1200, height: 1800, channels: 3, background: '#336699' } }).png().toBuffer(),
})

export const email = (label) => `${label}-${run}@example.test`
export const mkUser = (label, extra = {}) => ({ email: email(label), password: PASSWORD, name: `Test ${label}`, ...extra })
export const login = async (label) => {
  const r = await api('/api/users/login', { method: 'POST', body: { email: email(label), password: PASSWORD } })
  return r.json?.token
}


export const summary = () => {
  console.log(`\n${passed} passed, ${failed} failed`)
  process.exit(failed ? 1 : 0)
}

/**
 * Creates a book through the API. With `publish: true` it also uploads a cover and a PDF,
 * which is what the business rules require before a book can go live.
 */
export async function createBook(ownerToken, { publish = false, categories = [], ...data }) {
  const book = await api('/api/books', {
    method: 'POST',
    token: ownerToken,
    body: {
      description: 'A book used by the automated tests.',
      authors: ['Test Author'],
      prices: [{ currency: 'IDR', amount: 100000 }],
      categories,
      ...data,
    },
  })
  const doc = book.json?.doc
  if (!book.ok || !publish) return { ok: book.ok, doc, json: book.json }

  const cover = await upload('covers', { alt: `Cover of ${data.title}` }, await png(), ownerToken)
  const file = await upload('book-files', { book: doc.id }, pdfFile(`${doc.slug}.pdf`), ownerToken)
  const live = await api(`/api/books/${doc.id}`, {
    method: 'PATCH',
    token: ownerToken,
    body: { cover: cover.json?.doc?.id, status: 'published' },
  })
  return { ok: live.ok && file.ok && cover.ok, doc: live.json?.doc ?? doc, json: live.json, cover: cover.json?.doc }
}
