import type { DefaultServerCellComponentProps } from 'payload'

import { formatAmount, isCurrency } from '@/lib/currency'
import { REPORT_TIME_ZONE } from '@/lib/reports/period'

import { adminText, localeOf } from './i18n'

/**
 * Table cells for the admin lists. They turn stored values (status codes, minor-unit amounts, ids, UTC
 * timestamps) into what the store owner actually reads. All are server components: no client JavaScript.
 */

type Tone = 'good' | 'warn' | 'bad' | 'muted'

const TONE: Record<string, Tone> = {
  paid: 'good',
  succeeded: 'good',
  active: 'good',
  published: 'good',
  finished: 'good',
  pending: 'warn',
  draft: 'warn',
  want_to_read: 'warn',
  failed: 'bad',
  expired: 'muted',
  cancelled: 'muted',
  revoked: 'muted',
}

/** A coloured pill for a status value. Shared with the home page and the sales view. */
export function StatusPill({ value, language }: { value: unknown; language?: string }) {
  const code = typeof value === 'string' ? value : ''
  const label = adminText(language).statuses[code] ?? (code ? code.charAt(0).toUpperCase() + code.slice(1) : '–')
  return <span className={`cs-pill cs-pill--${TONE[code] ?? 'muted'}`}>{label}</span>
}

export const StatusCell = ({ cellData, i18n }: DefaultServerCellComponentProps) => <StatusPill value={cellData} language={i18n.language} />

/** An amount stored in minor units, shown in the row's own currency (Rp 149.000, $9.99). */
export function MoneyCell({ cellData, rowData }: DefaultServerCellComponentProps) {
  const currency = rowData?.currency
  if (typeof cellData !== 'number' || !isCurrency(currency)) return <span>{cellData ?? '–'}</span>
  return <span className="cs-money">{formatAmount(cellData, currency)}</span>
}

/** Authors stored as a list, shown as "Helen Park, Mai Tran". */
export function ListCell({ cellData }: DefaultServerCellComponentProps) {
  const items = Array.isArray(cellData) ? cellData.filter((item): item is string => typeof item === 'string') : []
  return <span>{items.length ? items.join(', ') : '–'}</span>
}

/** Prices of a book: "Rp 149.000 · $9.99". */
export function PricesCell({ cellData }: DefaultServerCellComponentProps) {
  const prices = Array.isArray(cellData) ? (cellData as { currency?: unknown; amount?: unknown }[]) : []
  const parts = prices.flatMap((p) => (isCurrency(p.currency) && typeof p.amount === 'number' ? [formatAmount(p.amount, p.currency)] : []))
  return <span className="cs-money">{parts.length ? parts.join(' · ') : '–'}</span>
}

const idOf = (value: unknown): number | null => {
  if (typeof value === 'number') return value
  if (value && typeof value === 'object' && 'id' in value && typeof (value as { id: unknown }).id === 'number') return (value as { id: number }).id
  return null
}

/** The customer behind an order or library entry: their name, with the email underneath. */
export async function BuyerCell({ cellData, payload, i18n }: DefaultServerCellComponentProps) {
  const id = idOf(cellData)
  if (id === null) return <span>–</span>
  // Lists like this are only reachable by staff, who may see every account's name and email.
  const user = await payload.findByID({ collection: 'users', id, depth: 0, overrideAccess: true, select: { name: true, email: true } }).catch(() => null)
  if (!user) return <span>{adminText(i18n.language).deletedAccount}</span>
  return (
    <span>
      {user.name}
      <span className="cs-sub">{user.email}</span>
    </span>
  )
}

/** The book behind a library entry or order line, by title. */
export async function BookCell({ cellData, payload, i18n }: DefaultServerCellComponentProps) {
  const id = idOf(cellData)
  if (id === null) return <span>–</span>
  const book = await payload.findByID({ collection: 'books', id, depth: 0, overrideAccess: true, select: { title: true, authors: true } }).catch(() => null)
  if (!book) return <span>{adminText(i18n.language).removedBook}</span>
  return (
    <span>
      {book.title}
      <span className="cs-sub">{(book.authors ?? []).join(', ')}</span>
    </span>
  )
}

const DATE_OPTIONS: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: REPORT_TIME_ZONE }

/** "21 Dec 2026, 07:16 WIB" for a stored UTC time, in the admin's language. */
export const formatWib = (value: string | number | Date, language?: string): string => `${new Intl.DateTimeFormat(localeOf(language), DATE_OPTIONS).format(new Date(value))} WIB`

/** Stored times are UTC. The owner reads Jakarta time, so show that (and say so). */
export function DateTimeCell({ cellData, i18n }: DefaultServerCellComponentProps) {
  if (!cellData) return <span>–</span>
  const date = new Date(cellData as string | number)
  if (Number.isNaN(date.getTime())) return <span>–</span>
  return <span style={{ whiteSpace: 'nowrap' }}>{formatWib(date, i18n.language)}</span>
}
