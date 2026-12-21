# Cookshelf

An online ebook store for **culinary and food** titles (cookbooks for home cooks, bakers and professional chefs, drinks, food culture and food writing), with an Apple Books style experience: catalog, cart, checkout through a payment gateway, reading in the browser, downloads, sales dashboard, reports and an AI assistant.

Built with Next.js 16 (App Router), Payload 3 CMS, PostgreSQL, Tailwind 4.

## Scope

The catalog is limited to culinary and food ebooks. This is a content and copy decision, not a technical limit: the data model, checkout and reader are generic. Storefront text, demo data and categories are written for food. Suggested starting categories: Indonesian Cuisine, Baking & Desserts, Everyday Cooking, Healthy Eating, Drinks & Coffee, Professional Kitchen, Food Culture (categories are managed in the admin).

## Brand

The store is called **Cookshelf**. The logo is a chef's toque on an open cookbook (`src/components/brand/logo.tsx`, `public/icon.svg`, plus `favicon.ico` and `apple-icon.png` in `public/`, generated from the SVG). The palette is warm cream with a terracotta accent (tokens in `src/app/(frontend)/globals.css`), headings use Fraunces. The admin panel shows the same logo through `admin.components.graphics` in `payload.config.ts`. Category icons on the home page are picked from keywords in the category slug (`src/components/store/category-icon.tsx`).

## Orders and checkout

Buyers check out from the cart. The server builds the order from the stored cart and the catalog prices, in one
transaction; unpaid orders expire after 24 hours and only the `buyer` role can buy. Orders, order lines and
entitlements cannot be written through the API. Details: [docs/orders.md](docs/orders.md). Payment comes in the next step.

## Dummy data for trying things out

`npm run seed:demo` adds the demo books; `npm run seed:activity` then adds 38 dummy customers with carts, about
130 orders in every state (paid, waiting, expired, cancelled, failed, refunded, paid too late), their payments and
events, library entries and a few books in unusual states, spread over the last 90 days.
`npm run seed:activity -- --remove` deletes only what it created. A database that is not on this machine is refused
without `--allow-remote`.

## Admin panel and sales dashboard

Owners add a book on one screen (`/admin/add-book`), including large PDF and EPUB files uploaded straight to the
bucket (see [docs/storage.md](docs/storage.md)). The admin panel is themed for Cookshelf (light and dark) and built around the owner's day: a home page with quick actions and "needs your attention", readable lists, and helpers on the book form. Details: [docs/admin.md](docs/admin.md).

Owners and administrators get a sales report in the admin panel (net revenue per currency, refunds, best sellers, periods) and a CSV export for the accountant. Details: [docs/reports.md](docs/reports.md).

## Library and reading

Buyers get a library (`/library`) with in-browser readers for PDF and EPUB and download links. Access is checked on
every request, so a refund takes effect at once. Details: [docs/library.md](docs/library.md).

## Payments

Orders are paid through a payment adapter. The only provider today is a **simulator** that works like a real gateway
(hosted payment page, signed webhooks). Only a verified, idempotent webhook changes an order; returning from the payment
page grants nothing. Details: [docs/payments.md](docs/payments.md).

## Dark mode

The header has a light/dark toggle. Without a choice the site follows the operating system; the choice is kept in the
`theme` cookie and applied before the first paint (no flash).

## Roles

| Role | Who | Can |
|------|-----|-----|
| `superadmin` | Platform administrator | Everything |
| `owner` | The single seller | Manage catalog, buyers, payments, logs. Cannot see or change superadmins or roles |
| `buyer` | Customer | Browse as guest, log in only to buy. Reads and edits only their own account |

## Getting started

Requirements: Node >= 22.23.5, npm, Docker. Local storage uses the `s3` container in `docker-compose.yml`, see [docs/storage.md](docs/storage.md).

```bash
npm install
cp .env.example .env          # then set PAYLOAD_SECRET (command is in the file)
docker compose up -d          # PostgreSQL 17 (5432) and local S3 (8333)
npm run storage:check -- --create-bucket   # once: create the local dev bucket
npm run dev                   # http://localhost:3000, admin at /admin
```

The first account created at `/admin` becomes the `superadmin`. Create it before the site is reachable from the internet. In production set `INITIAL_ADMIN_EMAIL` so only that address can create it (see [docs/deployment.md](docs/deployment.md)).

## Scripts

| Command | What it does |
|---------|--------------|
| `npm run dev` / `build` / `start` | Next.js |
| `npm run lint` | ESLint |
| `npm run seed:demo:remote -- <url>` | Fill a running site (for example the Vercel demo) with the demo cookbooks through its API, using an owner login |
| `npm run seed:demo` | Fill the **development** database with 14 demo cookbooks (idempotent; `-- --reset` first removes earlier demo content; refuses production and non-local storage) |
| `npm run generate:types` | Regenerate `src/payload-types.ts` after changing collections |
| `npm run generate:importmap` | Regenerate the Payload admin import map |
| `npm run deploy:build` | What Vercel runs: check env vars, apply migrations, build (see [docs/deployment.md](docs/deployment.md)) |
| `npm run migrations:check` | Fail if the collections changed without a migration (needs Docker) |
| `npm run test:prod` | Production rehearsal: migrate an empty database, build, `next start`, run the deploy suite |
| `npm run storage:check` | Verify the S3 settings in `.env` (R2 or local): write, signed URL, bucket is private |
| `npm test` | Run all black-box suites in a disposable environment |
| `npm test -- storage` | Run one suite (`access`, `catalog`, `storage`, `storefront`, `cart`, `orders`, `payments`, `library`, `reports` or `admin`) |
| `npm test -- storage --real-storage` | Run the storage suite against the real bucket in `.env` (opt-in) |

