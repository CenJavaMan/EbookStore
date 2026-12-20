import type { Payload } from 'payload'

import { hasRole } from './index.ts'
import type { Role } from './roles.ts'

type Viewer = { id: number | string; role?: Role | null }

/**
 * May this user receive a signed URL for this book file?
 *
 * Staff may always access files (they manage the catalog). Buyers may access a
 * file only if they hold an ACTIVE entitlement for the book (created when an order
 * is paid, revoked on refund). Anything else is denied: this function fails CLOSED.
 */
export async function canAccessBookFile(args: {
  user: Viewer
  bookId: number | string
  payload: Payload
}): Promise<boolean> {
  const { user, bookId, payload } = args
  if (hasRole(user, 'superadmin', 'owner')) return true
  if (!hasRole(user, 'buyer')) return false
  const { totalDocs } = await payload.count({
    collection: 'entitlements',
    where: { and: [{ user: { equals: user.id } }, { book: { equals: bookId } }, { status: { equals: 'active' } }] },
    overrideAccess: true, // internal ownership check, not a read on behalf of the user
  })
  return totalDocs > 0
}
