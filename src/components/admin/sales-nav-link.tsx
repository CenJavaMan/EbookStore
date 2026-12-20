import Link from 'next/link'
import type { ServerProps } from 'payload'

import { hasRole } from '@/access/index'

/** "Sales" entry under the admin navigation (staff only; buyers cannot open the admin panel anyway). */
export function SalesNavLink({ user }: ServerProps) {
  if (!user || !hasRole(user, 'superadmin', 'owner')) return null
  return (
    <Link className="nav__link" href="/admin/sales">
      <span className="nav__link-label">Sales report</span>
    </Link>
  )
}
