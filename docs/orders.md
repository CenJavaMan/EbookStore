# Orders and checkout

How a cart becomes an order, and which rules protect the money. Payment itself (the gateway, the
webhook, granting access after a verified payment) is the next step and is not part of this document yet.

## Rules decided by the owner

- An unpaid order **expires after 24 hours** (`ORDER_TTL_HOURS` in `src/lib/orders/constants.ts`).
  The payment invoice created in the next step must use the same limit.
- **Only the `buyer` role can buy.** Owner and superadmin accounts are refused at checkout, so test
  purchases never pollute sales reports.
- One purchase gives **both formats** (PDF and EPUB). A user owns a book at most once.

## Data model

| Collection | What it is | Notes |
| --- | --- | --- |
| `orders` | One purchase by one buyer in one currency | `orderNumber` (`CS-` + 10 characters), `status`, `currency`, `total`, `expiresAt`, `paidAt` |
| `order-items` | One line of an order | Snapshot of title, authors and unit price at the time of purchase. A book appears once per order |
| `entitlements` | "This user owns this book" | One row per user and book, `active` or `revoked`. Downloads check it (`src/access/downloads.ts`) |

Amounts are integers in the display unit of the currency: IDR in whole rupiah, USD in cents.

## Nobody writes these collections through the API

`create`, `update` and `delete` are closed for every role, including superadmin, over REST, GraphQL and the
admin panel. Only server code writes them: checkout (this step) and the payment webhook (next step), which
bypass access control on purpose. Hooks still apply to that code:

- The money fields (`total`, `currency`, `orderNumber`, `expiresAt`) and the owner cannot change after creation.
- A new order must start as `pending`.
- Status changes follow a state machine (`ORDER_TRANSITIONS`). Everything else is refused:

```
pending  -> paid | expired | cancelled | failed
expired, cancelled, failed -> paid   (only a payment that succeeds late)
paid: final
```

So a replayed webhook or a bug can never move an order backwards. A closed order only changes when the money for it
arrives after all (see [payments.md](payments.md)).

- Orders, order lines and entitlements cannot be deleted (revoke an entitlement instead).
- An account that has orders, and a book that was ordered, cannot be deleted (unpublish the book instead).

## Checkout (`src/lib/orders/index.ts`)

The "Checkout" button posts **no data**. The server:

1. Requires a signed-in user with the `buyer` role (guests are sent to log in, the cart is kept).
2. Marks that user's overdue unpaid orders as expired.
3. Reads the books from the stored cart, keeps only published books that are priced in the display currency
   (which follows the language: Indonesian = IDR, English = USD) and that the buyer does not own yet.
4. Computes the total from the catalog prices **at this moment**. Prices, totals and currency from the browser
   are never read.
5. Returns the existing pending order when the same basket was already submitted (double click, refresh,
   second tab) instead of creating a duplicate. A buyer can hold at most 5 unpaid orders.
6. Writes the order and its lines in **one database transaction**.

The cart is kept until the order is paid, so an abandoned payment does not lose the basket.

## Expiry

Expiry does not depend on a background job. Whenever a user's orders are read or created, their overdue
pending orders are stored as `expired` first, and an expired order shows as such on its page. A scheduled
job can be added later for reporting, but correctness does not need it.

## Pages

- `/orders` lists the signed-in buyer's orders. `/orders/CS-XXXXXXXXXX` shows one order and lets the buyer
  cancel it while it is unpaid.
- Another buyer's order number answers 404, exactly like one that does not exist.
- Staff review orders in the admin panel (read-only).
- Dates are shown with a time zone: Jakarta time for Indonesian, UTC otherwise.

## Known limit

Two checkouts submitted at the very same instant from two tabs could create two identical pending orders
(there is no database rule for "same basket"). The cap of 5 unpaid orders and the 24 hour expiry bound the damage.
