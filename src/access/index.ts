import type { Access, FieldAccess } from 'payload'

import { ADMIN_PANEL_ROLES, type Role } from './roles.ts'

type UserWithRole = { role?: Role | null } | null | undefined

export const hasRole = (user: UserWithRole, ...roles: Role[]): boolean =>
  Boolean(user?.role && roles.includes(user.role))

export const isSuperadmin: Access = ({ req: { user } }) => hasRole(user, 'superadmin')

export const isSuperadminField: FieldAccess = ({ req: { user } }) => hasRole(user, 'superadmin')

/** Can the user open the Payload admin panel? (superadmin and owner only) */
export const canAccessAdminPanel = (user: UserWithRole): boolean =>
  hasRole(user, ...ADMIN_PANEL_ROLES)

/** superadmin or owner. */
export const isStaff: Access = ({ req: { user } }) => hasRole(user, 'superadmin', 'owner')
