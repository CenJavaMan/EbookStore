import { APIError, type CollectionConfig, type Where } from 'payload'

import { hasRole } from '../access/index.ts'

/**
 * "This user owns this book." Created when an order is paid, revoked on refund. One row per (user, book):
 * the row grants both PDF and EPUB. Downloads and the reader check this collection (see access/downloads.ts).
 * Nobody writes it through the API: only the server code that processes a verified payment.
 */
export const Entitlements: CollectionConfig = {
  slug: 'entitlements',
  admin: {
    group: 'Sales',
    defaultColumns: ['user', 'book', 'status', 'grantedAt'],
  },
  indexes: [{ fields: ['user', 'book'], unique: true }],
  access: {
    read: ({ req: { user } }): boolean | Where => {
      if (!user) return false
      return hasRole(user, 'superadmin', 'owner') ? true : { user: { equals: user.id } }
    },
    create: () => false,
    update: () => false,
    delete: () => false,
  },
  hooks: {
    beforeDelete: [
      () => {
        throw new APIError('Entitlements cannot be deleted. Revoke them instead.', 400, null, true)
      },
    ],
    beforeChange: [
      ({ data }) => {
        if (data.status === 'revoked' && !data.revokedAt) return { ...data, revokedAt: new Date().toISOString() }
        if (data.status === 'active' && data.revokedAt === undefined) return { ...data, revokedAt: null }
        return data
      },
    ],
  },
  fields: [
    { name: 'user', type: 'relationship', relationTo: 'users', required: true, index: true },
    { name: 'book', type: 'relationship', relationTo: 'books', required: true, index: true },
    { name: 'order', type: 'relationship', relationTo: 'orders', required: true, index: true },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'active',
      index: true,
      options: [
        { label: 'active', value: 'active' },
        { label: 'revoked', value: 'revoked' },
      ],
    },
    { name: 'grantedAt', type: 'date', required: true, admin: { date: { pickerAppearance: 'dayAndTime' } } },
    { name: 'revokedAt', type: 'date', admin: { date: { pickerAppearance: 'dayAndTime' } } },
  ],
}