`npm test` needs `docker compose up -d`. It creates a throwaway database (`ebookstore_test`) and a throwaway bucket on the local S3 container, starts a server on port 3100, and removes everything afterwards. It never touches the development database, and it overrides `S3_*` so tests cannot reach Cloudflare R2 unless you pass `--real-storage`.

## Project layout

```
src/access/        roles and access-control helpers
src/collections/   Payload collections (users, categories, covers, books, book-files)
src/fields/        reusable Payload fields
src/lib/           helpers (slugify, currency, storage config and signed URLs)
src/lib/catalog/   cached, anonymous catalog queries and URL param parsing
src/components/    shadcn/ui primitives (ui/) and storefront components (store/)
src/actions/       server actions (language, auth, cart, checkout)
src/lib/cart/      guest cookie and cart logic
src/lib/orders/    checkout, order rules and ownership (see docs/orders.md)
src/lib/payments/  payment adapter, signing, simulator and webhook processing (see docs/payments.md)
src/lib/library/   what a buyer owns and may read or download (see docs/library.md)
src/lib/reports/   sales figures and CSV for the owner (see docs/reports.md)
src/components/admin/  the sales view shown in the Payload admin panel
src/components/reader/  the PDF and EPUB readers (client components, loaded on demand)
src/lib/i18n/      locales, interface text, language detection
docs/              storage and operations notes
scripts/           test runner and black-box test suites
```

## Storefront

- Pages: `/` (home), `/books` (search, category filter, sort, "load more" in steps of 20), `/books/[slug]`, `/sitemap.xml`, `/robots.txt`. Guests can browse everything; only published books are visible.
- **Language decides currency**: Indonesian (`id`) shows IDR prices, English (`en`) shows USD prices. The choice is a `locale` cookie set by a form + server action in the header (works without JavaScript). Without a saved choice the browser's `Accept-Language` is used, falling back to Indonesian. A book not sold in the shown currency shows its other price with a note; prices are never converted.
- Interface text lives in `src/lib/i18n/messages.ts` (en and id; the compiler fails if a key is missing in one). Book titles, descriptions and category names are shown as entered in the admin.
- Catalog data is cached with `unstable_cache` (tag `catalog`, 1 h) and invalidated by Payload hooks on any change to books, categories, covers or files. Pages themselves render per request because the layout reads the currency cookie.
- Not yet: price sorting, a real payment provider, the chatbot (next PRs).
- Preview with data: `docker compose up -d`, point `.env` at the local S3 values, `npm run seed:demo`, `npm run dev`.

## Accounts and cart

- **Sign-up and login** at `/register` and `/login` (server actions; they also work without JavaScript). New accounts are always `buyer`: the role is never read from the form, and the `role` field is superadmin-only in the API as well. Passwords must be 8 to 128 characters (enforced for the storefront, the API and the admin). Wrong password, unknown email and a locked account all show the same message. Five failed attempts lock the account for 10 minutes.
- **Public sign-up is refused until the administrator exists.** The very first account ever created becomes the superadmin, so create it at `/admin` before the site is reachable. (The REST endpoint `POST /api/users` has the same property while the users table is empty.)
- **Sessions** use Payload's HttpOnly, SameSite=Lax cookie (2 hours). Cookie sessions are only accepted from the configured origin (`NEXT_PUBLIC_SERVER_URL`).
- **Cart.** Guests: a `cart` cookie with book ids (max 50, validated on every read). Logged in: one `cart-items` row per (user, book) with a unique index, readable only by its owner. On login or sign-up the guest cart is merged into the account. A cart stores no prices; totals are computed from current prices in the display currency. A book without a price in that currency is flagged and not counted (the language switch changes the currency).
- **Not yet:** email verification and password reset (they need an email provider, which is not chosen), checkout and orders (next PR), and rate limiting of sign-up by IP (needs the production proxy setup).

## Conventions and decisions

- **Schema changes need a migration.** Development syncs the database automatically; production only runs migrations (`src/migrations`, generated by `npm run payload -- migrate:create <name>`, then reviewed and committed). `npm run migrations:check` catches a forgotten one.
- **English only** in code, data and UI. Multi-language comes later through i18n.
- **Payload CLI** runs with `--disable-transpile` (Node strips TypeScript natively) because `tsx` 4.23.15 breaks `undici` on Node 22.24. Consequence: relative imports inside files loaded by `payload.config.ts` must include the `.ts` extension.
- **Prices** are explicit per currency (IDR in whole rupiah, USD in cents). There is no automatic conversion, so the price shown is the price charged. See `src/lib/currency.ts`.
- **Ebook files are private.** They live in a private S3 compatible bucket (Cloudflare R2 in production). Delivery is through short-lived signed URLs, minted only after a server-side ownership check. Staff only today; buyers get access through entitlements in phase 3. Never use `disablePayloadAccessControl`.
- Queries made on behalf of a user must use the Payload Local API with `overrideAccess: false` and pass `user`.

## Status

Phase 1 (setup, auth, roles, catalog data, private storage) is complete: scaffold, users and roles, catalog collections, and private R2 storage with signed URLs. Phase 2 is in progress: catalog UI and accounts with cart are done; orders and checkout, and the simulated payment adapter with webhooks are next.
