import { APIError, type CollectionConfig, type Where } from 'payload'

import { hasRole } from '../access/index.ts'

/**
 * One line of an order. Title, authors and price are copied (snapshot) from the catalog when the order is
 * created, so later price or title changes never rewrite history. A book appears at most once per order,
 * because one purchase gives the buyer both formats.
 */
export const OrderItems: CollectionConfig = {
  slug: 'order-items',
  admin: {
    group: 'Technical',
    description: 'The books on each order, with the title and price frozen at checkout. You normally read these inside the order.',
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
    { name: 'order', type: 'relationship', relationTo: 'orders', required: true, index: true },
    { name: 'book', type: 'relationship', relationTo: 'books', required: true, index: true },
    { name: 'title', type: 'text', required: true },
    { name: 'authors', type: 'text', required: true },
    {
      name: 'unitAmount',
      type: 'number',
      required: true,
      min: 0,
      admin: { description: 'In the currency of the order. IDR: whole rupiah. USD: cents.' },
    },
  ],
}
