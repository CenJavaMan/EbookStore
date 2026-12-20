import { MAX_CART_ITEMS } from './limits'

/** Guests keep their cart in this cookie: book ids separated by commas, for example "4,9,12". */
export const CART_COOKIE = 'cart'

export const CART_COOKIE_OPTIONS = {
  path: '/',
  maxAge: 60 * 60 * 24 * 30,
  sameSite: 'lax' as const,
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
}

/** Anything that is not a short list of positive integers is dropped. The cookie is user input. */
export function parseGuestCart(value: string | undefined | null): number[] {
  if (!value || value.length > 600) return []
  const ids: number[] = []
  for (const part of value.split(',')) {
    if (!/^[1-9]\d{0,9}$/.test(part)) continue
    const id = Number(part)
    if (Number.isSafeInteger(id) && !ids.includes(id)) ids.push(id)
    if (ids.length >= MAX_CART_ITEMS) break
  }
  return ids
}

export const serializeGuestCart = (ids: number[]): string => ids.slice(0, MAX_CART_ITEMS).join(',')
