import { APIError, type CollectionConfig } from 'payload'

import { hasRole } from '../access/index.ts'
import type { Role } from '../access/roles.ts'
import { MAX_CART_ITEMS } from '../lib/cart/limits.ts'
import { both } from '../fields/admin-cells.ts'

/**
 * One row per (user, book) in a logged-in buyer's cart. Guests keep their cart in a
 * cookie until they log in (see src/lib/cart). A row stores no price: totals are always
 * computed from the book's current price when the cart is shown or an order is created.
 *
 * Why a collection instead of an array field on users: add and remove are single
 * inserts and deletes, so two tabs can never overwrite each other's changes, and the
 * unique index makes "already in cart" impossible to violate even under concurrency.
 */
export const CartItems: CollectionConfig = {
  slug: 'cart-items',
  labels: { singular: both('Cart item', 'Isi keranjang'), plural: both('Carts', 'Keranjang') },
  admin: {
    group: both('Sales', 'Penjualan'),
    defaultColumns: ['user', 'book', 'createdAt'],
    // Carts are private. Only a superadmin has any reason to look at them.
    hidden: ({ user }) => !hasRole(user as { role?: Role | null } | undefined, 'superadmin'),
  },
  indexes: [{ fields: ['user', 'book'], unique: true }],
  access: {
    read: ({ req: { user } }) => {
      if (!user) return false
      return hasRole(user, 'superadmin') ? true : { user: { equals: user.id } }
    },
    create: ({ req: { user } }) => Boolean(user),
    update: () => false, // rows are added and removed, never edited
    delete: ({ req: { user } }) => {
      if (!user) return false
      return hasRole(user, 'superadmin') ? true : { user: { equals: user.id } }
    },
  },
  hooks: {
    beforeValidate: [
      async ({ data, operation, req }) => {
        if (operation !== 'create' || !data) return data
        const user = req.user
        if (!user) throw new APIError('You must be logged in.', 401, null, true)

        // A cart row always belongs to the person creating it. Only a superadmin may name another user.
        const owner = hasRole(user, 'superadmin') && data.user ? data.user : user.id
        const bookId = typeof data.book === 'object' && data.book ? (data.book as { id: number }).id : data.book
        if (bookId === undefined || bookId === null || bookId === '') return { ...data, user: owner }

        // Only books that can be sold right now may be added, for everyone including staff.
        const book = await req.payload
          .findByID({ collection: 'books', id: bookId as number, depth: 0, overrideAccess: true, req })
          .catch(() => null)
        if (!book || book.status !== 'published') {
          throw new APIError('This book is not available.', 400, null, true)
        }

        const existing = await req.payload.count({
          collection: 'cart-items',
          where: { and: [{ user: { equals: owner } }, { book: { equals: bookId } }] },
          overrideAccess: true,
          req,
        })
        if (existing.totalDocs > 0) throw new APIError('This book is already in the cart.', 400, null, true)

        const total = await req.payload.count({
          collection: 'cart-items',
          where: { user: { equals: owner } },
          overrideAccess: true,
          req,
        })
        if (total.totalDocs >= MAX_CART_ITEMS) {
          throw new APIError(`A cart can hold at most ${MAX_CART_ITEMS} books.`, 400, null, true)
        }
        return { ...data, user: owner }
      },
    ],
  },
  fields: [
    { name: 'user', label: both('Customer', 'Pelanggan'), type: 'relationship', relationTo: 'users', required: true, index: true },
    { name: 'book', label: both('Book', 'Buku'), type: 'relationship', relationTo: 'books', required: true, index: true },
  ],
}
