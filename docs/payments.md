# Payments

How an order gets paid. Today the only provider is a **simulator** that behaves like a real gateway. A real
provider (the owner has not chosen one yet) is added by implementing one interface; nothing else changes.

## The one rule

**Only a verified webhook changes an order.** The buyer's browser coming back from the payment page proves
nothing: opening `/orders/CS-…?returned=1&status=success` while unpaid shows "waiting for confirmation" and
grants nothing.

## Flow

1. The buyer clicks **Pay now** on a pending order. The server creates a payment at the provider for the
   **stored order total** (never an amount from the browser) and redirects to the provider's page.
   Clicking again, or opening a second tab, returns the same payment: one order never has two live payments.
2. The provider reports the outcome with `POST /webhooks/payments/<provider>`.
3. The server verifies the signature, then in **one database transaction**, under a lock on the order:
   records the event, updates the order and the payment, grants (or revokes) entitlements and removes the bought
   books from the cart. All of it happens or none of it.

## Webhook security

| Protection | How |
| --- | --- |
| Authenticity | HMAC-SHA256 over `<timestamp>.<raw body>` with `PAYMENT_WEBHOOK_SECRET`, compared in constant time (`src/lib/payments/signature.ts`) |
| No replay of captured requests | Timestamps older than 5 minutes are refused |
| Idempotency | Every event is stored once. The unique index on `(provider, eventId)` rejects a repeat, which is acknowledged (`200 duplicate`) but not applied again. Six identical parallel deliveries apply exactly once (tested) |
| No half-applied state | One transaction plus a per-order advisory lock, so "succeeded" and "expired" arriving together cannot both win |
| Amount and currency | Must equal what we asked for. Anything else is ignored and logged, order untouched |
| Size | Bodies over 32 KB are refused (413) before parsing |
| Strict input | Event shape, id format, type, integer amount and currency are validated |

Answers: `200` once handled (including duplicates), `401` bad or missing signature, `400` malformed,
`413` too large, `500` on our own failure so the provider retries.

## What each event does

| Event | Pending order | Other states |
| --- | --- | --- |
| `payment.succeeded` | Order `paid`, entitlements granted, cart cleaned | Already paid or settled: ignored. Order expired or cancelled: **not reopened**, payment stored as `late`, error logged, owner must refund |
| `payment.failed` | Order `failed` (final: the buyer starts a new order) | ignored |
| `payment.expired` | Order `expired` | ignored |
| `payment.refunded` | (needs a received payment) order `refunded`, entitlements revoked | ignored |

A deadline passed even if nobody opened the order since: a success reported **after** `expiresAt` is `late`.
Cancelling an order closes its open payment. Buying a refunded book again reactivates the old entitlement row.

## Data

- `payments`: one row per payment at a provider (`reference`, `amount`, `currency`, `status`).
- `payment-events`: every verified event, once, with what the server did (`outcome`). An audit trail.

Both are closed to every API caller (staff can read them in the admin panel). Neither can be deleted.

## The simulator

`/pay/simulator/<reference>` stands in for the provider's hosted page, with buttons for success, failure,
expiry and (after success) a refund. The buttons do not touch the order: they send a **signed webhook** to
`/webhooks/payments/simulator`, exactly like a real gateway.

It is available in development and on a deployment with `DEMO_MODE=true`. On a real production site (no
`DEMO_MODE`) it is **refused** and payments are unavailable until a real provider is configured.

## Configuration

| Variable | Notes |
| --- | --- |
| `PAYMENT_PROVIDER` | Default `simulator` |
| `PAYMENT_WEBHOOK_SECRET` | Signs webhooks. Development has a public default; **production must set its own** (32+ random characters, `openssl rand -hex 32`). The deploy build fails without it |

## Adding a real provider

Implement `PaymentProvider` (`src/lib/payments/types.ts`): `createPayment` (create the invoice/charge for the
stored total, expiring at the order's `expiresAt`) and `parseWebhook` (verify the provider's own signature on
the raw body and translate its payload into a `PaymentEvent`). Register it in `providers.ts`. The webhook
route, idempotency, state machine and entitlements are provider independent.

Things to settle with the chosen provider: IDR and USD support with automatic conversion of other currencies,
whether amounts are sent in minor units (some gateways want IDR × 100), how to cancel an open invoice when the
buyer cancels the order, and their retry and signature scheme. Receipts by email need an email provider (not chosen yet).
