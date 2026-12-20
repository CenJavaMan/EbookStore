import 'server-only'

import config from '@payload-config'
import { commitTransaction, createLocalReq, getPayload, initTransaction, killTransaction } from 'payload'

import { getOrderForUser } from '@/lib/orders'
import type { User } from '@/payload-types'

import { getActiveProvider } from './providers'
import { lockOrder } from './process'

export type StartPaymentResult = { ok: true; redirectUrl: string } | { ok: false; reason: 'not-found' | 'not-pending' | 'unavailable' }

/**
 * "Pay now". The amount sent to the provider is the stored order total, never anything from the browser.
 * Clicking twice, or opening a second tab, returns the SAME payment: one order never has two live payments,
 * because the provider could charge both.
 */
export async function startPayment(user: User, orderNumber: string): Promise<StartPaymentResult> {
  const provider = getActiveProvider()
  if (!provider) return { ok: false, reason: 'unavailable' }

  const found = await getOrderForUser(user, orderNumber) // also expires overdue orders
  if (!found) return { ok: false, reason: 'not-found' }
  const { order } = found
  if (order.status !== 'pending') return { ok: false, reason: 'not-pending' }

  const payload = await getPayload({ config })
  const req = await createLocalReq({}, payload)
  const started = await initTransaction(req)
  try {
    await lockOrder(payload, req, order.id)
    const existing = await payload.find({
      collection: 'payments',
      where: { and: [{ order: { equals: order.id } }, { status: { equals: 'pending' } }] },
      limit: 1,
      depth: 0,
      overrideAccess: true,
      req,
    })
    const current = existing.docs[0]
    if (current?.redirectUrl) {
      if (started) await commitTransaction(req)
      return { ok: true, redirectUrl: current.redirectUrl }
    }

    const created = await provider.createPayment({
      orderNumber: order.orderNumber,
      amount: order.total,
      currency: order.currency,
      expiresAt: order.expiresAt,
      description: `Order ${order.orderNumber}`,
    })
    await payload.create({
      collection: 'payments',
      data: { order: order.id, provider: provider.name, reference: created.reference, redirectUrl: created.redirectUrl, amount: order.total, currency: order.currency, status: 'pending' },
      overrideAccess: true,
      req,
    })
    if (started) await commitTransaction(req)
    return { ok: true, redirectUrl: created.redirectUrl }
  } catch (error) {
    if (started) await killTransaction(req)
    throw error
  }
}
