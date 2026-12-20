import 'server-only'

import config from '@payload-config'
import { unstable_cache } from 'next/cache'
import { getPayload, type Where } from 'payload'

import type { Book, Category, Cover } from '@/payload-types'
import { isCurrency, type Currency } from '@/lib/currency'

import { CATALOG_TAG } from './revalidate'

/**
 * Read-only access to the public catalog.
 *
 * Every query runs as an anonymous visitor (`overrideAccess: false`, no user),
 * so collection access rules decide what is visible (published books only) and
 * we also filter on status explicitly as defence in depth. Results contain only
 * plain, serializable fields and are cached until a catalog collection changes
 * (see ./revalidate.ts) or one hour passes.
 */

/** Books shown first, and added by each "load more" click. */
export const PAGE_SIZE = 20
/** Upper bound on how many books one request may ask for. */
export const MAX_SHOWN = 200
export const SORTS = ['newest', 'title'] as const
export type CatalogSort = (typeof SORTS)[number]

export type CatalogCover = {
  alt: string
  /** Same-origin path for next/image, e.g. /api/covers/file/x-400x600.webp */
  card: { src: string; width: number; height: number } | null
  detail: { src: string; width: number; height: number } | null
}

export type CatalogBook = {
  id: number
  slug: string
  title: string
  authors: string[]
  description: string
  prices: { currency: Currency; amount: number }[]
  cover: CatalogCover | null
  categories: { id: number; name: string; slug: string }[]
  language: string
  pageCount: number | null
  publisher: string | null
  isbn: string | null
  publishedAt: string | null
}

export type CatalogCategory = { id: number; name: string; slug: string; count: number }

export type CatalogQuery = {
  q?: string
  category?: string
  sort: CatalogSort
  page: number
  limit: number
}

export type CatalogPage = { books: CatalogBook[]; totalDocs: number; totalPages: number; page: number }

