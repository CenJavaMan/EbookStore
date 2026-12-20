import { createHmac, timingSafeEqual } from 'node:crypto'

/**
 * Webhook signing, modelled on what real gateways do: the sender signs "<timestamp>.<raw body>" with a shared
 * secret (HMAC-SHA256). The receiver recomputes it over the RAW body, compares in constant time, and rejects
 * old timestamps so a captured request cannot be replayed later.
 *
 * Header format:  t=<unix seconds>,v1=<hex hmac>
 */
export const SIGNATURE_HEADER = 'x-webhook-signature'
export const SIGNATURE_TOLERANCE_SECONDS = 5 * 60

/** Public development default. Production refuses to start payments without PAYMENT_WEBHOOK_SECRET. */
export const DEV_WEBHOOK_SECRET = 'dev-only-payment-webhook-secret-not-for-production'

const mac = (secret: string, timestamp: number, body: string) => createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex')

export function signBody(secret: string, body: string, timestamp = Math.floor(Date.now() / 1000)): string {
  return `t=${timestamp},v1=${mac(secret, timestamp, body)}`
}

export function verifySignature(secret: string, body: string, header: string | null, nowMs = Date.now()): boolean {
  if (!header) return false
  const parts = Object.fromEntries(header.split(',').map((part) => part.trim().split('=') as [string, string]))
  const timestamp = Number(parts.t)
  const given = parts.v1
  if (!Number.isInteger(timestamp) || typeof given !== 'string' || !/^[0-9a-f]{64}$/.test(given)) return false
  if (Math.abs(nowMs / 1000 - timestamp) > SIGNATURE_TOLERANCE_SECONDS) return false
  return timingSafeEqual(Buffer.from(given, 'hex'), Buffer.from(mac(secret, timestamp, body), 'hex'))
}
