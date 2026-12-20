import type { Payload } from 'payload'

import { hasRole } from './index.ts'
import type { Role } from './roles.ts'

type Viewer = { id: number | string; role?: Role | null }

/**
 * May this user receive a signed URL for this book file?
 *
 * Staff may always access files (they manage the catalog). Buyers may access a
 * file only if they own the book. Ownership is modelled by entitlements, which
 * arrive in phase 2 (created when an order is paid) and are checked here in
 * phase 3. Until then buyers are denied: this function fails CLOSED.
 */
export async function canAccessBookFile(args: {
  user: Viewer
  bookId: number | string
  payload: Payload
}): Promise<boolean> {
  const { user } = args
  if (hasRole(user, 'superadmin', 'owner')) return true
  // TODO(phase 3): return true when an active entitlement links user -> bookId.
  return false
}
