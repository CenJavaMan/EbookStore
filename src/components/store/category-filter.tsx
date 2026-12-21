import Link from 'next/link'

import { catalogHref } from '@/lib/catalog/search-params'
import type { CatalogCategory, CatalogQuery } from '@/lib/catalog'
import type { Messages } from '@/lib/i18n/messages'
import { cn } from '@/lib/utils'

type Props = { categories: CatalogCategory[]; query: Pick<CatalogQuery, 'q' | 'category' | 'sort'>; t: Messages }

export function CategoryFilter({ categories, query, t }: Props) {
  if (categories.length === 0) return null
  const chip = (active: boolean) =>
    cn(
      // inline-block, so the vertical padding counts towards the row height (an inline link would spill out of it).
      'inline-block whitespace-nowrap rounded-full border px-3.5 py-1.5 text-sm outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/60',
      active ? 'border-foreground bg-foreground text-background' : 'hover:bg-muted',
    )
  return (
    // Phones: one row that scrolls sideways (the padding leaves room for the focus ring). Wider screens: the chips
    // wrap, so nothing scrolls. A scrolling box clips whatever sticks out of it, in both directions.
    <nav aria-label={t.categories} className="-mx-4 -my-1 min-w-0 overflow-x-auto px-4 py-1 [scrollbar-width:none] sm:mx-0 sm:my-0 sm:flex-1 sm:overflow-visible sm:p-0">
      <ul className="flex gap-2 sm:flex-wrap">
        <li>
          <Link href={catalogHref({ q: query.q, sort: query.sort })} className={chip(!query.category)} aria-current={!query.category ? 'true' : undefined}>
            {t.all}
          </Link>
        </li>
        {categories.map((category) => (
          <li key={category.id}>
            <Link
              href={catalogHref({ q: query.q, sort: query.sort, category: category.slug })}
              className={chip(query.category === category.slug)}
              aria-current={query.category === category.slug ? 'true' : undefined}
            >
              {category.name}
              <span className="ml-1.5 text-xs opacity-60">{category.count}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  )
}
