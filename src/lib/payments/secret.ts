import { DEV_WEBHOOK_SECRET } from './signature'

/** The shared secret that signs webhooks. Production must set its own; only development may use the public default. */
export function getWebhookSecret(): string {
  const secret = process.env.PAYMENT_WEBHOOK_SECRET?.trim()
  if (secret) {
    if (process.env.NODE_ENV === 'production' && secret.length < 32) throw new Error('PAYMENT_WEBHOOK_SECRET must be at least 32 characters.')
    return secret
  }
  if (process.env.NODE_ENV === 'production') throw new Error('PAYMENT_WEBHOOK_SECRET is not set.')
  return DEV_WEBHOOK_SECRET
}
