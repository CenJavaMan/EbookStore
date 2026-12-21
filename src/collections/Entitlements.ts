import { APIError, type CollectionConfig, type Where } from 'payload'

import { hasRole } from '../access/index.ts'
import { both, cell } from '../fields/admin-cells.ts'

/**
 * "This user owns this book." Created when a payment succeeds. One row per (user, book):
 * the row grants both PDF and EPUB. Downloads and the reader check this collection (see access/downloads.ts).
 * Nobody writes it through the API: only the server code that processes a verified payment.
 */
export const Entitlements: CollectionConfig = {
  slug: 'entitlements',
  labels: { singular: both('Library entry', 'Entri perpustakaan'), plural: both('Customer libraries', 'Perpustakaan pelanggan') },
  admin: {
    group: both('Sales', 'Penjualan'),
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
    { name: 'user', label: both('Customer', 'Pelanggan'), type: 'relationship', relationTo: 'users', required: true, index: true, admin: { components: { Cell: cell('BuyerCell') } } },
    { name: 'book', label: both('Book', 'Buku'), type: 'relationship', relationTo: 'books', required: true, index: true, admin: { components: { Cell: cell('BookCell') } } },
    { name: 'order', label: both('Order', 'Pesanan'), type: 'relationship', relationTo: 'orders', required: true, index: true },
    {
      name: 'status', label: both('Status', 'Status'),
      type: 'select',
      required: true,
      defaultValue: 'active',
      index: true,
      options: [
        { label: both('Active', 'Aktif'), value: 'active' },
        { label: both('Revoked', 'Dicabut'), value: 'revoked' },
      ],
      admin: { components: { Cell: cell('StatusCell') } },
    },
    { name: 'grantedAt', label: both('Granted', 'Diberikan'), type: 'date', required: true, admin: { date: { pickerAppearance: 'dayAndTime' }, components: { Cell: cell('DateTimeCell') } } },
    { name: 'revokedAt', label: both('Revoked', 'Dicabut'), type: 'date', admin: { date: { pickerAppearance: 'dayAndTime' } } },
    // The reader's own bookkeeping. Set only by the storefront for the signed-in owner of the book; it is kept
    // when access is revoked and the book is bought again.
    {
      name: 'shelf', label: both('Reading list', 'Daftar baca'),
      type: 'select',
      options: [
        { label: both('Want to read', 'Ingin dibaca'), value: 'want_to_read' },
        { label: both('Finished', 'Selesai dibaca'), value: 'finished' },
      ],
      admin: { readOnly: true },
    },
    { name: 'downloadedAt', label: both('Last download', 'Unduhan terakhir'), type: 'date', admin: { readOnly: true, date: { pickerAppearance: 'dayAndTime' } } },
  ],
}
