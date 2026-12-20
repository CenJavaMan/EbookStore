import type { Currency } from '@/lib/currency'

import type { PaymentEventType } from './constants'

/** What every provider is translated into. The rest of the app never sees a gateway's own format. */
export type PaymentEvent = {
  /** Unique per provider. Replays of the same id are applied once. */
  id: string
  type: PaymentEventType
  /** The provider's id for the payment we created. */
  reference: string
  amount: number
  currency: Currency
  occurredAt: string
}

export type ParsedWebhook = { ok: true; event: PaymentEvent } | { ok: false; status: 400 | 401; error: string }

export type CreatePaymentInput = {
  orderNumber: string
  /** Integer in the order's display unit (IDR rupiah, USD cents). */
  amount: number
  currency: Currency
  expiresAt: string
  description: string
}

export interface PaymentProvider {
  readonly name: string
  /** Creates the payment at the gateway. `redirectUrl` is where the buyer goes to pay. */
  createPayment(input: CreatePaymentInput): Promise<{ reference: string; redirectUrl: string }>
  /** Checks the signature on the RAW body and turns the payload into a PaymentEvent. Never trusts anything unsigned. */
  parseWebhook(rawBody: string, headers: Headers): ParsedWebhook
}
