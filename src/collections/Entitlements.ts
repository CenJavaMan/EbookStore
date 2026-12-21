import { APIError, type CollectionConfig, type Where } from 'payload'

import { hasRole } from '../access/index.ts'
import { cell } from '../fields/admin-cells.ts'

/**
 * "This user owns this book." Created when an order is paid, revoked on refund. One row per (user, book):
 * the row grants both PDF and EPUB. Downloads and the reader check this collection (see access/downloads.ts).
 * Nobody writes it through the API: only the server code that processes a verified payment.
 */
export const Entitlements: CollectionConfig = {
  slug: 'entitlements',
  labels: { singular: 'Library entry', plural: 'Customer libraries' },
  admin: {
    group: 'Sales',
    defaultColumns: ['user', 'book', 'status', 'grantedAt'],
    description: 'Which books each customer owns. Created automatically when an order is paid and revoked on refund, so there is nothing to edit by hand.',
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
    { name: 'user', type: 'relationship', relationTo: 'users', required: true, index: true, label: 'Customer', admin: { components: { Cell: cell('BuyerCell') } } },
    { name: 'book', type: 'relationship', relationTo: 'books', required: true, index: true, admin: { components: { Cell: cell('BookCell') } } },
    { name: 'order', type: 'relationship', relationTo: 'orders', required: true, index: true },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'active',
      index: true,
      options: [
        { label: 'Active', value: 'active' },
        { label: 'Revoked', value: 'revoked' },
      ],
      admin: { components: { Cell: cell('StatusCell') } },
    },
    { name: 'grantedAt', type: 'date', required: true, label: 'Granted', admin: { date: { pickerAppearance: 'dayAndTime' }, components: { Cell: cell('DateTimeCell') } } },
    { name: 'revokedAt', type: 'date', admin: { date: { pickerAppearance: 'dayAndTime' } } },
    // The reader's own bookkeeping. Set only by the storefront for the signed-in owner of the book; it is kept
    // when a book is refunded and bought again.
    {
      name: 'shelf',
      type: 'select',
      label: 'Reading list',
      options: [
        { label: 'Want to read', value: 'want_to_read' },
        { label: 'Finished', value: 'finished' },
      ],
      admin: { readOnly: true },
    },
    { name: 'downloadedAt', type: 'date', label: 'Last download', admin: { readOnly: true, date: { pickerAppearance: 'dayAndTime' } } },
  ],
}
