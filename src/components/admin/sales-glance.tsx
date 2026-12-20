import Link from 'next/link'
import type { ServerProps } from 'payload'

import { hasRole } from '@/access/index'
import { CURRENCIES, formatAmount } from '@/lib/currency'
import { getSalesReport } from '@/lib/reports'
import { resolvePeriod } from '@/lib/reports/period'

import { SalesStyles } from './sales-styles'

/** A small "last 30 days" summary above the collection list on the admin home page. */
export async function SalesGlance({ user, payload }: ServerProps) {
  if (!user || !hasRole(user, 'superadmin', 'owner')) return null
  const period = resolvePeriod({ period: '30d' })
  const report = await getSalesReport(payload, period)
  return (
    <div className="cs-sales" style={{ paddingBottom: '1.5rem' }}>
      <SalesStyles />
      <div className="cs-head">
        <div>
          <h2 style={{ margin: 0 }}>Last 30 days</h2>
          <p className="cs-muted">
            {report.funnel.paid} paid {report.funnel.paid === 1 ? 'order' : 'orders'} · {report.newBuyers} new {report.newBuyers === 1 ? 'customer' : 'customers'} · {report.openOrders} waiting for payment
          </p>
        </div>
        <Link className="cs-button" href="/admin/sales">
          Open the sales report
        </Link>
      </div>
      <div className="cs-cards">
        {CURRENCIES.map((currency) => {
          const totals = report.totals.find((t) => t.currency === currency)
          return (
            <div key={currency} className="cs-card cs-card--lead">
              <div className="cs-card__label">Net revenue {currency}</div>
              <div className="cs-card__value">{formatAmount(totals?.net ?? 0, currency)}</div>
              <div className="cs-muted">{totals?.orders ?? 0} orders</div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
