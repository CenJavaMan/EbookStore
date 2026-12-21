/** Payment rules shared by collections, webhook handling and tests. Plain values only. */
export const PAYMENT_STATUSES = ['pending', 'succeeded', 'failed', 'expired'] as const
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number]

/**
 * The store's rule is simple: a successful payment gives access. So a payment we had already closed as failed or
 * expired can still turn into `succeeded` if the money arrives after all. `succeeded` is final.
 */
export const PAYMENT_TRANSITIONS: Record<PaymentStatus, readonly PaymentStatus[]> = {
  pending: ['succeeded', 'failed', 'expired'],
  succeeded: [],
  failed: ['succeeded'],
  expired: ['succeeded'],
}

export const PAYMENT_EVENT_TYPES = ['payment.succeeded', 'payment.failed', 'payment.expired'] as const
export type PaymentEventType = (typeof PAYMENT_EVENT_TYPES)[number]

export const isPaymentEventType = (value: unknown): value is PaymentEventType =>
  typeof value === 'string' && (PAYMENT_EVENT_TYPES as readonly string[]).includes(value)

/** Webhook bodies are tiny. Anything bigger is refused before it is parsed. */
export const MAX_WEBHOOK_BYTES = 32 * 1024
