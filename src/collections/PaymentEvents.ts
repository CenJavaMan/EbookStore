import { APIError, type CollectionConfig } from 'payload'

import { isStaff } from '../access/index.ts'

/**
 * Every webhook that passed signature checks, once. The unique index on (provider, eventId) is what makes
 * webhook handling idempotent: a replayed or retried event fails to insert and is acknowledged without being
 * applied again. The row is written in the same transaction as the change it caused.
 */
export const PaymentEvents: CollectionConfig = {
  slug: 'payment-events',
  admin: {
    group: 'Technical',
    description: 'Every verified message from the payment provider, kept once. Useful to find out what happened to a payment.',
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
    { name: 'provider', type: 'text', required: true },
    { name: 'eventId', type: 'text', required: true },
    { name: 'type', type: 'text', required: true },
    { name: 'reference', type: 'text', required: true, index: true },
    { name: 'order', type: 'relationship', relationTo: 'orders', index: true },
    { name: 'outcome', type: 'text', required: true, admin: { description: 'What the server did with the event.' } },
  ],
}
