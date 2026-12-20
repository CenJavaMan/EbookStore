/**
 * The only three roles in the system.
 * - superadmin: platform administrator.
 * - owner: the single seller. Manages books, orders, buyers, payments and logs.
 * - buyer: a customer. Browses as a guest, must log in only to purchase.
 */
export const ROLES = ['superadmin', 'owner', 'buyer'] as const

export type Role = (typeof ROLES)[number]

export const isRole = (value: unknown): value is Role =>
  typeof value === 'string' && (ROLES as readonly string[]).includes(value)

/** Roles that may sign in to the Payload admin panel. Buyers use the storefront. */
export const ADMIN_PANEL_ROLES: readonly Role[] = ['superadmin', 'owner']
