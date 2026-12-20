import { getPayload } from 'payload'
import config from '@payload-config'

import { hasRole } from '@/access/index'
import { getCurrentUser } from '@/lib/auth'
import { toCsv } from '@/lib/reports/csv'
import { getSalesLines } from '@/lib/reports'
import { resolvePeriod } from '@/lib/reports/period'

/**
 * GET /reports/sales.csv?from=YYYY-MM-DD&to=YYYY-MM-DD (or ?period=7d|30d|90d|all)
 *
 * One row per book sold in the period, for the store's accountant. Staff only: anyone else gets the same 404
 * as a page that does not exist. Text cells that could be read as spreadsheet formulas are neutralised.
 */
export async function GET(request: Request) {
  const user = await getCurrentUser()
  if (!user || !hasRole(user, 'superadmin', 'owner')) return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } })

  const query = new URL(request.url).searchParams
  const period = resolvePeriod({ period: query.get('period') ?? undefined, from: query.get('from') ?? undefined, to: query.get('to') ?? undefined })
  const payload = await getPayload({ config })
  const { lines, truncated } = await getSalesLines(payload, period)

  const rows = [
    ['order_number', 'paid_at_utc', 'status', 'currency', 'book_id', 'book_title', 'unit_amount_minor_units'],
    ...lines.map((l) => [l.orderNumber, l.paidAt, l.status, l.currency, l.bookId, l.title, l.unitAmount]),
    ...(truncated ? [['# export stopped at the row limit: narrow the period']] : []),
  ]
  const name = `cookshelf-sales-${period.fromDay ?? 'all'}_${period.toDay}.csv`
  return new Response(toCsv(rows), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${name}"`,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}
