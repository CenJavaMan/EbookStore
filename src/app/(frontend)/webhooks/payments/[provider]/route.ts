import { MAX_WEBHOOK_BYTES } from '@/lib/payments/constants'
import { applyPaymentEvent } from '@/lib/payments/process'
import { getProviderByName } from '@/lib/payments/providers'

const json = (body: unknown, status: number) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })

/**
 * POST /webhooks/payments/:provider
 *
 * The ONLY way a payment changes an order. The buyer's browser returning from the provider's page proves nothing
 * and grants nothing. The request is accepted only if its signature over the raw body checks out.
 *
 * Answers: 200 once the event is handled (including replays, which are acknowledged but not applied again),
 * 400/401 for malformed or unsigned requests, 413 for oversized bodies, 500 for our own failures (the provider retries).
 */
export async function POST(request: Request, { params }: RouteContext<'/webhooks/payments/[provider]'>) {
  const { provider: name } = await params
  const provider = getProviderByName(name)
  if (!provider) return json({ error: 'Not found.' }, 404)

  const declared = Number(request.headers.get('content-length') ?? 0)
  if (declared > MAX_WEBHOOK_BYTES) return json({ error: 'Payload too large.' }, 413)
  const raw = await request.text()
  if (Buffer.byteLength(raw) > MAX_WEBHOOK_BYTES) return json({ error: 'Payload too large.' }, 413)

  let parsed
  try {
    parsed = provider.parseWebhook(raw, request.headers)
  } catch (error) {
    console.error('Webhook configuration error:', error instanceof Error ? error.message : error)
    return json({ error: 'Webhook is not configured.' }, 500)
  }
  if (!parsed.ok) return json({ error: parsed.error }, parsed.status)

  try {
    const result = await applyPaymentEvent(provider.name, parsed.event)
    return json({ status: result.status }, 200)
  } catch (error) {
    console.error('Webhook processing failed:', error instanceof Error ? error.message : error)
    return json({ error: 'Could not process the event.' }, 500)
  }
}
