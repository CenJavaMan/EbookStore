/**
 * Real (tiny) PDF and EPUB files for the demo books, generated without dependencies, so the library, the
 * download buttons and the in-browser readers have something to show. The text is invented filler that says
 * so on the title page. Shared by the local seed and the remote seed.
 */

const SENTENCES = [
  'Read the whole recipe once before you touch a knife, then set out every ingredient in the order you will use it.',
  'Salt in small amounts and taste after each addition, because you can always add more but never take it back.',
  'A heavy pan holds its heat, so food browns instead of steaming and sauces reduce without scorching.',
  'Give ingredients room: crowding the pan lowers the temperature and turns a sear into a simmer.',
  'Rest cooked food for a few minutes so the juices settle, and slice only when it is calm to the touch.',
  'Acid brightens a dish at the end of cooking; a squeeze of lemon or a splash of vinegar often fixes a flat flavor.',
  'Fresh herbs go in last and dried herbs go in early, so each can do the job it is good at.',
  'Keep a clean towel at your station and wipe as you go; a tidy board is a safe board.',
  'Write down what you changed. The best version of a recipe is usually the third time you made it.',
  'Good cooking is mostly attention: watch the color, listen to the sizzle and smell the moment it turns.',
  'Cold ingredients straight from the fridge cook unevenly, so let them come closer to room temperature first.',
  'Taste the water you boil pasta, rice or vegetables in; it should remind you of a mild broth.',
]

const HEADINGS = ['Before you start', 'The pantry', 'Tools worth owning', 'Core technique', 'A first recipe', 'Common mistakes', 'Going further']
const CHAPTER_COUNT = 5

/** Replaces characters the PDF base fonts cannot show. */
const ascii = (text) =>
  text
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, '-')
    .replace(/[^\x20-\x7e]/g, '')

function wrap(text, max) {
  const lines = []
  let line = ''
  for (const word of text.split(/\s+/)) {
    if (line && (line + ' ' + word).length > max) {
      lines.push(line)
      line = word
    } else line = line ? line + ' ' + word : word
  }
  if (line) lines.push(line)
  return lines
}

function seedOf(text) {
  let h = 7
  for (const c of text) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return h
}

/** The book as plain data: chapters of paragraphs. Deterministic for a given title. */
export function bookText({ title, authors, description }) {
  const seed = seedOf(title)
  const chapters = Array.from({ length: CHAPTER_COUNT }, (_, n) => ({
    heading: `Chapter ${n + 1}: ${HEADINGS[(seed + n) % HEADINGS.length]}`,
    paragraphs: Array.from({ length: 3 }, (_, p) =>
      [0, 1, 2].map((k) => SENTENCES[(seed + n * 7 + p * 3 + k * 5) % SENTENCES.length]).join(' '),
    ),
  }))
  return { title, authors: authors.join(', '), description, chapters, notice: 'Demo edition: the text inside is invented sample content for the Cookshelf demo store.' }
}

// --- PDF ----------------------------------------------------------------------------------------

const PAGE_W = 420
const PAGE_H = 595
const MARGIN = 48

const pdfEscape = (text) => ascii(text).replace(/[\\()]/g, (c) => '\\' + c)

