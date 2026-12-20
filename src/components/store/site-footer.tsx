import { getMessages } from '@/lib/i18n/server'

export async function SiteFooter() {
  const { t } = await getMessages()
  return (
    <footer className="mt-20 border-t">
      <div className="mx-auto flex max-w-7xl flex-col gap-1 px-4 py-8 text-sm text-muted-foreground sm:px-6">
        <p>{t.footerTagline}</p>
        <p>&copy; {new Date().getFullYear()} {t.siteName}</p>
      </div>
    </footer>
  )
}
