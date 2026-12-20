import Link from 'next/link'

import { getMessages } from '@/lib/i18n/server'

export default async function NotFound() {
  const { t } = await getMessages()
  return (
    <div className="flex flex-col items-center gap-4 py-24 text-center">
      <h1 className="text-4xl font-semibold tracking-tight">{t.notFoundTitle}</h1>
      <p className="text-muted-foreground">{t.notFoundText}</p>
      <Link href="/books" className="text-sm underline underline-offset-4">
        {t.browseAll}
      </Link>
    </div>
  )
}
