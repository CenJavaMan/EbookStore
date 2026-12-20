import { PAGE_SIZE, SORTS, type CatalogQuery, type CatalogSort } from './index'

const first = (value: string | string[] | undefined): string | undefined =>
  Array.isArray(value) ? value[0] : value

/** Turns untrusted URL parameters into a safe catalog query. Invalid values fall back to defaults. */
export function parseCatalogParams(raw: Record<string, string | string[] | undefined>): CatalogQuery {
  const q = first(raw.q)?.replace(/\s+/g, ' ').trim().slice(0, 100)
  const category = first(raw.category)
  const sort = first(raw.sort)
  const page = Number.parseInt(first(raw.page) ?? '1', 10)

  return {
    q: q || undefined,
    category: category && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(category) && category.length <= 100 ? category : undefined,
    sort: (SORTS as readonly string[]).includes(sort ?? '') ? (sort as CatalogSort) : 'newest',
    page: Number.isInteger(page) && page >= 1 && page <= 1000 ? page : 1,
    limit: PAGE_SIZE,
  }
}

/** Builds a /books URL keeping only non-default parameters. */
export function catalogHref(query: Partial<Pick<CatalogQuery, 'q' | 'category' | 'sort' | 'page'>>): string {
  const params = new URLSearchParams()
  if (query.q) params.set('q', query.q)
  if (query.category) params.set('category', query.category)
  if (query.sort && query.sort !== 'newest') params.set('sort', query.sort)
  if (query.page && query.page > 1) params.set('page', String(query.page))
  const qs = params.toString()
  return qs ? `/books?${qs}` : '/books'
}
