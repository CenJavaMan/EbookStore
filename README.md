# Ebook Store

An online ebook store for **culinary and food** titles (cookbooks, baking, drinks, food culture and food writing), with an Apple Books style experience: catalog, cart, checkout through a payment gateway, reading in the browser, downloads, sales dashboard, reports and an AI assistant.

Built with Next.js 16 (App Router), Payload 3 CMS, PostgreSQL, Tailwind 4.

## Scope

The catalog is limited to culinary and food ebooks. This is a content and copy decision, not a technical limit: the data model, checkout and reader are generic. Storefront text, demo data and categories are written for food. Suggested starting categories: Indonesian Cuisine, Baking & Desserts, Everyday Cooking, Healthy Eating, Drinks & Coffee, Food Culture (categories are managed in the admin).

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

The first account created at `/admin` becomes the `superadmin`. Create it before the site is reachable from the internet.

## Scripts

| Command | What it does |
|---------|--------------|
| `npm run dev` / `build` / `start` | Next.js |
| `npm run lint` | ESLint |
| `npm run seed:demo` | Fill the **development** database with 12 demo cookbooks (idempotent; `-- --reset` first removes earlier demo content; refuses production and non-local storage) |
| `npm run generate:types` | Regenerate `src/payload-types.ts` after changing collections |
| `npm run generate:importmap` | Regenerate the Payload admin import map |
| `npm run storage:check` | Verify the S3 settings in `.env` (R2 or local): write, signed URL, bucket is private |
| `npm test` | Run all black-box suites in a disposable environment |
| `npm test -- storage` | Run one suite (`access`, `catalog`, `storage` or `storefront`) |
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
src/actions/       server actions (language choice)
src/lib/i18n/      locales, interface text, language detection
docs/              storage and operations notes
scripts/           test runner and black-box test suites
```

## Storefront

- Pages: `/` (home), `/books` (search, category filter, sort, pagination), `/books/[slug]`, `/sitemap.xml`, `/robots.txt`. Guests can browse everything; only published books are visible.
- **Language decides currency**: Indonesian (`id`) shows IDR prices, English (`en`) shows USD prices. The choice is a `locale` cookie set by a form + server action in the header (works without JavaScript). Without a saved choice the browser's `Accept-Language` is used, falling back to Indonesian. A book not sold in the shown currency shows its other price with a note; prices are never converted.
- Interface text lives in `src/lib/i18n/messages.ts` (en and id; the compiler fails if a key is missing in one). Book titles, descriptions and category names are shown as entered in the admin.
- Catalog data is cached with `unstable_cache` (tag `catalog`, 1 h) and invalidated by Payload hooks on any change to books, categories, covers or files. Pages themselves render per request because the layout reads the currency cookie.
- Not yet: price sorting, dark mode toggle, cart and buying (next PRs).
- Preview with data: `docker compose up -d`, point `.env` at the local S3 values, `npm run seed:demo`, `npm run dev`.

## Conventions and decisions

- **English only** in code, data and UI. Multi-language comes later through i18n.
- **Payload CLI** runs with `--disable-transpile` (Node strips TypeScript natively) because `tsx` 4.23.15 breaks `undici` on Node 22.24. Consequence: relative imports inside files loaded by `payload.config.ts` must include the `.ts` extension.
- **Prices** are explicit per currency (IDR in whole rupiah, USD in cents). There is no automatic conversion, so the price shown is the price charged. See `src/lib/currency.ts`.
- **Ebook files are private.** They live in a private S3 compatible bucket (Cloudflare R2 in production). Delivery is through short-lived signed URLs, minted only after a server-side ownership check. Staff only today; buyers get access through entitlements in phase 3. Never use `disablePayloadAccessControl`.
- Queries made on behalf of a user must use the Payload Local API with `overrideAccess: false` and pass `user`.

## Status

Phase 1 (setup, auth, roles, catalog data, private storage) is complete: scaffold, users and roles, catalog collections, and private R2 storage with signed URLs. Phase 2 is in progress: catalog UI done; accounts and cart, orders and checkout, and the simulated payment adapter with webhooks are next.
