import Link from 'next/link'

import { Logo } from '@/components/brand/logo'
import { listCategories } from '@/lib/catalog'
import { getMessages } from '@/lib/i18n/server'

const linkClass = 'rounded-sm text-sm text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/60'

export async function SiteFooter() {
  const [{ t }, categories] = await Promise.all([getMessages(), listCategories()])
  return (
    <footer className="mt-20 border-t">
      <div className="mx-auto flex max-w-[1600px] flex-col gap-10 px-4 py-10 sm:px-6 lg:px-10">
        <div className="flex flex-col gap-8 md:flex-row md:justify-between">
          <div className="flex max-w-md flex-col gap-3">
            <Link href="/" className="w-fit rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/60">
              <Logo name={t.siteName} />
            </Link>
            <p className="text-sm text-muted-foreground text-pretty">{t.footerTagline}</p>
          </div>
          <nav aria-label={t.browse}>
            <p className="mb-3 text-sm font-semibold">{t.browse}</p>
            <ul className="grid grid-cols-2 gap-x-10 gap-y-2">
              <li>
                <Link href="/books" className={linkClass}>
                  {t.allBooks}
                </Link>
              </li>
              {categories.slice(0, 7).map((category) => (
                <li key={category.id}>
                  <Link href={`/books?category=${category.slug}`} className={linkClass}>
                    {category.name}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>
        <p className="border-t pt-6 text-sm text-muted-foreground">
          &copy; {new Date().getFullYear()} {t.siteName}
        </p>
      </div>
    </footer>
  )
}
