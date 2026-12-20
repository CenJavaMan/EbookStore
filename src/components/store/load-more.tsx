import Link from 'next/link'

import { MAX_SHOWN, PAGE_SIZE, type CatalogQuery } from '@/lib/catalog'
import { catalogHref } from '@/lib/catalog/search-params'
import type { Messages } from '@/lib/i18n/messages'

type Props = { query: Pick<CatalogQuery, 'q' | 'category' | 'sort' | 'limit'>; shown: number; total: number; t: Messages }

/** "Load more" is a plain link to the same list with 20 more books, so it works without JavaScript and keeps the scroll position. */
export function LoadMore({ query, shown, total, t }: Props) {
  if (total <= PAGE_SIZE) return null
  const remaining = shown < total && query.limit < MAX_SHOWN
  return (
    <div className="mt-4 flex flex-col items-center gap-3">
      <p className="text-sm text-muted-foreground" aria-live="polite">
        {t.showingOf(shown, total)}
      </p>
      {remaining ? (
        <Link
          href={catalogHref({ ...query, show: query.limit + PAGE_SIZE })}
          scroll={false}
          className="inline-flex h-11 items-center rounded-full border px-7 text-sm font-medium outline-none transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/60"
        >
          {t.loadMore}
        </Link>
      ) : null}
    </div>
  )
}
