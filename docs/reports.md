# Sales dashboard and reports

For the store owner and administrators, inside the admin panel (buyers cannot open the panel).

- **Admin home**: a "Last 30 days" summary (net revenue per currency, paid orders, new customers, orders waiting for payment).
- **Admin menu, "Sales report"** (`/admin/sales`): the full report.
- **Download CSV** on that page (`/reports/sales.csv`): one row per book sold, for your accountant.

## What the numbers mean

| Rule | Why |
| --- | --- |
| A sale is an order that was **paid** (status paid, or refunded later). It is counted on the day it was **paid**. | The same day the money arrived, not when the cart was started. |
| **IDR and USD are never added together.** Each currency has its own section. | We do no exchange-rate conversion anywhere (see the currency decision). |
| **Gross** = all paid orders, **Refunded** = those refunded later, **Net** = gross minus refunded. | Refunds stay visible instead of silently disappearing. |
| **Books sold** and **Best sellers** count only orders that are still paid. | A refunded sale is not a sale. |
| **Average order** = net revenue / orders not refunded. | |
| **Checkout conversion** = orders placed in the period that were paid / orders placed in the period. | Orders still waiting count as not (yet) paid. |
| Days are **Jakarta days** (WIB, UTC+7). | The owner thinks in local days; the server runs in UTC. |
| Amounts are in the minor unit exactly as stored (rupiah, cents). | |

Periods: last 7 / 30 / 90 days, all time, or a custom range (from and to, both days included). Anything invalid
(unknown preset, an impossible date such as 2026-02-30, start after end, more than 800 days) falls back to the
last 30 days instead of failing. The chart is per day up to about three months and per month beyond that.

## How it is built

- `src/lib/reports/period.ts`: period rules (pure, unit tested).
- `src/lib/reports/index.ts`: parameterised SQL aggregates (`count`, `sum`, `group by`) run in the database, so
  the page stays fast with many orders. No order data is paged through in JavaScript.
- `src/components/admin/*`: the Payload admin view (`admin.components.views.sales`), the menu link and the home
  summary. The chart is plain SVG rendered on the server (no chart library). Styles use Payload's own CSS variables,
  so the admin's light and dark themes both work.
- `src/app/(frontend)/reports/sales.csv/route.ts`: the CSV.

## Security

- Only `owner` and `superadmin` get data. The admin view re-checks the role itself, and the CSV route answers
  **404** to guests and buyers (same as a page that does not exist).
- Query values are validated as dates or fixed presets; SQL values are bound parameters, never string-built.
- CSV export is capped at 50,000 rows and says so in the file when it stops.
- **Formula injection**: a book called `=HYPERLINK(...)` would run as a formula when the CSV is opened in Excel or
  Sheets. Text cells starting with `= + - @`, a tab or a carriage return get a leading apostrophe. Numbers are not touched.
- The CSV has no customer names or emails (order number, time, status, currency, book, amount only).
- `/reports` is disallowed in `robots.txt` and the response is `Cache-Control: no-store`.

## Not included yet

Refund time (refunds are reported in the period of the original payment, because the refund moment is not stored as
its own field), tax, payout fees from the gateway, per-category or per-customer reports. Say what you need.

## Tests

`npm test -- reports` (48 checks): period and day-boundary rules, CSV escaping, and a real purchase scenario
(IDR and USD orders, a refund, an unpaid order and an order from 40 days ago) checked against the page and the CSV:
figures per currency, best sellers, periods, bad input, access for guests, buyers, owner and superadmin, formula
injection, and agreement between the CSV and the database.
