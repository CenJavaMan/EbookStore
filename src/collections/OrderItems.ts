import { APIError, type CollectionConfig, type Where } from 'payload'

import { hasRole } from '../access/index.ts'
import { both } from '../fields/admin-cells.ts'

/**
 * One line of an order. Title, authors and price are copied (snapshot) from the catalog when the order is
 * created, so later price or title changes never rewrite history. A book appears at most once per order,
 * because one purchase gives the buyer both formats.
 */
export const OrderItems: CollectionConfig = {
  slug: 'order-items',
  labels: { singular: both('Order line', 'Baris pesanan'), plural: both('Order lines', 'Baris pesanan') },
  admin: {
    group: both('Technical', 'Teknis'),
    useAsTitle: 'title',
    defaultColumns: ['title', 'order', 'unitAmount'],
  },
  indexes: [{ fields: ['order', 'book'], unique: true }],
  hooks: {
    beforeDelete: [
      () => {
        throw new APIError('Order lines cannot be deleted.', 400, null, true)
      },
    ],
  },
  access: {
    read: ({ req: { user } }): boolean | Where => {
      if (!user) return false
      return hasRole(user, 'superadmin', 'owner') ? true : { 'order.user': { equals: user.id } }
    },
    create: () => false,
    update: () => false,
    delete: () => false,
  },
  fields: [
    { name: 'order', label: both('Order', 'Pesanan'), type: 'relationship', relationTo: 'orders', required: true, index: true },
    { name: 'book', label: both('Book', 'Buku'), type: 'relationship', relationTo: 'books', required: true, index: true },
    { name: 'title', label: both('Title', 'Judul'), type: 'text', required: true },
    { name: 'authors', label: both('Authors', 'Penulis'), type: 'text', required: true },
    {
      name: 'unitAmount', label: both('Unit price', 'Harga satuan'),
      type: 'number',
      required: true,
      min: 0,
    },
  ],
}
