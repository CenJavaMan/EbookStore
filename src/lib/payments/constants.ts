/** Payment rules shared by collections, webhook handling and tests. Plain values only. */
export const PAYMENT_STATUSES = ['pending', 'succeeded', 'failed', 'expired', 'refunded', 'late'] as const
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number]

/**
 * `late` = the gateway reported a successful payment after our order was already closed (expired or cancelled).
 * The order is NOT reopened and no access is granted: the owner has to refund it. It is stored so it is never lost.
 */
export const PAYMENT_TRANSITIONS: Record<PaymentStatus, readonly PaymentStatus[]> = {
  pending: ['succeeded', 'failed', 'expired', 'late'],
  succeeded: ['refunded'],
  failed: ['late'], // a "succeeded" after a "failed" is contradictory: keep it visible for review
  expired: ['late'], // money can still arrive for a payment we had already closed
  refunded: [],
  late: ['refunded'],
}

export const PAYMENT_EVENT_TYPES = ['payment.succeeded', 'payment.failed', 'payment.expired', 'payment.refunded'] as const
export type PaymentEventType = (typeof PAYMENT_EVENT_TYPES)[number]

export const isPaymentEventType = (value: unknown): value is PaymentEventType =>
  typeof value === 'string' && (PAYMENT_EVENT_TYPES as readonly string[]).includes(value)

/** Webhook bodies are tiny. Anything bigger is refused before it is parsed. */
export const MAX_WEBHOOK_BYTES = 32 * 1024
