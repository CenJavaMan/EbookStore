import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'

import { OrderStatusBadge } from '@/components/store/order-status'
import { getCurrentUser } from '@/lib/auth'
import { formatAmount } from '@/lib/currency'
import { formatDateTime } from '@/lib/format'
import { getMessages } from '@/lib/i18n/server'
import { listOrdersForUser } from '@/lib/orders'

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getMessages()
  return { title: t.ordersTitle, robots: { index: false, follow: false } }
}

export default async function OrdersPage() {
  const [{ locale, t }, user] = await Promise.all([getMessages(), getCurrentUser()])
  if (!user) redirect('/login?next=/orders')
  const orders = await listOrdersForUser(user)

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 py-4">
      <h1 className="text-3xl font-semibold tracking-tight">{t.ordersTitle}</h1>
      {orders.length === 0 ? (
        <p className="rounded-lg border border-dashed p-10 text-center text-muted-foreground">{t.ordersEmpty}</p>
      ) : (
        <ul className="flex flex-col divide-y rounded-xl border">
          {orders.map(({ order, itemCount }) => (
            <li key={order.id}>
              <Link
                href={`/orders/${order.orderNumber}`}
                className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 p-4 outline-none transition-colors hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/60"
              >
                <div className="flex flex-col gap-0.5">
                  <span className="font-medium tabular-nums">{order.orderNumber}</span>
                  <span className="text-sm text-muted-foreground">
                    {t.orderPlaced} {formatDateTime(order.createdAt, locale)} · {t.orderItemsCount(itemCount)}
                  </span>
                </div>
                <div className="flex items-center gap-4">
                  <span className="font-medium tabular-nums">{formatAmount(order.total, order.currency)}</span>
                  <OrderStatusBadge status={order.status} t={t} />
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
