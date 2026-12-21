import { APIError, type CollectionConfig, type Where } from 'payload'

import { hasRole } from '../access/index.ts'
import { CURRENCIES } from '../lib/currency.ts'
import { canTransition, generateOrderNumber, isOrderStatus, ORDER_STATUSES } from '../lib/orders/constants.ts'
import { both, cell, timestampField } from '../fields/admin-cells.ts'

const refId = (value: unknown): string => {
  if (value && typeof value === 'object' && 'id' in value) return String((value as { id: unknown }).id)
  return String(value)
}

/**
 * One purchase by one buyer, in one currency. The total is computed on the server at checkout from the
 * catalog (see src/lib/orders) and is never taken from the client.
 *
 * Nobody creates, edits or deletes orders through the API or the admin panel: orders are financial
 * records. Only server code (checkout now, the payment webhook later) writes them, with access control
 * bypassed on purpose. The hooks below still apply to that code: the money fields cannot change, and the
 * status can only follow the state machine in lib/orders/constants.ts.
 */
export const Orders: CollectionConfig = {
  slug: 'orders',
  labels: { singular: both('Order', 'Pesanan'), plural: both('Orders', 'Pesanan') },
  admin: {
    group: both('Sales', 'Penjualan'),
    useAsTitle: 'orderNumber',
    defaultColumns: ['orderNumber', 'user', 'status', 'total', 'paidAt', 'createdAt'],
  },
  indexes: [{ fields: ['user', 'status'] }],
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
        throw new APIError('Orders are financial records and cannot be deleted. Cancel them instead.', 400, null, true)
      },
    ],
    beforeChange: [
      ({ data, originalDoc, operation }) => {
        if (operation === 'create') {
          if (data.status && data.status !== 'pending') throw new APIError('A new order must start as pending.', 400, null, true)
          return { ...data, status: 'pending', orderNumber: data.orderNumber || generateOrderNumber() }
        }

        // Updates: money, owner and number are frozen.
        const changed = (key: 'orderNumber' | 'currency' | 'total') => key in data && String(data[key]) !== String(originalDoc?.[key])
        if (changed('orderNumber') || changed('currency') || changed('total')) {
          throw new APIError('Order amounts and numbers cannot be changed.', 400, null, true)
        }
        if ('user' in data && refId(data.user) !== refId(originalDoc?.user)) {
          throw new APIError('An order cannot be moved to another account.', 400, null, true)
        }
        if ('expiresAt' in data && new Date(data.expiresAt).getTime() !== new Date(originalDoc?.expiresAt).getTime()) {
          throw new APIError('The expiry time cannot be changed.', 400, null, true)
        }

        if (data.status && data.status !== originalDoc?.status) {
          if (!isOrderStatus(data.status) || !canTransition(originalDoc?.status, data.status)) {
            throw new APIError(`An order cannot go from "${originalDoc?.status}" to "${data.status}".`, 400, null, true)
          }
          if (data.status === 'paid') return { ...data, paidAt: new Date().toISOString() }
        }
        return data
      },
    ],
  },
  fields: [
    { name: 'orderNumber', label: both('Order number', 'Nomor pesanan'), type: 'text', required: true, unique: true, index: true, admin: { readOnly: true } },
    { name: 'user', label: both('Customer', 'Pelanggan'), type: 'relationship', relationTo: 'users', required: true, index: true, admin: { readOnly: true, components: { Cell: cell('BuyerCell') } } },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'pending',
      index: true,
      options: ORDER_STATUSES.map((value) => ({ label: { pending: both('Waiting for payment', 'Menunggu pembayaran'), paid: both('Paid', 'Lunas'), expired: both('Expired', 'Kedaluwarsa'), cancelled: both('Cancelled', 'Dibatalkan'), failed: both('Failed', 'Gagal') }[value], value })),
      admin: { readOnly: true, components: { Cell: cell('StatusCell') } },
    },
    { name: 'currency', label: both('Currency', 'Mata uang'), type: 'select', required: true, options: CURRENCIES.map((value) => ({ label: value, value })), admin: { readOnly: true } },
    {
      name: 'total', label: both('Total', 'Total'),
      type: 'number',
      required: true,
      min: 0,
      admin: { readOnly: true, components: { Cell: cell('MoneyCell') } },
      validate: (value: unknown) => (typeof value === 'number' && Number.isInteger(value) && value >= 0 ? true : 'Total must be a whole number of 0 or more.'),
    },
    { name: 'expiresAt', label: both('Expires', 'Kedaluwarsa'), type: 'date', required: true, index: true, admin: { readOnly: true, date: { pickerAppearance: 'dayAndTime' } } },
    { name: 'paidAt', label: both('Paid', 'Dibayar'), type: 'date', admin: { readOnly: true, date: { pickerAppearance: 'dayAndTime' }, components: { Cell: cell('DateTimeCell') } } },
    timestampField('createdAt', both('Placed', 'Dibuat')),
    { name: 'items', label: both('Items', 'Isi pesanan'), type: 'join', collection: 'order-items', on: 'order', admin: { defaultColumns: ['title', 'unitAmount'] } },
  ],
}
