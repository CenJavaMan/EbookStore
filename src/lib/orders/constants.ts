import { randomBytes } from 'node:crypto'

/**
 * Order rules shared by the collections, the checkout code and the tests.
 * Plain values only (no framework imports) so collection files can load it through the Payload CLI.
 */
export const ORDER_STATUSES = ['pending', 'paid', 'expired', 'cancelled', 'failed'] as const
export type OrderStatus = (typeof ORDER_STATUSES)[number]

export const isOrderStatus = (value: unknown): value is OrderStatus =>
  typeof value === 'string' && (ORDER_STATUSES as readonly string[]).includes(value)

/** An unpaid order expires after 24 hours (decided by the owner). The payment invoice must use the same limit. */
export const ORDER_TTL_HOURS = 24
export const ORDER_TTL_MS = ORDER_TTL_HOURS * 60 * 60 * 1000

/** Stops one account from piling up unpaid orders. */
export const MAX_PENDING_ORDERS = 5

/**
 * Allowed status changes. Everything not listed is refused, including on writes that bypass access control.
 * A closed order (expired, cancelled, failed) can still become paid, and only that: the store's rule is that a
 * successful payment gives access, even if the money arrives late. Paid is final.
 */
export const ORDER_TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  pending: ['paid', 'expired', 'cancelled', 'failed'],
  paid: [],
  expired: ['paid'],
  cancelled: ['paid'],
  failed: ['paid'],
}

export const canTransition = (from: OrderStatus, to: OrderStatus): boolean => ORDER_TRANSITIONS[from].includes(to)

// Crockford base32 without I, L, O, U: no look-alike characters when a customer reads the number out.
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'
export const ORDER_NUMBER_PATTERN = /^CS-[0-9A-HJKMNP-TV-Z]{10}$/

/** A random, unguessable order number such as CS-7K3M9Q2X4A. Uniqueness is enforced by a database index. */
export function generateOrderNumber(): string {
  const bytes = randomBytes(10)
  let out = 'CS-'
  for (const byte of bytes) out += ALPHABET[byte % 32]
  return out
}
