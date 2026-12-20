'use server'

import { randomBytes } from 'node:crypto'

import { revalidatePath } from 'next/cache'
import { notFound, redirect } from 'next/navigation'

import { getCurrentUser } from '@/lib/auth'
import { ORDER_NUMBER_PATTERN } from '@/lib/orders/constants'
import { startPayment } from '@/lib/payments'
import { getWebhookSecret } from '@/lib/payments/secret'
import { isSimulatorEnabled } from '@/lib/payments/providers'
import { SIGNATURE_HEADER, signBody } from '@/lib/payments/signature'
import { getPayload } from 'payload'
import config from '@payload-config'

/** "Pay now" on an order page. The amount comes from the stored order, not from the form. */
export async function startPaymentAction(formData: FormData): Promise<void> {
  const user = await getCurrentUser()
  if (!user) redirect('/login?next=/orders')

  const orderNumber = formData.get('orderNumber')
  if (typeof orderNumber !== 'string' || !ORDER_NUMBER_PATTERN.test(orderNumber)) redirect('/orders')

  const result = await startPayment(user, orderNumber)
  if (!result.ok) redirect(`/orders/${orderNumber}${result.reason === 'unavailable' ? '?payment=unavailable' : ''}`)
  redirect(result.redirectUrl)
}

const OUTCOMES = {
  succeed: 'payment.succeeded',
  fail: 'payment.failed',
  expire: 'payment.expired',
  refund: 'payment.refunded',
} as const

/**
 * The simulator's "gateway": the buttons on the fake payment page. It does what a real gateway does: it sends a
 * SIGNED webhook to our own public endpoint. It never touches the order itself.
 */
export async function simulatePaymentAction(formData: FormData): Promise<void> {
  if (!isSimulatorEnabled()) notFound()
  const reference = formData.get('reference')
  const outcome = formData.get('outcome')
  if (typeof reference !== 'string' || !/^sim_[0-9a-f]{24}$/.test(reference)) notFound()
  if (typeof outcome !== 'string' || !(outcome in OUTCOMES)) notFound()

  const payload = await getPayload({ config })
  const found = await payload.find({
    collection: 'payments',
    where: { and: [{ provider: { equals: 'simulator' } }, { reference: { equals: reference } }] },
    limit: 1,
    depth: 1,
    overrideAccess: true, // the simulator page is public by design; the reference is the secret
  })
  const payment = found.docs[0]
  if (!payment) notFound()
  const order = typeof payment.order === 'object' ? payment.order : null
  if (!order) notFound()

  const body = JSON.stringify({
    id: `evt_${randomBytes(12).toString('hex')}`,
    type: OUTCOMES[outcome as keyof typeof OUTCOMES],
    reference,
    amount: payment.amount,
    currency: payment.currency,
    occurredAt: new Date().toISOString(),
  })
  const base = (process.env.NEXT_PUBLIC_SERVER_URL || 'http://localhost:3000').replace(/\/$/, '')
  const response = await fetch(`${base}/webhooks/payments/simulator`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', [SIGNATURE_HEADER]: signBody(getWebhookSecret(), body) },
    body,
    cache: 'no-store',
  })
  if (!response.ok) throw new Error(`The webhook answered ${response.status}.`)

  revalidatePath('/', 'layout')
  redirect(outcome === 'refund' ? `/pay/simulator/${reference}` : `/orders/${order.orderNumber}?returned=1`)
}
