import { MAX_SHOWN, PAGE_SIZE, SORTS, type CatalogQuery, type CatalogSort } from './index'

const first = (value: string | string[] | undefined): string | undefined =>
  Array.isArray(value) ? value[0] : value

/** Turns untrusted URL parameters into a safe catalog query. Invalid values fall back to defaults. */
export function parseCatalogParams(raw: Record<string, string | string[] | undefined>): CatalogQuery {
  const q = first(raw.q)?.replace(/\s+/g, ' ').trim().slice(0, 100)
  const category = first(raw.category)
  const sort = first(raw.sort)
  const show = Number.parseInt(first(raw.show) ?? '', 10)

  return {
    q: q || undefined,
    category: category && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(category) && category.length <= 100 ? category : undefined,
    sort: (SORTS as readonly string[]).includes(sort ?? '') ? (sort as CatalogSort) : 'newest',
    page: 1,
    // How many books are on screen. Always a multiple of the page size so each "load more" adds a full row set.
    limit: Number.isInteger(show) && show > PAGE_SIZE ? Math.min(Math.ceil(show / PAGE_SIZE) * PAGE_SIZE, MAX_SHOWN) : PAGE_SIZE,
  }
}

/** Builds a /books URL keeping only non-default parameters. */
export function catalogHref(query: Partial<Pick<CatalogQuery, 'q' | 'category' | 'sort'>> & { show?: number }): string {
  const params = new URLSearchParams()
  if (query.q) params.set('q', query.q)
  if (query.category) params.set('category', query.category)
  if (query.sort && query.sort !== 'newest') params.set('sort', query.sort)
  if (query.show && query.show > PAGE_SIZE) params.set('show', String(query.show))
  const qs = params.toString()
  return qs ? `/books?${qs}` : '/books'
}
