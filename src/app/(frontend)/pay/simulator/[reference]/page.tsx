import config from '@payload-config'
import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { getPayload } from 'payload'

import { simulatePaymentAction } from '@/actions/payment'
import { formatAmount } from '@/lib/currency'
import { getMessages } from '@/lib/i18n/server'
import { isSimulatorEnabled } from '@/lib/payments/providers'

export const metadata: Metadata = { title: 'Payment simulator', robots: { index: false, follow: false } }

const button = 'inline-flex h-11 items-center justify-center rounded-full px-6 text-sm font-medium outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/60'

/**
 * Stands in for the payment provider's own hosted page. Only reachable when the simulator is enabled
 * (development and the public demo). The reference in the address is long and random: it is the capability.
 */
export default async function SimulatorPage({ params }: PageProps<'/pay/simulator/[reference]'>) {
  if (!isSimulatorEnabled()) notFound()
  const [{ reference }, { t }] = await Promise.all([params, getMessages()])
  if (!/^sim_[0-9a-f]{24}$/.test(reference)) notFound()

  const payload = await getPayload({ config })
  const found = await payload.find({
    collection: 'payments',
    where: { and: [{ provider: { equals: 'simulator' } }, { reference: { equals: reference } }] },
    limit: 1,
    depth: 1,
    overrideAccess: true,
  })
  const payment = found.docs[0]
  const order = payment && typeof payment.order === 'object' ? payment.order : null
  if (!payment || !order) notFound()

  const canPay = payment.status === 'pending' && order.status === 'pending'
  const canRefund = payment.status === 'succeeded'

  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-6 py-6">
      <p role="note" className="rounded-lg bg-amber-100 px-4 py-2 text-center text-xs text-amber-950 dark:bg-amber-950 dark:text-amber-100">
        {t.simulatorNotice}
      </p>
      <div className="flex flex-col gap-1">
        <h1 className="text-3xl font-semibold tracking-tight">{t.simulatorTitle}</h1>
        <p className="text-sm text-muted-foreground">{t.orderTitle(order.orderNumber)}</p>
      </div>
      <div className="flex items-baseline justify-between rounded-xl border p-5">
        <span className="text-muted-foreground">{t.total}</span>
        <span className="text-2xl font-semibold tabular-nums">{formatAmount(payment.amount, payment.currency)}</span>
      </div>
      <p className="text-sm text-muted-foreground">
        {t.simulatorStatus}: <strong>{payment.status}</strong>
      </p>

      {canPay && (
        <div className="flex flex-col gap-3">
          {(
            [
              ['succeed', t.simulatorPay, `${button} bg-primary text-primary-foreground hover:bg-primary/85`],
              ['fail', t.simulatorFail, `${button} border hover:bg-muted`],
              ['expire', t.simulatorExpire, `${button} border hover:bg-muted`],
            ] as const
          ).map(([outcome, label, className]) => (
            <form key={outcome} action={simulatePaymentAction}>
              <input type="hidden" name="reference" value={reference} />
              <input type="hidden" name="outcome" value={outcome} />
              <button type="submit" className={`${className} w-full`}>
                {label}
              </button>
            </form>
          ))}
        </div>
      )}

      {canRefund && (
        <form action={simulatePaymentAction}>
          <input type="hidden" name="reference" value={reference} />
          <input type="hidden" name="outcome" value="refund" />
          <button type="submit" className={`${button} w-full border hover:bg-muted`}>
            {t.simulatorRefund}
          </button>
        </form>
      )}

      <Link href={`/orders/${order.orderNumber}?returned=1`} className="text-center text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground">
        {t.simulatorBack}
      </Link>
    </div>
  )
}
