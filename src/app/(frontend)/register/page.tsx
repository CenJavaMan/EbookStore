import type { Metadata } from 'next'
import { redirect } from 'next/navigation'

import { AuthForm } from '@/components/store/auth-form'
import { getCurrentUser, safeNextPath } from '@/lib/auth'
import { getMessages } from '@/lib/i18n/server'

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getMessages()
  return { title: t.registerTitle, robots: { index: false, follow: false } }
}

export default async function RegisterPage({ searchParams }: PageProps<'/register'>) {
  const [{ t }, user, params] = await Promise.all([getMessages(), getCurrentUser(), searchParams])
  const next = safeNextPath(typeof params.next === 'string' ? params.next : undefined)
  if (user) redirect(next)

  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-6 py-8">
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">{t.registerTitle}</h1>
        <p className="text-muted-foreground">{t.registerLead}</p>
      </header>
      <AuthForm
        mode="register"
        next={next}
        switchHref={next === '/' ? '/login' : `/login?next=${encodeURIComponent(next)}`}
        labels={{
          name: t.fieldName,
          email: t.fieldEmail,
          password: t.fieldPassword,
          passwordHint: t.passwordHint,
          submit: t.submitRegister,
          working: t.working,
          switchPrompt: t.haveAccount,
          switchLink: t.logIn,
          errors: t.authErrors,
        }}
      />
    </div>
  )
}
