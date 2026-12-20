import type { Messages } from '@/lib/i18n/messages'
import type { OrderStatus } from '@/lib/orders/constants'
import { cn } from '@/lib/utils'

const STYLES: Record<OrderStatus, string> = {
  pending: 'bg-accent text-accent-foreground',
  paid: 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200',
  expired: 'bg-muted text-muted-foreground',
  cancelled: 'bg-muted text-muted-foreground',
  failed: 'bg-destructive/10 text-destructive',
  refunded: 'bg-secondary text-secondary-foreground',
}

export function OrderStatusBadge({ status, t }: { status: OrderStatus; t: Messages }) {
  return (
    <span className={cn('inline-flex h-6 items-center rounded-full px-2.5 text-xs font-medium', STYLES[status])}>
      {t.orderStatusNames[status]}
    </span>
  )
}
