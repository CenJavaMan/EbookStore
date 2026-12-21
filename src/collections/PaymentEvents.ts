import { APIError, type CollectionConfig } from 'payload'

import { isStaff } from '../access/index.ts'
import { both } from '../fields/admin-cells.ts'

/**
 * Every webhook that passed signature checks, once. The unique index on (provider, eventId) is what makes
 * webhook handling idempotent: a replayed or retried event fails to insert and is acknowledged without being
 * applied again. The row is written in the same transaction as the change it caused.
 */
export const PaymentEvents: CollectionConfig = {
  slug: 'payment-events',
  labels: { singular: both('Payment event', 'Log pembayaran'), plural: both('Payment events', 'Log pembayaran') },
  admin: {
    group: both('Technical', 'Teknis'),
    useAsTitle: 'eventId',
    defaultColumns: ['eventId', 'type', 'reference', 'outcome', 'createdAt'],
  },
  indexes: [{ fields: ['provider', 'eventId'], unique: true }],
  access: {
    read: isStaff,
    create: () => false,
    update: () => false,
    delete: () => false,
  },
  hooks: {
    beforeDelete: [
      () => {
        throw new APIError('Payment events are an audit trail and cannot be deleted.', 400, null, true)
      },
    ],
  },
  fields: [
    { name: 'provider', label: both('Provider', 'Penyedia'), type: 'text', required: true },
    { name: 'eventId', label: both('Event ID', 'ID kejadian'), type: 'text', required: true },
    { name: 'type', label: both('Type', 'Jenis'), type: 'text', required: true },
    { name: 'reference', label: both('Reference', 'Referensi'), type: 'text', required: true, index: true },
    { name: 'order', label: both('Order', 'Pesanan'), type: 'relationship', relationTo: 'orders', index: true },
    { name: 'outcome', label: both('Outcome', 'Hasil'), type: 'text', required: true },
  ],
}
