import { APIError, type CollectionConfig } from 'payload'

import { isStaff } from '../access/index.ts'
import { CURRENCIES } from '../lib/currency.ts'
import { PAYMENT_STATUSES, PAYMENT_TRANSITIONS, type PaymentStatus } from '../lib/payments/constants.ts'
import { both, cell, timestampField } from '../fields/admin-cells.ts'

const isStatus = (value: unknown): value is PaymentStatus => typeof value === 'string' && (PAYMENT_STATUSES as readonly string[]).includes(value)

/**
 * One payment created at a provider for an order. The order's status is the source of truth for access; this
 * row records which provider reference belongs to the order and what the provider reported.
 * Closed to every API caller. Written only by server code (starting a payment, applying a verified webhook).
 */
export const Payments: CollectionConfig = {
  slug: 'payments',
  labels: { singular: both('Payment', 'Pembayaran'), plural: both('Payments', 'Pembayaran') },
  admin: {
    group: both('Sales', 'Penjualan'),
    useAsTitle: 'reference',
    defaultColumns: ['reference', 'order', 'status', 'amount', 'createdAt'],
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
    { name: 'order', label: both('Order', 'Pesanan'), type: 'relationship', relationTo: 'orders', required: true, index: true },
    { name: 'provider', label: both('Provider', 'Penyedia'), type: 'text', required: true },
    { name: 'reference', label: both('Reference', 'Referensi'), type: 'text', required: true },
    { name: 'redirectUrl', label: both('Payment page', 'Halaman bayar'), type: 'text' },
    { name: 'amount', label: both('Amount', 'Jumlah'), type: 'number', required: true, min: 0, admin: { components: { Cell: cell('MoneyCell') } } },
    timestampField('createdAt', both('Created', 'Dibuat')),
    { name: 'currency', label: both('Currency', 'Mata uang'), type: 'select', required: true, options: CURRENCIES.map((value) => ({ label: value, value })) },
    {
      name: 'status', label: both('Status', 'Status'),
      type: 'select',
      required: true,
      defaultValue: 'pending',
      index: true,
      options: PAYMENT_STATUSES.map((value) => ({ label: { pending: both('Waiting', 'Menunggu'), succeeded: both('Succeeded', 'Berhasil'), failed: both('Failed', 'Gagal'), expired: both('Expired', 'Kedaluwarsa') }[value], value })),
      admin: { components: { Cell: cell('StatusCell') } },
    },
  ],
}
