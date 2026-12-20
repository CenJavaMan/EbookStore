/**
 * Report periods. The owner thinks in Jakarta days, so every period starts and ends at midnight WIB (UTC+7, no
 * daylight saving). Pure functions with no framework imports, so the tests can load this file directly.
 */
export const REPORT_TIME_ZONE = 'Asia/Jakarta'
const OFFSET_MS = 7 * 60 * 60 * 1000
const DAY_MS = 24 * 60 * 60 * 1000
const MAX_CUSTOM_DAYS = 800

export const PRESETS = ['7d', '30d', '90d', 'all'] as const
export type PeriodKey = (typeof PRESETS)[number] | 'custom'

export type Period = {
  key: PeriodKey
  /** First day (YYYY-MM-DD, Jakarta), or null for "all time". */
  fromDay: string | null
  /** Last day included (YYYY-MM-DD, Jakarta). */
  toDay: string
  /** Start instant, inclusive (null = all time). */
  from: Date | null
  /** End instant, exclusive: midnight after `toDay`. */
  to: Date
  /** Number of days in the period (null = all time). */
  days: number | null
}

const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/

/** "2026-12-20" for the Jakarta calendar day that contains `instant`. */
export const dayOf = (instant: Date): string => new Date(instant.getTime() + OFFSET_MS).toISOString().slice(0, 10)

/** Midnight WIB at the start of this day, as an instant. */
export const startOfDay = (day: string): Date => new Date(`${day}T00:00:00+07:00`)

export const addDays = (day: string, count: number): string => new Date(Date.parse(`${day}T00:00:00Z`) + count * DAY_MS).toISOString().slice(0, 10)

/** Strict calendar check: "2026-02-30" is refused. */
export const isValidDay = (value: unknown): value is string => {
  if (typeof value !== 'string' || !DAY_PATTERN.test(value)) return false
  const parsed = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
}

const daysBetween = (fromDay: string, toDay: string): number => Math.round((Date.parse(`${toDay}T00:00:00Z`) - Date.parse(`${fromDay}T00:00:00Z`)) / DAY_MS) + 1

function build(key: PeriodKey, fromDay: string | null, toDay: string): Period {
  return {
    key,
    fromDay,
    toDay,
    from: fromDay ? startOfDay(fromDay) : null,
    to: startOfDay(addDays(toDay, 1)),
    days: fromDay ? daysBetween(fromDay, toDay) : null,
  }
}

/**
 * Turns the query string into a period. Anything unexpected falls back to the last 30 days rather than failing:
 * unknown presets, malformed or impossible dates, a start after the end, or a span over 800 days.
 */
export function resolvePeriod(params: { period?: string | string[]; from?: string | string[]; to?: string | string[] }, now: Date = new Date()): Period {
  const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value)
  const today = dayOf(now)
  const preset = one(params.period)
  const from = one(params.from)
  const to = one(params.to)

  if (isValidDay(from) && isValidDay(to) && from <= to && daysBetween(from, to) <= MAX_CUSTOM_DAYS) return build('custom', from, to)
  if (preset === 'all') return build('all', null, today)
  const length = preset === '7d' ? 7 : preset === '90d' ? 90 : 30
  return build(preset === '7d' || preset === '90d' ? preset : '30d', addDays(today, -(length - 1)), today)
}
