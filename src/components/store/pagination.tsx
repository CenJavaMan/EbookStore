import Link from 'next/link'

import { catalogHref } from '@/lib/catalog/search-params'
import type { CatalogQuery } from '@/lib/catalog'
import type { Messages } from '@/lib/i18n/messages'

type Props = { query: Pick<CatalogQuery, 'q' | 'category' | 'sort'>; page: number; totalPages: number; t: Messages }

export function Pagination({ query, page, totalPages, t }: Props) {
  if (totalPages <= 1) return null
  const linkClass =
    'rounded-full border px-4 py-2 text-sm font-medium outline-none transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/60'
  return (
    <nav aria-label={t.pagination} className="mt-12 flex items-center justify-center gap-4">
      {page > 1 ? (
        <Link href={catalogHref({ ...query, page: page - 1 })} rel="prev" className={linkClass}>
          {t.previous}
        </Link>
      ) : null}
      <span className="text-sm text-muted-foreground" aria-current="page">
        {t.pageOf(page, totalPages)}
      </span>
      {page < totalPages ? (
        <Link href={catalogHref({ ...query, page: page + 1 })} rel="next" className={linkClass}>
          {t.next}
        </Link>
      ) : null}
    </nav>
  )
}
