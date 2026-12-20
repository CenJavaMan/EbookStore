import 'server-only'

import config from '@payload-config'
import { sql } from '@payloadcms/db-postgres'
import { commitTransaction, createLocalReq, getPayload, initTransaction, killTransaction, type Payload, type PayloadRequest } from 'payload'

import type { Payment } from '@/payload-types'

import type { PaymentEvent } from './types'

export type ProcessResult = { status: 'applied' | 'duplicate' | 'ignored'; detail: string }

type TransactionalDb = {
  execute: (args: { db: unknown; sql: unknown }) => Promise<unknown>
  sessions: Record<string, { db: unknown }>
}

/**
 * Serialises everything that touches one order. Two webhooks for the same order (say "succeeded" and "expired"
 * arriving together) queue up behind each other instead of both reading "pending". Released automatically when
 * the transaction ends.
 */
export async function lockOrder(payload: Payload, req: Partial<PayloadRequest>, orderId: number): Promise<void> {
  const db = payload.db as unknown as TransactionalDb
  const session = req.transactionID ? db.sessions[String(req.transactionID)] : undefined
  if (!session) return // no transaction (not expected): nothing to lock
  await db.execute({ db: session.db, sql: sql`select pg_advisory_xact_lock(hashtext(${`order:${orderId}`}))` })
}

const idOf = (value: number | { id: number }): number => (typeof value === 'object' ? value.id : value)

/**
 * Did the insert fail because this (provider, event id) already exists? Payload reports a unique-index clash as a
 * ValidationError whose details say "Value must be unique"; a raw driver error carries Postgres code 23505.
 */
const isDuplicate = (error: unknown): boolean => {
  const e = error as { message?: string; code?: string; data?: { errors?: { message?: string }[] }; cause?: { message?: string; code?: string } }
  const text = [e?.message, e?.code, e?.cause?.message, e?.cause?.code, ...(e?.data?.errors ?? []).map((item) => item.message)].join(' ')
  return /23505|must be unique|unique constraint|duplicate key/i.test(text)
}

/**
 * Applies ONE verified webhook event. Called only after the signature was checked.
 *
 * Everything below happens in one database transaction, under a lock on the order: the idempotency record,
 * the order status, the entitlements and the cart cleanup either all happen or none do.
 */
