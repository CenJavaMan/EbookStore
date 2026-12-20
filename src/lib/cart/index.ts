import 'server-only'

import config from '@payload-config'
import { cookies } from 'next/headers'
import { getPayload } from 'payload'

import { getCurrentUser } from '@/lib/auth'
import { listBooksByIds, type CatalogBook } from '@/lib/catalog'
import type { Currency } from '@/lib/currency'
import { listOwnedBookIds } from '@/lib/orders/ownership'
import type { User } from '@/payload-types'

import { CART_COOKIE, CART_COOKIE_OPTIONS, parseGuestCart, serializeGuestCart } from './guest-cookie'
import { MAX_CART_ITEMS } from './limits'

/**
 * The cart, for a guest (cookie) or a logged-in user (cart-items collection).
 *
 * The cart only remembers WHICH books. Prices are looked up from the catalog every
 * time, in the display currency, so a stale or tampered cart can never change what
 * someone pays. Checkout (a later step) recomputes everything on the server again.
 */

export type CartLine = {
  book: CatalogBook
  /** Price in the display currency, or null when the book is not sold in it. */
  price: { amount: number; currency: Currency } | null
  /** The signed-in buyer already owns this book, so it is not charged again. */
  owned: boolean
}

export type Cart = {
  currency: Currency
  lines: CartLine[]
  /** Sum of the lines that have a price in `currency` and are not already owned. */
  total: number
  payableCount: number
  unavailableCount: number
  ownedCount: number
}

async function guestIds(): Promise<number[]> {
  return parseGuestCart((await cookies()).get(CART_COOKIE)?.value)
}

async function userBookIds(user: User): Promise<number[]> {
  const payload = await getPayload({ config })
  const items = await payload.find({
    collection: 'cart-items',
    where: { user: { equals: user.id } },
    sort: 'createdAt',
    limit: MAX_CART_ITEMS,
    pagination: false,
    depth: 0,
    overrideAccess: false,
    user,
  })
  return items.docs.map((item) => (typeof item.book === 'object' ? item.book.id : item.book))
}

/** Book ids in the cart as stored. They may include books that were unpublished since. */
export async function getCartBookIds(): Promise<number[]> {
  const user = await getCurrentUser()
  return user ? userBookIds(user) : guestIds()
}

export async function getCart(currency: Currency): Promise<Cart> {
  const user = await getCurrentUser()
  const [books, owned] = await Promise.all([
    listBooksByIds(user ? await userBookIds(user) : await guestIds()),
    user ? listOwnedBookIds(user.id) : Promise.resolve(new Set<number>()),
  ])
  const lines: CartLine[] = books.map((book) => {
    const price = book.prices.find((p) => p.currency === currency)
    return { book, price: price ? { amount: price.amount, currency } : null, owned: owned.has(book.id) }
  })
  const payable = lines.filter((line) => line.price && !line.owned)
  const ownedCount = lines.filter((line) => line.owned).length
  return {
    currency,
    lines,
    total: payable.reduce((sum, line) => sum + (line.price?.amount ?? 0), 0),
    payableCount: payable.length,
    unavailableCount: lines.length - payable.length - ownedCount,
    ownedCount,
  }
}

/** Number shown on the cart icon: books that are in the cart and still on sale. */
export async function getCartCount(): Promise<number> {
  const user = await getCurrentUser()
  const payload = await getPayload({ config })
  if (user) {
    const { totalDocs } = await payload.count({
      collection: 'cart-items',
      where: { and: [{ user: { equals: user.id } }, { 'book.status': { equals: 'published' } }] },
      overrideAccess: false,
      user,
    })
    return totalDocs
  }
  const ids = await guestIds()
  if (ids.length === 0) return 0
  const { totalDocs } = await payload.count({
    collection: 'books',
    where: { and: [{ status: { equals: 'published' } }, { id: { in: ids } }] },
    overrideAccess: false,
  })
  return totalDocs
}

export type CartChange = 'added' | 'already' | 'unavailable' | 'full'

export async function addToCart(bookId: number): Promise<CartChange> {
  const user = await getCurrentUser()
  const payload = await getPayload({ config })

  if (!user) {
    const ids = await guestIds()
    if (ids.includes(bookId)) return 'already'
    if (ids.length >= MAX_CART_ITEMS) return 'full'
    const { totalDocs } = await payload.count({
      collection: 'books',
      where: { and: [{ status: { equals: 'published' } }, { id: { equals: bookId } }] },
      overrideAccess: false,
    })
    if (totalDocs === 0) return 'unavailable'
    ;(await cookies()).set(CART_COOKIE, serializeGuestCart([...ids, bookId]), CART_COOKIE_OPTIONS)
    return 'added'
  }

  try {
    await payload.create({ collection: 'cart-items', data: { user: user.id, book: bookId }, overrideAccess: false, user })
    return 'added'
  } catch (error) {
    const message = error instanceof Error ? error.message : ''
    if (/already in the cart/i.test(message) || /unique|duplicate/i.test(message)) return 'already'
    if (/at most/i.test(message)) return 'full'
    if (/not available/i.test(message)) return 'unavailable'
    throw error
  }
}

export async function removeFromCart(bookId: number): Promise<void> {
  const user = await getCurrentUser()
  if (!user) {
    const ids = (await guestIds()).filter((id) => id !== bookId)
    const store = await cookies()
    if (ids.length === 0) store.delete(CART_COOKIE)
    else store.set(CART_COOKIE, serializeGuestCart(ids), CART_COOKIE_OPTIONS)
    return
  }
  const payload = await getPayload({ config })
  await payload.delete({
    collection: 'cart-items',
    where: { and: [{ user: { equals: user.id } }, { book: { equals: bookId } }] },
    overrideAccess: false,
    user,
  })
}

/** After login or registration: move the guest cookie cart into the account and clear the cookie. */
export async function mergeGuestCart(user: User): Promise<void> {
  const store = await cookies()
  const ids = parseGuestCart(store.get(CART_COOKIE)?.value)
  if (store.has(CART_COOKIE)) store.delete(CART_COOKIE)
  if (ids.length === 0) return

  const payload = await getPayload({ config })
  for (const bookId of ids) {
    try {
      await payload.create({ collection: 'cart-items', data: { user: user.id, book: bookId }, overrideAccess: false, user })
    } catch {
      // Already in the account cart, no longer on sale, or the cart is full: skip it.
    }
  }
}
