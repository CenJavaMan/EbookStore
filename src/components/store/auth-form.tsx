'use client'

import Link from 'next/link'
import { useActionState } from 'react'

import { loginAction, registerAction } from '@/actions/auth'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { AuthFormState } from '@/lib/auth-state'

type Labels = {
  name: string
  email: string
  password: string
  passwordHint: string
  submit: string
  working: string
  switchPrompt: string
  switchLink: string
  errors: Record<NonNullable<AuthFormState['error']>, string>
}

type Props = { mode: 'login' | 'register'; next: string; switchHref: string; labels: Labels }

/**
 * Login and registration form. It is a real HTML form posting to a server action, so it works
 * without JavaScript; with JavaScript it shows errors in place and keeps what was typed.
 */
export function AuthForm({ mode, next, switchHref, labels }: Props) {
  const [state, formAction, pending] = useActionState<AuthFormState, FormData>(mode === 'login' ? loginAction : registerAction, {})
  const register = mode === 'register'
  const errorId = 'auth-error'

  return (
    <form action={formAction} className="flex flex-col gap-5" aria-describedby={state.error ? errorId : undefined}>
      <input type="hidden" name="next" value={next} />

      {state.error && (
        <p id={errorId} role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {labels.errors[state.error]}
        </p>
      )}

      {register && (
        <div className="flex flex-col gap-1.5">
          <label htmlFor="name" className="text-sm font-medium">
            {labels.name}
          </label>
          <Input id="name" name="name" type="text" autoComplete="name" required maxLength={120} defaultValue={state.values?.name} className="h-10" />
        </div>
      )}

      <div className="flex flex-col gap-1.5">
        <label htmlFor="email" className="text-sm font-medium">
          {labels.email}
        </label>
        <Input id="email" name="email" type="email" autoComplete="email" required maxLength={254} defaultValue={state.values?.email} className="h-10" />
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="password" className="text-sm font-medium">
          {labels.password}
        </label>
        <Input
          id="password"
          name="password"
          type="password"
          autoComplete={register ? 'new-password' : 'current-password'}
          required
          minLength={register ? 8 : undefined}
          maxLength={128}
          aria-describedby={register ? 'password-hint' : undefined}
          className="h-10"
        />
        {register && (
          <p id="password-hint" className="text-xs text-muted-foreground">
            {labels.passwordHint}
          </p>
        )}
      </div>

      <Button type="submit" disabled={pending} className="h-10 rounded-full text-sm">
        {pending ? labels.working : labels.submit}
      </Button>

      <p className="text-center text-sm text-muted-foreground">
        {labels.switchPrompt}{' '}
        <Link href={switchHref} className="font-medium text-foreground underline underline-offset-4">
          {labels.switchLink}
        </Link>
      </p>
    </form>
  )
}
