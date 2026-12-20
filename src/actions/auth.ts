'use server'

import config from '@payload-config'
import { login, logout } from '@payloadcms/next/auth'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { getPayload } from 'payload'

import { safeNextPath } from '@/lib/auth'
import type { AuthFormState } from '@/lib/auth-state'
import { mergeGuestCart } from '@/lib/cart'
import type { User } from '@/payload-types'

const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/

const text = (formData: FormData, key: string): string => {
  const value = formData.get(key)
  return typeof value === 'string' ? value : ''
}

/** Signs in with email and password. Wrong password, unknown email and a locked account all look the same. */
export async function loginAction(_previous: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const email = text(formData, 'email').trim().toLowerCase()
  const password = text(formData, 'password')
  const next = safeNextPath(text(formData, 'next'))

  if (!EMAIL.test(email) || email.length > 254 || password.length === 0 || password.length > 128) {
    return { error: 'invalid_input', values: { email } }
  }

  let user: User
  try {
    const result = await login({ collection: 'users', config, email, password })
    user = result.user as User
  } catch {
    return { error: 'invalid_credentials', values: { email } }
  }

  await mergeGuestCart(user)
  revalidatePath('/', 'layout')
  redirect(next)
}

/** Creates a buyer account and signs it in. The role is never read from the form: new accounts are buyers. */
export async function registerAction(_previous: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const name = text(formData, 'name').trim()
  const email = text(formData, 'email').trim().toLowerCase()
  const password = text(formData, 'password')
  const next = safeNextPath(text(formData, 'next'))
  const values = { name, email }

  if (name.length === 0 || name.length > 120 || !EMAIL.test(email) || email.length > 254) {
    return { error: 'invalid_input', values }
  }
  if (password.length < 8 || password.length > 128) return { error: 'weak_password', values }

  const payload = await getPayload({ config })

  // The very first account ever created becomes the superadmin (see the Users collection).
  // That must happen in the admin panel, never through public sign-up.
  const { totalDocs } = await payload.count({ collection: 'users', overrideAccess: true })
  if (totalDocs === 0) return { error: 'setup_required', values }

  try {
    await payload.create({ collection: 'users', data: { name, email, password, role: 'buyer' }, overrideAccess: false })
  } catch (error) {
    const details = JSON.stringify((error as { data?: unknown })?.data ?? '') + String((error as Error)?.message ?? '')
    if (/"path":"email"|already registered|unique/i.test(details)) return { error: 'email_taken', values }
    if (/"path":"password"/i.test(details)) return { error: 'weak_password', values }
    return { error: 'unknown', values }
  }

  let user: User
  try {
    const result = await login({ collection: 'users', config, email, password })
    user = result.user as User
  } catch {
    return { error: 'unknown', values }
  }

  await mergeGuestCart(user)
  revalidatePath('/', 'layout')
  redirect(next)
}

export async function logoutAction(): Promise<void> {
  await logout({ config })
  revalidatePath('/', 'layout')
  redirect('/')
}
