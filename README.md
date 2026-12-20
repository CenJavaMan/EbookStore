# Ebook Store

An online ebook store with an Apple Books style experience: catalog, cart, checkout through a payment gateway, reading in the browser, downloads, sales dashboard, reports and an AI assistant.

Built with Next.js 16 (App Router), Payload 3 CMS, PostgreSQL, Tailwind 4.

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
| `npm run generate:types` | Regenerate `src/payload-types.ts` after changing collections |
| `npm run generate:importmap` | Regenerate the Payload admin import map |
| `npm run storage:check` | Verify the S3 settings in `.env` (R2 or local): write, signed URL, bucket is private |
| `npm test` | Run all black-box suites in a disposable environment |
| `npm test -- storage` | Run one suite (`access`, `catalog` or `storage`) |
| `npm test -- storage --real-storage` | Run the storage suite against the real bucket in `.env` (opt-in) |

`npm test` needs `docker compose up -d`. It creates a throwaway database (`ebookstore_test`) and a throwaway bucket on the local S3 container, starts a server on port 3100, and removes everything afterwards. It never touches the development database, and it overrides `S3_*` so tests cannot reach Cloudflare R2 unless you pass `--real-storage`.

## Project layout

```
src/access/        roles and access-control helpers
src/collections/   Payload collections (users, categories, covers, books, book-files)
src/fields/        reusable Payload fields
src/lib/           helpers (slugify, currency, storage config and signed URLs)
docs/              storage and operations notes
scripts/           test runner and black-box test suites
```

## Conventions and decisions

- **English only** in code, data and UI. Multi-language comes later through i18n.
- **Payload CLI** runs with `--disable-transpile` (Node strips TypeScript natively) because `tsx` 4.23.15 breaks `undici` on Node 22.24. Consequence: relative imports inside files loaded by `payload.config.ts` must include the `.ts` extension.
- **Prices** are explicit per currency (IDR in whole rupiah, USD in cents). There is no automatic conversion, so the price shown is the price charged. See `src/lib/currency.ts`.
- **Ebook files are private.** They live in a private S3 compatible bucket (Cloudflare R2 in production). Delivery is through short-lived signed URLs, minted only after a server-side ownership check. Staff only today; buyers get access through entitlements in phase 3. Never use `disablePayloadAccessControl`.
- Queries made on behalf of a user must use the Payload Local API with `overrideAccess: false` and pass `user`.

## Status

Phase 1 (setup, auth, roles, catalog data, private storage) is complete: scaffold, users and roles, catalog collections, and private R2 storage with signed URLs. Phase 2 (catalog UI, cart, checkout, simulated payment, webhooks) is next.