const COVER_PATH = /^\/api\/covers\/file\/[^/?#]+$/

/** Payload returns absolute URLs. next/image only needs (and only allows) the local path. */
const toCoverPath = (url?: string | null): string | null => {
  if (!url) return null
  try {
    const { pathname } = new URL(url, 'http://localhost')
    return COVER_PATH.test(pathname) ? pathname : null
  } catch {
    return null
  }
}

const toImage = (size?: { url?: string | null; width?: number | null; height?: number | null } | null) => {
  const src = toCoverPath(size?.url)
  return src && size?.width && size?.height ? { src, width: size.width, height: size.height } : null
}

export const toCatalogBook = (doc: Book): CatalogBook => {
  const cover = typeof doc.cover === 'object' && doc.cover ? (doc.cover as Cover) : null
  return {
    id: doc.id,
    slug: doc.slug,
    title: doc.title,
    authors: doc.authors ?? [],
    description: doc.description,
    prices: (doc.prices ?? []).filter((p) => isCurrency(p.currency)).map((p) => ({ currency: p.currency as Currency, amount: p.amount })),
    cover: cover
      ? { alt: cover.alt, card: toImage(cover.sizes?.card), detail: toImage(cover.sizes?.detail) }
      : null,
    categories: (doc.categories ?? [])
      .filter((c): c is Category => typeof c === 'object' && c !== null)
      .map((c) => ({ id: c.id, name: c.name, slug: c.slug })),
    language: doc.language,
    pageCount: doc.pageCount ?? null,
    publisher: doc.publisher ?? null,
    isbn: doc.isbn ?? null,
    publishedAt: doc.publishedAt ?? null,
  }
}

const published: Where = { status: { equals: 'published' } }

const cacheOptions = { tags: [CATALOG_TAG], revalidate: 3600 }

export const listBooks = unstable_cache(
  async (query: CatalogQuery): Promise<CatalogPage> => {
    const payload = await getPayload({ config })
    const and: Where[] = [published]
    if (query.q) and.push({ or: [{ title: { like: query.q } }, { authors: { like: query.q } }] })
    if (query.category) and.push({ 'categories.slug': { equals: query.category } })

    const result = await payload.find({
      collection: 'books',
      where: { and },
      sort: query.sort === 'title' ? 'title' : '-publishedAt',
      page: query.page,
      limit: query.limit,
      depth: 1,
      overrideAccess: false,
    })
    return {
      books: result.docs.map(toCatalogBook),
      totalDocs: result.totalDocs,
      totalPages: result.totalPages,
      page: result.page ?? query.page,
    }
  },
  ['catalog:list'],
  cacheOptions,
)

export const getBookBySlug = unstable_cache(
  async (slug: string): Promise<(CatalogBook & { formats: ('pdf' | 'epub')[] }) | null> => {
    const payload = await getPayload({ config })
    const result = await payload.find({
      collection: 'books',
      where: { and: [published, { slug: { equals: slug } }] },
      limit: 1,
      depth: 1,
      overrideAccess: false,
    })
    const doc = result.docs[0]
    if (!doc) return null

    // Which formats exist is public information; the files themselves stay private.
    // This is the only query here that bypasses access control: it selects the
    // `format` column of a book that is already known to be published.
    const files = await payload.find({
      collection: 'book-files',
      where: { book: { equals: doc.id } },
      select: { format: true },
      depth: 0,
      limit: 4,
      pagination: false,
      overrideAccess: true,
    })
    const formats = [...new Set(files.docs.map((f) => f.format).filter((f): f is 'pdf' | 'epub' => f === 'pdf' || f === 'epub'))].sort()
    return { ...toCatalogBook(doc), formats }
  },
  ['catalog:book'],
  cacheOptions,
)

export const getRelatedBooks = unstable_cache(
  async (bookId: number, categoryId: number | null): Promise<CatalogBook[]> => {
    if (categoryId === null) return []
    const payload = await getPayload({ config })
    const result = await payload.find({
      collection: 'books',
      where: { and: [published, { categories: { in: [categoryId] } }, { id: { not_equals: bookId } }] },
      sort: '-publishedAt',
      limit: 6,
      depth: 1,
      overrideAccess: false,
    })
    return result.docs.map(toCatalogBook)
  },
  ['catalog:related'],
  cacheOptions,
)

/** Categories that have at least one published book, with their counts. */
export const listCategories = unstable_cache(
  async (): Promise<CatalogCategory[]> => {
    const payload = await getPayload({ config })
    const categories = await payload.find({
      collection: 'categories',
      sort: 'name',
      limit: 200,
      pagination: false,
      depth: 0,
      overrideAccess: false,
    })
    const counted = await Promise.all(
      categories.docs.map(async (category) => {
        const { totalDocs } = await payload.count({
          collection: 'books',
          where: { and: [published, { categories: { in: [category.id] } }] },
          overrideAccess: false,
        })
        return { id: category.id, name: category.name, slug: category.slug, count: totalDocs }
      }),
    )
    return counted.filter((c) => c.count > 0)
  },
  ['catalog:categories'],
  cacheOptions,
)

export const listPublishedSlugs = unstable_cache(
  async (): Promise<{ slug: string; updatedAt: string }[]> => {
    const payload = await getPayload({ config })
    const result = await payload.find({
      collection: 'books',
      where: published,
      select: { slug: true, updatedAt: true },
      limit: 5000,
      pagination: false,
      depth: 0,
      overrideAccess: false,
    })
    return result.docs.map((d) => ({ slug: d.slug, updatedAt: d.updatedAt }))
  },
  ['catalog:slugs'],
  cacheOptions,
)

/** Picks the price in the visitor's currency, or the first available one flagged as a fallback. */
export function priceIn(
  prices: CatalogBook['prices'],
  currency: Currency,
): { amount: number; currency: Currency; exact: boolean } | null {
  const exact = prices.find((p) => p.currency === currency)
  if (exact) return { ...exact, exact: true }
  const other = prices[0]
  return other ? { ...other, exact: false } : null
}

/**
 * Published books by id, in the order of `ids`. Not cached: the ids come from a visitor's own
 * cart. Unknown, unpublished and duplicate ids are silently dropped.
 */
export async function listBooksByIds(ids: number[]): Promise<CatalogBook[]> {
  const unique = [...new Set(ids)]
  if (unique.length === 0) return []
  const payload = await getPayload({ config })
  const result = await payload.find({
    collection: 'books',
    where: { and: [published, { id: { in: unique } }] },
    limit: unique.length,
    pagination: false,
    depth: 1,
    overrideAccess: false,
  })
  const byId = new Map(result.docs.map((doc) => [doc.id, toCatalogBook(doc)]))
  return unique.flatMap((id) => byId.get(id) ?? [])
}
