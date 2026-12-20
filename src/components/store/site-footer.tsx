import Link from 'next/link'

import { Logo } from '@/components/brand/logo'
import { getMessages } from '@/lib/i18n/server'

export async function SiteFooter() {
  const { t } = await getMessages()
  return (
    <footer className="mt-20 border-t bg-secondary/50">
      <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-10 sm:px-6">
        <Link href="/" className="w-fit rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/60">
          <Logo name={t.siteName} />
        </Link>
        <p className="max-w-xl text-sm text-muted-foreground text-pretty">{t.footerTagline}</p>
        <p className="text-sm text-muted-foreground">&copy; {new Date().getFullYear()} {t.siteName}</p>
      </div>
    </footer>
  )
}
