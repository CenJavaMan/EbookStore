import { randomBytes } from 'node:crypto'

import { isCurrency } from '@/lib/currency'

import { isPaymentEventType } from './constants'
import { getWebhookSecret } from './secret'
import { SIGNATURE_HEADER, verifySignature } from './signature'
import type { ParsedWebhook, PaymentProvider } from './types'

/**
 * A stand-in for a real payment gateway, for demos and development. It behaves like one:
 * it hands out a payment reference and a hosted payment page, and reports the outcome later through a SIGNED
 * webhook. The signed webhook is the only thing that changes an order, exactly as it will be with a real provider.
 */
export const simulator: PaymentProvider = {
  name: 'simulator',

  async createPayment() {
    const reference = `sim_${randomBytes(12).toString('hex')}`
    return { reference, redirectUrl: `/pay/simulator/${reference}` }
  },

  parseWebhook(rawBody, headers): ParsedWebhook {
    if (!verifySignature(getWebhookSecret(), rawBody, headers.get(SIGNATURE_HEADER))) {
      return { ok: false, status: 401, error: 'Invalid signature.' }
    }
    let data: unknown
    try {
      data = JSON.parse(rawBody)
    } catch {
      return { ok: false, status: 400, error: 'Invalid JSON.' }
    }
    const e = data as Record<string, unknown> | null
    const valid =
      e !== null &&
      typeof e === 'object' &&
      typeof e.id === 'string' && /^[\w.-]{1,100}$/.test(e.id) &&
      isPaymentEventType(e.type) &&
      typeof e.reference === 'string' && /^[\w.-]{1,100}$/.test(e.reference) &&
      typeof e.amount === 'number' && Number.isInteger(e.amount) && e.amount >= 0 &&
      isCurrency(e.currency) &&
      typeof e.occurredAt === 'string' && !Number.isNaN(Date.parse(e.occurredAt))
    if (!valid) return { ok: false, status: 400, error: 'Invalid event.' }
    return { ok: true, event: { id: e.id as string, type: e.type as never, reference: e.reference as string, amount: e.amount as number, currency: e.currency as never, occurredAt: e.occurredAt as string } }
  },
}
