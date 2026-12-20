import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'

import { logoutAction } from '@/actions/auth'
import { canAccessAdminPanel } from '@/access/index'
import { getCurrentUser } from '@/lib/auth'
import { getMessages } from '@/lib/i18n/server'

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getMessages()
  return { title: t.accountTitle, robots: { index: false, follow: false } }
}

export default async function AccountPage() {
  const [{ t }, user] = await Promise.all([getMessages(), getCurrentUser()])
  if (!user) redirect('/login?next=/account')

  const details: [string, string][] = [
    [t.accountName, user.name],
    [t.accountEmail, user.email],
    [t.accountRole, t.roleNames[user.role]],
  ]

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-8 py-8">
      <h1 className="text-3xl font-semibold tracking-tight">{t.accountTitle}</h1>

      <dl className="grid gap-4 rounded-xl border p-5 text-sm sm:grid-cols-[10rem_1fr]">
        {details.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="break-all font-medium">{value}</dd>
          </div>
        ))}
      </dl>

      <p className="text-sm text-muted-foreground">{t.libraryNote}</p>

      <div className="flex flex-wrap items-center gap-3">
        {user.role === 'buyer' && (
          <Link href="/library" className="inline-flex h-10 items-center rounded-full bg-primary px-5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/85">
            {t.myLibrary}
          </Link>
        )}
        {user.role === 'buyer' && (
          <Link href="/orders" className="inline-flex h-10 items-center rounded-full border px-5 text-sm font-medium transition-colors hover:bg-muted">
            {t.myOrders}
          </Link>
        )}
        {canAccessAdminPanel(user) && (
          <Link href="/admin" className="inline-flex h-10 items-center rounded-full border px-5 text-sm font-medium transition-colors hover:bg-muted">
            {t.openAdmin}
          </Link>
        )}
        <form action={logoutAction}>
          <button
            type="submit"
            className="inline-flex h-10 items-center rounded-full bg-primary px-5 text-sm font-medium text-primary-foreground outline-none transition-colors hover:bg-primary/85 focus-visible:ring-3 focus-visible:ring-ring/60"
          >
            {t.logOut}
          </button>
        </form>
      </div>
    </div>
  )
}
