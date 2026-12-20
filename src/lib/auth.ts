import 'server-only'

import config from '@payload-config'
import { headers } from 'next/headers'
import { cache } from 'react'
import { getPayload } from 'payload'

import type { User } from '@/payload-types'

/** The logged-in user for this request, or null. Looked up once per request. */
export const getCurrentUser = cache(async (): Promise<User | null> => {
  const payload = await getPayload({ config })
  const { user } = await payload.auth({ headers: await headers() })
  return (user as User | null) ?? null
})

/**
 * Where to send someone after login. Only same-site paths are allowed, so a crafted
 * link such as /login?next=//evil.example cannot turn the login page into an open redirect.
 */
export function safeNextPath(value: unknown, fallback = '/'): string {
  if (typeof value !== 'string' || value.length === 0 || value.length > 200) return fallback
  if (!value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return fallback
  if (/[\u0000-\u001f\u007f]/.test(value)) return fallback
  try {
    const url = new URL(value, 'http://site.invalid')
    if (url.origin !== 'http://site.invalid') return fallback
    return url.pathname + url.search
  } catch {
    return fallback
  }
}