export async function applyPaymentEvent(providerName: string, event: PaymentEvent): Promise<ProcessResult> {
  const payload = await getPayload({ config })

  const found = await payload.find({
    collection: 'payments',
    where: { and: [{ provider: { equals: providerName } }, { reference: { equals: event.reference } }] },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  const payment = found.docs[0]

  const req = await createLocalReq({}, payload)
  const started = await initTransaction(req)
  try {
    const orderId = payment ? idOf(payment.order) : undefined
    if (orderId !== undefined) await lockOrder(payload, req, orderId)

    // Idempotency. The unique index rejects an event id we have already processed.
    let eventRow
    try {
      eventRow = await payload.create({
        collection: 'payment-events',
        data: { provider: providerName, eventId: event.id, type: event.type, reference: event.reference, order: orderId, outcome: 'received' },
        overrideAccess: true,
        req,
      })
    } catch (error) {
      if (isDuplicate(error)) {
        if (started) await killTransaction(req)
        return { status: 'duplicate', detail: 'This event was already processed.' }
      }
      throw error
    }

    const result = payment ? await decide(payload, req, payment, event) : { status: 'ignored' as const, detail: 'Unknown payment reference.' }
    await payload.update({ collection: 'payment-events', id: eventRow.id, data: { outcome: `${result.status}: ${result.detail}` }, overrideAccess: true, req })
    if (started) await commitTransaction(req)
    return result
  } catch (error) {
    if (started) await killTransaction(req)
    throw error
  }
}

async function decide(payload: Payload, req: Partial<PayloadRequest>, payment: Payment, event: PaymentEvent): Promise<ProcessResult> {
  const ignored = (detail: string): ProcessResult => ({ status: 'ignored', detail })
  const write = { overrideAccess: true, req } as const

  // The amount and currency we asked for must be what the provider reports. Anything else is not trusted.
  if (event.amount !== payment.amount || event.currency !== payment.currency) {
    payload.logger.error(`Payment ${payment.reference}: event ${event.id} reports ${event.amount} ${event.currency}, expected ${payment.amount} ${payment.currency}. Ignored.`)
    return ignored('Amount or currency does not match the payment.')
  }

  let order = await payload.findByID({ collection: 'orders', id: idOf(payment.order), depth: 0, ...write })

  switch (event.type) {
    case 'payment.succeeded': {
      if (order.status === 'paid') return ignored('The order is already paid.')
      // Already settled (succeeded, refunded or flagged late): a repeat with a new event id changes nothing.
      if (!['pending', 'expired', 'failed'].includes(payment.status)) return ignored(`The payment is already ${payment.status}.`)
      // An order whose deadline passed is closed even if nobody opened it since: the late payment must not reopen it.
      if (order.status === 'pending' && new Date(event.occurredAt).getTime() > new Date(order.expiresAt).getTime()) {
        order = await payload.update({ collection: 'orders', id: order.id, data: { status: 'expired' }, ...write })
      }
      if (order.status !== 'pending' || payment.status !== 'pending') {
        await payload.update({ collection: 'payments', id: payment.id, data: { status: 'late' }, ...write })
        payload.logger.error(`Payment ${payment.reference} succeeded for order ${order.orderNumber}, which is ${order.status}. Access NOT granted: refund it.`)
        return { status: 'applied', detail: `Needs review: payment received for a ${order.status} order. No access granted.` }
      }
      await payload.update({ collection: 'orders', id: order.id, data: { status: 'paid' }, ...write })
      await payload.update({ collection: 'payments', id: payment.id, data: { status: 'succeeded' }, ...write })
      await grantEntitlements(payload, req, order.id, idOf(order.user))
      return { status: 'applied', detail: 'Order paid and access granted.' }
    }

    case 'payment.failed':
    case 'payment.expired': {
      const next = event.type === 'payment.failed' ? 'failed' : 'expired'
      if (order.status !== 'pending' || payment.status !== 'pending') return ignored(`The order is ${order.status}; nothing to do.`)
      await payload.update({ collection: 'orders', id: order.id, data: { status: next }, ...write })
      await payload.update({ collection: 'payments', id: payment.id, data: { status: next }, ...write })
      return { status: 'applied', detail: `Order marked ${next}.` }
    }

    case 'payment.refunded': {
      if (payment.status !== 'succeeded' && payment.status !== 'late') return ignored('Only a received payment can be refunded.')
      if (order.status === 'paid') {
        await payload.update({ collection: 'orders', id: order.id, data: { status: 'refunded' }, ...write })
        await revokeEntitlements(payload, req, order.id)
      }
      await payload.update({ collection: 'payments', id: payment.id, data: { status: 'refunded' }, ...write })
      return { status: 'applied', detail: 'Payment refunded and access revoked.' }
    }
  }
}

/** One entitlement per (user, book). A book bought again after a refund reactivates the old row. */
async function grantEntitlements(payload: Payload, req: Partial<PayloadRequest>, orderId: number, userId: number): Promise<void> {
  const write = { overrideAccess: true, req } as const
  const items = await payload.find({ collection: 'order-items', where: { order: { equals: orderId } }, limit: 200, pagination: false, depth: 0, ...write })
  const bookIds = items.docs.map((item) => idOf(item.book))
  const now = new Date().toISOString()

  for (const bookId of bookIds) {
    const existing = await payload.find({
      collection: 'entitlements',
      where: { and: [{ user: { equals: userId } }, { book: { equals: bookId } }] },
      limit: 1,
      depth: 0,
      ...write,
    })
    const row = existing.docs[0]
    if (!row) {
      await payload.create({ collection: 'entitlements', data: { user: userId, book: bookId, order: orderId, status: 'active', grantedAt: now }, ...write })
    } else if (row.status === 'revoked') {
      await payload.update({ collection: 'entitlements', id: row.id, data: { status: 'active', order: orderId, grantedAt: now, revokedAt: null }, ...write })
    }
  }

  // The books are bought: take them out of the cart.
  if (bookIds.length) {
    await payload.delete({ collection: 'cart-items', where: { and: [{ user: { equals: userId } }, { book: { in: bookIds } }] }, ...write })
  }
}

async function revokeEntitlements(payload: Payload, req: Partial<PayloadRequest>, orderId: number): Promise<void> {
  await payload.update({
    collection: 'entitlements',
    where: { and: [{ order: { equals: orderId } }, { status: { equals: 'active' } }] },
    data: { status: 'revoked' },
    overrideAccess: true,
    req,
  })
}
