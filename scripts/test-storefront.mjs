/**
 * Black-box test for the public storefront (PR5): pages, filters, search,
 * language and currency, covers, cache invalidation, SEO and output escaping.
 * Run through the test runner:
 *
 *   npm test -- storefront
 */
import { api, BASE, check, createBook, login, mkUser, summary } from './lib/helpers.mjs'

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * Fetches a page. By default the visitor has chosen English (locale cookie), so the
 * assertions below can match English text. Pass `locale: null` for a visitor with no
 * saved choice, and `acceptLanguage` to simulate the browser's language header.
 */
async function page(path, { locale = 'en', acceptLanguage, theme } = {}) {
  const headers = {}
  const cookie = []
  if (locale !== null) cookie.push(`locale=${locale}`)
  if (theme) cookie.push(`theme=${theme}`)
  if (cookie.length) headers.Cookie = cookie.join('; ')
  if (acceptLanguage) headers['Accept-Language'] = acceptLanguage
  const res = await fetch(`${BASE}${path}`, { headers, redirect: 'manual' })
  // React inserts <!-- --> between adjacent text nodes. Drop comments so text can be matched.
  const html = (await res.text()).replace(/<!--[\s\S]*?-->/g, '')
  return { status: res.status, html, headers: res.headers }
}

/** Retries until the condition holds (cache invalidation runs after the response is sent). */
async function eventually(fn, { timeout = 8000, step = 250 } = {}) {
  const deadline = Date.now() + timeout
  let last
  while (Date.now() < deadline) {
    last = await fn()
    if (last) return last
    await sleep(step)
  }
  return last
}

console.log(`Testing ${BASE}\n`)

// --- seed -------------------------------------------------------------------
const first = await api('/api/users/first-register', { method: 'POST', body: mkUser('superadmin') })
if (!first.ok) {
  console.log('Setup failed. The users table must be empty:', JSON.stringify(first.json))
  process.exit(2)
}
await api('/api/users', { method: 'POST', token: first.json.token, body: mkUser('owner', { role: 'owner' }) })
const ownerToken = await login('owner')

const fiction = (await api('/api/categories', { method: 'POST', token: ownerToken, body: { name: 'Fiction' } })).json?.doc
const nonfiction = (await api('/api/categories', { method: 'POST', token: ownerToken, body: { name: 'Non-Fiction' } })).json?.doc
await api('/api/categories', { method: 'POST', token: ownerToken, body: { name: 'Empty Shelf' } })

const alpha = await createBook(ownerToken, {
  title: 'Alpha Tales',
  authors: ['Ann Writer'],
  prices: [{ currency: 'IDR', amount: 149000 }, { currency: 'USD', amount: 999 }],
  categories: [fiction?.id],
  pageCount: 320,
  publisher: 'Test House',
  publish: true,
})
const beta = await createBook(ownerToken, {
  title: 'Beta Guide',
  authors: ['Bob Author'],
  prices: [{ currency: 'IDR', amount: 85000 }],
  categories: [nonfiction?.id],
  publish: true,
})
const gamma = await createBook(ownerToken, {
  title: 'Gamma Notes',
  authors: ['Cara Scribe'],
  prices: [{ currency: 'USD', amount: 1500 }],
  categories: [fiction?.id],
  publish: true,
})
const draft = await createBook(ownerToken, { title: 'Secret Draft', authors: ['Hidden Person'], categories: [fiction?.id] })
const evil = await createBook(ownerToken, {
  title: '<script>alert(1)</script> & Co',
  description: '</script><img src=x onerror=alert(1)>',
  authors: ['Eve <b>Bold</b>'],
  publish: true,
})
check('setup: five books created (four published, one draft)', [alpha, beta, gamma, draft, evil].every((b) => b.ok), JSON.stringify([alpha, beta, gamma, draft, evil].map((b) => b.ok)))

