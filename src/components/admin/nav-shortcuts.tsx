import Link from 'next/link'
import type { ServerProps } from 'payload'

import { hasRole } from '@/access/index'

/** Two links above the collection groups in the admin menu: back to the home page, and the sales report. */
export function NavShortcuts({ user }: ServerProps) {
  if (!user || !hasRole(user, 'superadmin', 'owner')) return null
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.1rem', marginBottom: '0.9rem' }}>
      <Link className="nav__link" href="/admin">
        <span className="nav__link-label">Home</span>
      </Link>
      <Link className="nav__link" href="/admin/sales">
        <span className="nav__link-label">Sales report</span>
      </Link>
    </div>
  )
}
