import { APIError, type CollectionConfig } from 'payload'

import { isStaff } from '../access/index.ts'
import { CURRENCIES } from '../lib/currency.ts'
import { PAYMENT_STATUSES, PAYMENT_TRANSITIONS, type PaymentStatus } from '../lib/payments/constants.ts'
import { cell, timestampField, titleCase } from '../fields/admin-cells.ts'

const isStatus = (value: unknown): value is PaymentStatus => typeof value === 'string' && (PAYMENT_STATUSES as readonly string[]).includes(value)

/**
 * One payment created at a provider for an order. The order's status is the source of truth for access; this
 * row records which provider reference belongs to the order and what the provider reported.
 * Closed to every API caller. Written only by server code (starting a payment, applying a verified webhook).
 */
export const Payments: CollectionConfig = {
  slug: 'payments',
  admin: {
    group: 'Sales',
    useAsTitle: 'reference',
    defaultColumns: ['reference', 'order', 'status', 'amount', 'createdAt'],
    description: 'Status "late" means money arrived after the order was closed. Refund it at the provider.',
  },
  indexes: [{ fields: ['provider', 'reference'], unique: true }],
  access: {
    read: isStaff,
    create: () => false,
    update: () => false,
    delete: () => false,
  },
  hooks: {
    beforeDelete: [
      () => {
        throw new APIError('Payments are financial records and cannot be deleted.', 400, null, true)
      },
    ],
    beforeChange: [
      ({ data, originalDoc, operation }) => {
        if (operation === 'create') {
          if (data.status && data.status !== 'pending') throw new APIError('A new payment must start as pending.', 400, null, true)
          return data
        }
        for (const key of ['order', 'provider', 'reference', 'amount', 'currency'] as const) {
          const incoming = key === 'order' && data.order && typeof data.order === 'object' ? data.order.id : data[key]
          const current = key === 'order' && originalDoc?.order && typeof originalDoc.order === 'object' ? originalDoc.order.id : originalDoc?.[key]
          if (key in data && String(incoming) !== String(current)) throw new APIError('Payment details cannot be changed.', 400, null, true)
        }
        if (data.status && data.status !== originalDoc?.status) {
          const from = originalDoc?.status
          if (!isStatus(data.status) || !isStatus(from) || !PAYMENT_TRANSITIONS[from].includes(data.status)) {
            throw new APIError(`A payment cannot go from "${from}" to "${data.status}".`, 400, null, true)
          }
        }
        return data
      },
    ],
  },
  fields: [
    { name: 'order', type: 'relationship', relationTo: 'orders', required: true, index: true },
    { name: 'provider', type: 'text', required: true },
    { name: 'reference', type: 'text', required: true, admin: { description: 'The provider\'s id for this payment.' } },
    { name: 'redirectUrl', type: 'text', admin: { description: 'Where the buyer pays. Kept so a second click opens the same payment.' } },
    { name: 'amount', type: 'number', required: true, min: 0, admin: { components: { Cell: cell('MoneyCell') } } },
    timestampField('createdAt', 'Created'),
    { name: 'currency', type: 'select', required: true, options: CURRENCIES.map((value) => ({ label: value, value })) },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'pending',
      index: true,
      options: PAYMENT_STATUSES.map((value) => ({ label: titleCase(value), value })),
      admin: { components: { Cell: cell('StatusCell') } },
    },
  ],
}