/** A multi-page PDF with real text (Helvetica, not embedded). */
export function makePdf(book) {
  const data = bookText(book)
  const pages = [] // each page: array of [font, size, x, y, text]

  // Title page
  const titleLines = wrap(data.title, 22)
  const first = titleLines.map((line, i) => ['F2', 26, MARGIN, 470 - i * 32, line])
  first.push(['F1', 14, MARGIN, 470 - titleLines.length * 32 - 8, data.authors])
  wrap(data.notice, 60).forEach((line, i) => first.push(['F1', 9, MARGIN, 90 - i * 12, line]))
  pages.push(first)

  // Contents
  pages.push([['F2', 18, MARGIN, 500, 'Contents'], ...data.chapters.map((c, i) => ['F1', 12, MARGIN, 460 - i * 24, c.heading])])

  // One page per chapter (the text is short)
  for (const chapter of data.chapters) {
    const items = [['F2', 16, MARGIN, 510, chapter.heading]]
    let y = 475
    for (const paragraph of chapter.paragraphs) {
      for (const line of wrap(paragraph, 58)) {
        items.push(['F1', 11, MARGIN, y, line])
        y -= 15
      }
      y -= 9
    }
    pages.push(items)
  }

  const objects = [] // index = object number - 1, value = string
  const add = (body) => objects.push(body) && objects.length
  add('<</Type/Catalog/Pages 2 0 R>>') // 1
  add('') // 2 pages, filled later
  add('<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>') // 3 = F1
  add('<</Type/Font/Subtype/Type1/BaseFont/Helvetica-Bold/Encoding/WinAnsiEncoding>>') // 4 = F2
  const pageIds = []
  for (const items of pages) {
    const stream = items.map(([font, size, x, y, text]) => `BT /${font} ${size} Tf ${x} ${y} Td (${pdfEscape(text)}) Tj ET`).join('\n')
    const contentId = add(`<</Length ${Buffer.byteLength(stream)}>>\nstream\n${stream}\nendstream`)
    pageIds.push(add(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${PAGE_W} ${PAGE_H}]/Resources<</Font<</F1 3 0 R/F2 4 0 R>>>>/Contents ${contentId} 0 R>>`))
  }
  objects[1] = `<</Type/Pages/Kids[${pageIds.map((id) => `${id} 0 R`).join(' ')}]/Count ${pageIds.length}>>`
  const infoId = add(`<</Title (${pdfEscape(data.title)})/Author (${pdfEscape(data.authors)})/Producer (Cookshelf demo)>>`)

  let out = '%PDF-1.4\n'
  const offsets = []
  objects.forEach((body, i) => {
    offsets.push(Buffer.byteLength(out))
    out += `${i + 1} 0 obj\n${body}\nendobj\n`
  })
  const xref = Buffer.byteLength(out)
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  for (const offset of offsets) out += `${String(offset).padStart(10, '0')} 00000 n \n`
  out += `trailer\n<</Size ${objects.length + 1}/Root 1 0 R/Info ${infoId} 0 R>>\nstartxref\n${xref}\n%%EOF\n`
  return Buffer.from(out, 'latin1')
}

// --- EPUB ---------------------------------------------------------------------------------------

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c >>> 0
  }
  return table
})()

function crc32(buffer) {
  let c = 0xffffffff
  for (const byte of buffer) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

/** A ZIP archive with every entry stored (no compression). Entries: [name, string|Buffer]. */
function zipStored(entries) {
  const locals = []
  const centrals = []
  let offset = 0
  for (const [name, content] of entries) {
    const nameBuf = Buffer.from(name, 'utf8')
    const data = Buffer.isBuffer(content) ? content : Buffer.from(content, 'utf8')
    const crc = crc32(data)
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4) // version needed
    local.writeUInt16LE(0x0800, 6) // UTF-8 names
    local.writeUInt16LE(0, 8) // stored
    local.writeUInt16LE(0, 10) // time
    local.writeUInt16LE(0x21, 12) // date: 1980-01-01
    local.writeUInt32LE(crc, 14)
    local.writeUInt32LE(data.length, 18)
    local.writeUInt32LE(data.length, 22)
    local.writeUInt16LE(nameBuf.length, 26)
    local.writeUInt16LE(0, 28)
    locals.push(local, nameBuf, data)

    const central = Buffer.alloc(46)
    central.writeUInt32LE(0x02014b50, 0)
    central.writeUInt16LE(20, 4)
    central.writeUInt16LE(20, 6)
    central.writeUInt16LE(0x0800, 8)
    central.writeUInt16LE(0, 10)
    central.writeUInt16LE(0, 12)
    central.writeUInt16LE(0x21, 14)
    central.writeUInt32LE(crc, 16)
    central.writeUInt32LE(data.length, 20)
    central.writeUInt32LE(data.length, 24)
    central.writeUInt16LE(nameBuf.length, 28)
    central.writeUInt32LE(offset, 42)
    centrals.push(central, nameBuf)
    offset += local.length + nameBuf.length + data.length
  }
  const centralBuf = Buffer.concat(centrals)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(entries.length, 8)
  end.writeUInt16LE(entries.length, 10)
  end.writeUInt32LE(centralBuf.length, 12)
  end.writeUInt32LE(offset, 16)
  return Buffer.concat([...locals, centralBuf, end])
}

const xml = (text) => text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c])
const page = (title, body) =>
  `<?xml version="1.0" encoding="utf-8"?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="en"><head><meta charset="utf-8"/><title>${xml(title)}</title><link rel="stylesheet" type="text/css" href="style.css"/></head><body>${body}</body></html>\n`

/** A valid EPUB 3 file: title page, contents and one XHTML file per chapter. */
export function makeEpub(book) {
  const data = bookText(book)
  const id = `urn:cookshelf-demo:${seedOf(data.title).toString(16)}`
  const files = [
    ['title.xhtml', page(data.title, `<h1>${xml(data.title)}</h1><p class="author">${xml(data.authors)}</p><p class="blurb">${xml(data.description ?? '')}</p><p class="notice">${xml(data.notice)}</p>`)],
    ...data.chapters.map((chapter, i) => [
      `chapter-${i + 1}.xhtml`,
      page(chapter.heading, `<h2>${xml(chapter.heading)}</h2>${chapter.paragraphs.map((p) => `<p>${xml(p)}</p>`).join('')}`),
    ]),
  ]
  const nav = page(
    'Contents',
    `<nav epub:type="toc" id="toc"><h2>Contents</h2><ol><li><a href="title.xhtml">Title page</a></li>${data.chapters
      .map((c, i) => `<li><a href="chapter-${i + 1}.xhtml">${xml(c.heading)}</a></li>`)
      .join('')}</ol></nav>`,
  )
  const opf = `<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bookid" xml:lang="en">
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="bookid">${id}</dc:identifier><dc:title>${xml(data.title)}</dc:title><dc:creator>${xml(data.authors)}</dc:creator><dc:language>en</dc:language><meta property="dcterms:modified">2026-01-01T00:00:00Z</meta></metadata>
<manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="css" href="style.css" media-type="text/css"/>${files
    .map(([name], i) => `<item id="f${i}" href="${name}" media-type="application/xhtml+xml"/>`)
    .join('')}</manifest>
<spine>${files.map((_, i) => `<itemref idref="f${i}"/>`).join('')}</spine>
</package>
`
  const css = 'body{font-family:Georgia,serif;line-height:1.6;margin:1em}h1{font-size:2em;margin-top:2em}h2{font-size:1.4em}.author{font-style:italic}.notice{font-size:.8em;margin-top:3em;opacity:.7}'
  return zipStored([
    ['mimetype', 'application/epub+zip'], // must be first and stored
    ['META-INF/container.xml', '<?xml version="1.0"?>\n<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>\n'],
    ['OEBPS/content.opf', opf],
    ['OEBPS/nav.xhtml', nav],
    ['OEBPS/style.css', css],
    ...files.map(([name, content]) => [`OEBPS/${name}`, content]),
  ])
}
