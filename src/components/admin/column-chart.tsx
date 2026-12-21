'use client'

import { useTranslation } from '@payloadcms/ui'
import React, { useState } from 'react'

import { adminText, localeOf } from './i18n'

export type ChartFormat = 'IDR' | 'USD' | 'count'
export type ColumnSeries = { name: string; color: string }
/** One column: `label` is the full name (tooltip, table), `short` goes under the axis, one value per series. */
export type ColumnDatum = { label: string; short: string; values: number[] }

type Props = { title: string; series: ColumnSeries[]; data: ColumnDatum[]; format: ChartFormat }

/** IDR amounts are whole rupiah, USD amounts are cents (see lib/currency). */
const full = (value: number, format: ChartFormat, locale: string) =>
  format === 'count'
    ? new Intl.NumberFormat(locale).format(value)
    : format === 'IDR'
      ? `Rp ${new Intl.NumberFormat('id-ID').format(value)}`
      : new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(value / 100)

const compact = (value: number, format: ChartFormat, locale: string) => {
  const amount = format === 'USD' ? value / 100 : value
  const text = new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 }).format(amount)
  return format === 'IDR' && value !== 0 ? `Rp ${text}` : format === 'USD' && value !== 0 ? `$${text}` : text
}

/** Round, evenly spaced axis ticks covering `max`. Counts never get fractional ticks. */
function ticksFor(max: number, format: ChartFormat): number[] {
  const unit = format === 'USD' ? 100 : 1 // think in dollars for USD
  const target = Math.max(max / unit, 1) / 3
  const power = 10 ** Math.floor(Math.log10(target))
  let step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((m) => m >= target) ?? 10 * power
  if (format === 'count') step = Math.max(1, Math.ceil(step))
  const count = Math.max(1, Math.ceil(max / unit / step))
  return Array.from({ length: count + 1 }, (_, i) => i * step * unit)
}

/**
 * Vertical bars for values over time or over ordered slots, stacked when there are several series. Hover (or
 * focus the chart and use the arrow keys) to read a column; the data table gives the same numbers as a table.
 */
export function ColumnChart({ title, series, data, format }: Props) {
  const { i18n } = useTranslation()
  const t = adminText(i18n.language)
  const locale = localeOf(i18n.language)
  const [active, setActive] = useState<number | null>(null)
  const totals = data.map((d) => d.values.reduce((sum, v) => sum + v, 0))
  const max = Math.max(0, ...totals)
  const ticks = ticksFor(max, format)
  const top = ticks[ticks.length - 1]
  const every = Math.max(1, Math.ceil(data.length / 7))
  const current = active === null ? null : data[active]

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
    event.preventDefault()
    setActive((i) => Math.min(data.length - 1, Math.max(0, (i ?? data.length) + (event.key === 'ArrowLeft' ? -1 : 1))))
  }

  return (
    <div className="cs-col">
      {series.length > 1 && (
        <ul className="cs-legend">
          {series.map((s) => (
            <li key={s.name}>
              <span style={{ background: s.color }} aria-hidden />
              {s.name}
            </li>
          ))}
        </ul>
      )}
      <div className="cs-col__frame">
        <div className="cs-col__yaxis" aria-hidden>
          {ticks.map((tick) => (
            <span key={tick} style={{ bottom: `${(tick / top) * 100}%` }}>
              {compact(tick, format, locale)}
            </span>
          ))}
        </div>
        <div
          className="cs-col__plot"
          role="img"
          aria-label={t.chartKeys(title)}
          tabIndex={0}
          onKeyDown={onKeyDown}
          onBlur={() => setActive(null)}
          onMouseLeave={() => setActive(null)}
        >
          {ticks.map((tick) => (
            <span key={tick} className="cs-col__grid" style={{ bottom: `${(tick / top) * 100}%` }} aria-hidden />
          ))}
          <div className="cs-col__slots">
            {data.map((d, i) => (
              <div key={d.label} className={`cs-col__slot${active === i ? ' is-active' : ''}`} onMouseEnter={() => setActive(i)}>
                {totals[i] > 0 && (
                  <div className="cs-col__stack" style={{ height: `${(totals[i] / top) * 100}%` }}>
                    {d.values.map((value, s) => (value > 0 ? <span key={series[s].name} style={{ flexGrow: value, background: series[s].color }} /> : null))}
                  </div>
                )}
              </div>
            ))}
          </div>
          {current && active !== null && (
            <div className="cs-tip" role="status" style={{ left: `${((active + 0.5) / data.length) * 100}%`, transform: `translateX(-${((active + 0.5) / data.length) * 100}%)` }}>
              <span className="cs-tip__title">{current.label}</span>
              {series.map((s, index) => (
                <span key={s.name} className="cs-tip__row">
                  <span className="cs-tip__key" style={{ background: s.color }} aria-hidden />
                  <strong>{full(current.values[index], format, locale)}</strong>
                  <span>{s.name}</span>
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
      <div className="cs-col__x" aria-hidden>
        {data.map((d, i) => (
          <span key={d.label}>{i % every === 0 ? <b>{d.short}</b> : null}</span>
        ))}
      </div>
      <details className="cs-data">
        <summary>{t.showData}</summary>
        <table className="cs-table">
          <thead>
            <tr>
              <th scope="col">{t.periodColumn}</th>
              {series.map((s) => (
                <th key={s.name} scope="col" className="num">
                  {s.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.map((d, i) =>
              totals[i] > 0 ? (
                <tr key={d.label}>
                  <td>{d.label}</td>
                  {d.values.map((value, s) => (
                    <td key={series[s].name} className="num">
                      {full(value, format, locale)}
                    </td>
                  ))}
                </tr>
              ) : null,
            )}
          </tbody>
        </table>
        {totals.every((v) => v === 0) && <p className="cs-muted">{t.nothingInPeriod}</p>}
      </details>
    </div>
  )
}
