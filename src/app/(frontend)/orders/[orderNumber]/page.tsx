import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'

import { cancelOrderAction } from '@/actions/checkout'
import { startPaymentAction } from '@/actions/payment'
import { OrderStatusBadge } from '@/components/store/order-status'
import { getCurrentUser } from '@/lib/auth'
import { formatAmount } from '@/lib/currency'
import { formatDateTime } from '@/lib/format'
import { getMessages } from '@/lib/i18n/server'
import { getOrderForUser } from '@/lib/orders'

export async function generateMetadata({ params }: PageProps<'/orders/[orderNumber]'>): Promise<Metadata> {
  const [{ t }, { orderNumber }] = await Promise.all([getMessages(), params])
  return { title: t.orderTitle(orderNumber), robots: { index: false, follow: false } }
}

export default async function OrderPage({ params, searchParams }: PageProps<'/orders/[orderNumber]'>) {
  const [{ locale, t }, user, { orderNumber }, query] = await Promise.all([getMessages(), getCurrentUser(), params, searchParams])
  if (!user) redirect(`/login?next=/orders/${encodeURIComponent(orderNumber)}`)

  const found = await getOrderForUser(user, orderNumber)
  if (!found) notFound()
  const { order, items } = found

  const note = order.status === 'pending' ? t.payBefore(formatDateTime(order.expiresAt, locale)) : t.orderNotes[order.status]

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 py-4">
      <Link href="/orders" className="w-fit text-sm text-muted-foreground hover:text-foreground">
        &larr; {t.backToOrders}
      </Link>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-3xl font-semibold tracking-tight">{t.orderTitle(order.orderNumber)}</h1>
          <p className="text-sm text-muted-foreground">
            {t.orderPlaced} {formatDateTime(order.createdAt, locale)}
          </p>
        </div>
        <OrderStatusBadge status={order.status} t={t} />
      </div>

      <p className="rounded-lg bg-secondary px-4 py-3 text-sm text-secondary-foreground">{note}</p>
      {order.status === 'paid' && (
        <Link
          href="/library"
          className="inline-flex h-11 w-fit items-center rounded-full bg-primary px-7 text-sm font-medium text-primary-foreground outline-none transition-colors hover:bg-primary/85 focus-visible:ring-3 focus-visible:ring-ring/60"
        >
          {t.goToLibrary}
        </Link>
      )}
      {order.status === 'pending' && query.returned && (
        <p role="status" className="rounded-lg border px-4 py-3 text-sm text-muted-foreground">
          {t.paymentProcessing}
        </p>
      )}
      {query.payment === 'unavailable' && (
        <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {t.paymentUnavailable}
        </p>
      )}

      <ul className="flex flex-col divide-y rounded-xl border">
        {items.map((item) => (
          <li key={item.id} className="flex items-start justify-between gap-4 p-4">
            <div className="flex min-w-0 flex-col gap-0.5">
              <span className="font-medium leading-snug">{item.title}</span>
              <span className="text-sm text-muted-foreground">{item.authors}</span>
            </div>
            <span className="shrink-0 font-medium tabular-nums">{formatAmount(item.unitAmount, order.currency)}</span>
          </li>
        ))}
        <li className="flex items-baseline justify-between p-4">
          <span className="text-muted-foreground">{t.total}</span>
          <span className="text-2xl font-semibold tabular-nums">{formatAmount(order.total, order.currency)}</span>
        </li>
      </ul>

      {order.status === 'pending' && (
        <div className="flex flex-col gap-3">
          <form action={startPaymentAction}>
            <input type="hidden" name="orderNumber" value={order.orderNumber} />
            <button
              type="submit"
              className="inline-flex h-11 items-center rounded-full bg-primary px-7 text-sm font-medium text-primary-foreground outline-none transition-colors hover:bg-primary/85 focus-visible:ring-3 focus-visible:ring-ring/60"
            >
              {t.payNow}
            </button>
          </form>
          <form action={cancelOrderAction}>
            <input type="hidden" name="orderNumber" value={order.orderNumber} />
            <button
              type="submit"
              className="inline-flex h-10 items-center rounded-full border px-5 text-sm font-medium outline-none transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/60"
            >
              {t.cancelOrder}
            </button>
          </form>
        </div>
      )}
    </div>
  )
}