// --- home ----------------------------------------------------------------------
console.log('Home')
const home = await page('/')
check('home renders', home.status === 200 && home.html.includes('Cookshelf'), String(home.status))
check('home lists published books', ['Alpha Tales', 'Beta Guide', 'Gamma Notes'].every((t) => home.html.includes(t)))
check('home never shows drafts', !home.html.includes('Secret Draft') && !home.html.includes('Hidden Person'))
check('home lists categories that have books', home.html.includes('Fiction') && home.html.includes('Non-Fiction'))
check('home hides categories without published books', !home.html.includes('Empty Shelf'))

// --- dark mode -----------------------------------------------------------------
console.log('Dark mode')
const htmlTag = (res) => res.html.match(/<html[^>]*>/)?.[0] ?? ''
check('default: no dark class and an init script follows the system setting', !/\bdark\b/.test(htmlTag(home)) && home.html.includes('prefers-color-scheme: dark'))
check('toggle button is rendered and labelled', /aria-label="Switch between light and dark mode"/.test(home.html))
const darkHome = await page('/', { theme: 'dark' })
check('theme=dark cookie renders the dark class on the server', /\bdark\b/.test(htmlTag(darkHome)), htmlTag(darkHome))
check('theme=light cookie renders no dark class', !/\bdark\b/.test(htmlTag(await page('/', { theme: 'light' }))))
check('an unknown theme value is ignored', !/\bdark\b/.test(htmlTag(await page('/', { theme: 'evil' }))))
check('toggle label is translated', (await page('/', { locale: 'id' })).html.includes('Beralih antara mode terang dan gelap'))

// --- catalog -------------------------------------------------------------------
console.log('\nCatalog')
const all = await page('/books')
check('catalog shows all published books and a count', all.status === 200 && all.html.includes('4 books'), String(all.status))
check('catalog never shows drafts', !all.html.includes('Secret Draft'))
const byCat = await page('/books?category=fiction')
check('category filter keeps only that category', byCat.html.includes('Alpha Tales') && byCat.html.includes('Gamma Notes') && !byCat.html.includes('Beta Guide'))
const byTitle = await page('/books?q=beta')
check('search matches titles', byTitle.html.includes('Beta Guide') && !byTitle.html.includes('Alpha Tales'))
const byAuthor = await page('/books?q=writer')
check('search matches authors', byAuthor.html.includes('Alpha Tales') && !byAuthor.html.includes('Beta Guide'))
const upper = await page('/books?q=ALPHA')
check('search is case-insensitive', upper.html.includes('Alpha Tales'))
const none = await page('/books?q=zzzzzz')
check('empty results show a helpful message', none.html.includes('No books found'))
check('search results are not indexed', /<meta name="robots" content="noindex/.test(none.html))
check('plain catalog is indexable', !/<meta name="robots" content="noindex/.test(all.html))
const az = await page('/books?sort=title')
const order = ['Alpha Tales', 'Beta Guide', 'Gamma Notes'].map((t) => az.html.indexOf(t))
check('sort by title is alphabetical', order[0] < order[1] && order[1] < order[2], order.join(','))
const newest = await page('/books?sort=newest')
check('default sort puts the newest first', newest.html.indexOf('Gamma Notes') < newest.html.indexOf('Alpha Tales'))
const junk = await page('/books?page=abc&sort=hack&category=../etc&q=%00')
check('junk parameters fall back to safe defaults', junk.status === 200, String(junk.status))
const longQ = await page(`/books?q=${'a'.repeat(5000)}`)
check('an oversized search is handled', longQ.status === 200, String(longQ.status))
const sqli = await page(`/books?q=${encodeURIComponent("' OR 1=1 --")}`)
check('SQL-like input is just text', sqli.status === 200 && sqli.html.includes('No books found'))

// --- detail --------------------------------------------------------------------
console.log('\nBook detail')
const detail = await page('/books/alpha-tales')
check('detail renders', detail.status === 200 && detail.html.includes('Alpha Tales') && detail.html.includes('Ann Writer'), String(detail.status))
check('detail shows the PDF format', /PDF/.test(detail.html))
check('detail shows metadata', detail.html.includes('320') && detail.html.includes('Test House') && detail.html.includes('English'))
check('detail links its category', detail.html.includes('/books?category=fiction'))
check('detail has a canonical URL and title', detail.html.includes('rel="canonical"') && /<title>Alpha Tales by Ann Writer \| Cookshelf<\/title>/.test(detail.html))
check('detail has structured data with both offers', detail.html.includes('"priceCurrency":"IDR"') && detail.html.includes('"priceCurrency":"USD"'))
check('related books are suggested', detail.html.includes('More in Fiction') && detail.html.includes('Gamma Notes'))
check('unknown slug is a 404', (await page('/books/does-not-exist')).status === 404)
check('a draft is a 404 for guests', (await page('/books/secret-draft')).status === 404)
check('a malformed slug is a 404', (await page('/books/Not%20A%20Slug')).status === 404)

// --- language and currency -----------------------------------------------
console.log('\nLanguage and currency')
const en = await page('/books/alpha-tales', { locale: 'en' })
check('English shows USD prices and English text', en.html.includes('$9.99') && !/Rp\s?149\.000/.test(en.html) && en.html.includes('About this book'))
check('the page language follows the choice', /<html lang="en"/.test(en.html))
const id = await page('/books/alpha-tales', { locale: 'id' })
check('Indonesian shows IDR prices and Indonesian text', /Rp\s?149\.000/.test(id.html) && !id.html.includes('$9.99') && id.html.includes('Tentang buku ini'))
check('the page language is Indonesian', /<html lang="id"/.test(id.html))
check('the book language name is localized', id.html.includes('Inggris'))
const idList = await page('/books', { locale: 'id' })
check('the catalog is translated too', idList.html.includes('4 buku') && idList.html.includes('Terbaru'))
const idNone = await page('/books?q=zzzzzz', { locale: 'id' })
check('the empty state is translated', idNone.html.includes('Buku tidak ditemukan'))
check('the switcher marks the active language', /aria-pressed="true"[^>]*>en</.test(en.html) && /aria-pressed="true"[^>]*>id</.test(id.html))
check('the old currency switcher is gone', !/>IDR<\/button>/.test(en.html))

const fresh = await page('/books/alpha-tales', { locale: null })
check('with no choice and no browser hint the default is Indonesian / IDR', /Rp\s?149\.000/.test(fresh.html) && /<html lang="id"/.test(fresh.html))
const enBrowser = await page('/books/alpha-tales', { locale: null, acceptLanguage: 'en-US,en;q=0.9' })
check('an English browser gets English / USD', enBrowser.html.includes('$9.99') && /<html lang="en"/.test(enBrowser.html))
const idBrowser = await page('/books/alpha-tales', { locale: null, acceptLanguage: 'id-ID,id;q=0.9,en;q=0.8' })
check('an Indonesian browser gets Indonesian / IDR', /Rp\s?149\.000/.test(idBrowser.html))
const weighted = await page('/books/alpha-tales', { locale: null, acceptLanguage: 'en;q=0.4,id;q=0.9' })
check('the browser preference order (q values) is respected', /Rp\s?149\.000/.test(weighted.html))
const legacy = await page('/books/alpha-tales', { locale: null, acceptLanguage: 'in' })
check('the legacy "in" code means Indonesian', /Rp\s?149\.000/.test(legacy.html))
const french = await page('/books/alpha-tales', { locale: null, acceptLanguage: 'fr-FR,fr;q=0.9' })
check('an unsupported browser language falls back to the default', /Rp\s?149\.000/.test(french.html))
const garbage = await page('/books/alpha-tales', { locale: null, acceptLanguage: ';;;,q=,,en;q=abc,' + 'x'.repeat(2000) })
check('a garbage Accept-Language header does not break the page', garbage.status === 200)
const chosen = await page('/books/alpha-tales', { locale: 'id', acceptLanguage: 'en-US,en;q=0.9' })
check('a saved choice beats the browser language', /Rp\s?149\.000/.test(chosen.html))
const tampered = await page('/books/alpha-tales', { locale: 'xx', acceptLanguage: 'en-US' })
check('an unsupported language cookie is ignored', tampered.status === 200 && tampered.html.includes('$9.99'))
const oldCookie = await fetch(`${BASE}/books/alpha-tales`, { headers: { Cookie: 'currency=USD' } })
check('the retired currency cookie has no effect', /Rp\s?149\.000/.test(await oldCookie.text()))

const betaEn = await page('/books/beta-guide', { locale: 'en' })
check('an IDR-only book in English says so and shows the IDR price', betaEn.html.includes('only sold in IDR') && /Rp\s?85\.000/.test(betaEn.html))
const betaIdCard = await page('/books', { locale: 'en' })
check('a card for an IDR-only book carries the short note', betaIdCard.html.includes('IDR only'))
const gammaId = await page('/books/gamma-notes', { locale: 'id' })
check('a USD-only book in Indonesian says so (translated)', gammaId.html.includes('hanya dijual dalam USD') && gammaId.html.includes('$15.00'))
const gridEn = await page('/books', { locale: 'en' })
check('the catalog grid honours the language currency', gridEn.html.includes('$9.99'))

// --- covers ----------------------------------------------------------------------
console.log('\nCovers')
const match = detail.html.match(/\/_next\/image\?url=%2Fapi%2Fcovers%2Ffile%2F[^"&]+(?:&amp;w=\d+&amp;q=\d+)?/)
check('covers are rendered through next/image', Boolean(match), 'no optimized cover URL in HTML')
if (match) {
  const img = await fetch(`${BASE}${match[0].replaceAll('&amp;', '&')}`)
  check('the optimized cover is served as an image', img.ok && (img.headers.get('content-type') ?? '').startsWith('image/'), `HTTP ${img.status}`)
}
const probe = await fetch(`${BASE}/_next/image?url=${encodeURIComponent('/api/users/me')}&w=256&q=75`)
check('next/image refuses arbitrary local paths', probe.status === 400, String(probe.status))
const probeBook = await fetch(`${BASE}/_next/image?url=${encodeURIComponent('/api/book-files')}&w=256&q=75`)
check('next/image refuses private file routes', probeBook.status === 400, String(probeBook.status))

// --- escaping --------------------------------------------------------------------
console.log('\nOutput escaping')
const evilList = await page('/books')
check('book text is escaped in the grid', !evilList.html.includes('<script>alert(1)</script>') && evilList.html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'))
const evilSlug = evil.doc?.slug
const evilDetail = await page(`/books/${evilSlug}`)
check('the evil book has a safe slug', /^[a-z0-9-]+$/.test(evilSlug ?? ''), evilSlug)
check('book text is escaped on the detail page', evilDetail.status === 200 && !evilDetail.html.includes('<img src=x onerror=alert(1)>') && !evilDetail.html.includes('<b>Bold</b>'))
check('structured data cannot break out of its script tag', !/<\/script><img/.test(evilDetail.html))

// --- SEO -------------------------------------------------------------------------
console.log('\nSEO')
const sitemap = await page('/sitemap.xml')
check('the sitemap lists published books', sitemap.status === 200 && sitemap.html.includes('/books/alpha-tales') && sitemap.html.includes('/books/beta-guide'))
check('the sitemap omits drafts', !sitemap.html.includes('secret-draft'))
const robots = await page('/robots.txt')
check('robots.txt blocks the admin and API', robots.html.includes('Disallow: /admin') && robots.html.includes('Disallow: /api/'))
check('robots.txt points at the sitemap', robots.html.includes('/sitemap.xml'))

// --- cache invalidation ----------------------------------------------------------
console.log('\nCache invalidation')
await page('/books/alpha-tales') // warm the cache
const unpublish = await api(`/api/books/${alpha.doc.id}`, { method: 'PATCH', token: ownerToken, body: { status: 'draft' } })
check('setup: owner unpublished a book', unpublish.ok, JSON.stringify(unpublish.json))
const gone = await eventually(async () => (await page('/books/alpha-tales')).status === 404)
check('an unpublished book disappears from its page', gone === true)
const goneList = await eventually(async () => !(await page('/books')).html.includes('Alpha Tales'))
check('an unpublished book disappears from the catalog', goneList === true)
const goneSitemap = await eventually(async () => !(await page('/sitemap.xml')).html.includes('alpha-tales'))
check('an unpublished book disappears from the sitemap', goneSitemap === true)

const republish = await api(`/api/books/${alpha.doc.id}`, { method: 'PATCH', token: ownerToken, body: { status: 'published', title: 'Alpha Tales Revised' } })
check('setup: owner republished with a new title', republish.ok, JSON.stringify(republish.json))
const back = await eventually(async () => (await page('/books/alpha-tales')).html.includes('Alpha Tales Revised'))
check('a republished book returns with its new title', back === true)

const catRename = await api(`/api/categories/${fiction.id}`, { method: 'PATCH', token: ownerToken, body: { name: 'Fiction and Fantasy' } })
const renamed = await eventually(async () => (await page('/books')).html.includes('Fiction and Fantasy'))
check('a renamed category shows up in the catalog filter', catRename.ok && renamed === true)

const priceChange = await api(`/api/books/${beta.doc.id}`, { method: 'PATCH', token: ownerToken, body: { prices: [{ currency: 'IDR', amount: 99000 }] } })
const repriced = await eventually(async () => /Rp\s?99\.000/.test((await page('/books/beta-guide', { locale: 'id' })).html))
check('a price change shows up immediately', priceChange.ok && repriced === true)

console.log('\nLoad more')
const bulkCat = (await api('/api/categories', { method: 'POST', token: ownerToken, body: { name: 'Bulk' } })).json?.doc
const bulk = []
for (let i = 1; i <= 22; i++) {
  bulk.push(await createBook(ownerToken, { title: `Bulk Book ${String(i).padStart(2, '0')}`, authors: ['Bulk Author'], categories: [bulkCat?.id], publish: true }))
}
check('setup: 22 published books in one category', bulk.every((b) => b.ok), JSON.stringify(bulk.filter((b) => !b.ok).map((b) => b.json)))
const titlesOn = (html) => new Set(html.match(/Bulk Book \d\d/g) ?? []).size
const firstBatch = await eventually(async () => (await page('/books?category=bulk')).html.includes('22 books'))
const bulkPage = await page('/books?category=bulk')
check('a long list starts with 20 books', firstBatch === true && titlesOn(bulkPage.html) === 20, String(titlesOn(bulkPage.html)))
check('the list says how many are shown', bulkPage.html.includes('Showing 20 of 22'))
check('a load more link asks for 20 more', /href="\/books\?category=bulk&(amp;)?show=40"[^>]*>Load more books/.test(bulkPage.html))
const bulkAll = await page('/books?category=bulk&show=40')
check('loading more shows the rest and hides the link', titlesOn(bulkAll.html) === 22 && !bulkAll.html.includes('Load more books') && bulkAll.html.includes('Showing 22 of 22'))
check('a list with extra books loaded is not indexed', /<meta name="robots" content="noindex/.test(bulkAll.html))
const bulkOdd = await page('/books?category=bulk&show=21')
check('show is rounded up to a full batch', titlesOn(bulkOdd.html) === 22)
check('junk or huge show values fall back safely', [(await page('/books?show=abc')).status, (await page('/books?show=-5')).status, (await page('/books?show=99999999')).status].every((s) => s === 200))
check('a short list has no load more link', !(await page('/books?q=beta')).html.includes('Load more books'))
const bulkId = await page('/books?category=bulk', { locale: 'id' })
check('load more is translated', bulkId.html.includes('Muat lebih banyak') && bulkId.html.includes('Menampilkan 20 dari 22'))

summary()
