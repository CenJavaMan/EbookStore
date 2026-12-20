# Deploying to Vercel

Target setup: **Vercel** (Next.js + Payload), **Neon** (PostgreSQL), **Cloudflare R2** (private file storage).
Production URL used below: `https://cookshelf.vercel.app`. Everything that is secret is typed into the Vercel
or Cloudflare dashboards by you. Never paste secrets into chat, commits or issues.

## Read this first: upload size limit

Vercel functions accept request bodies up to **4.5 MB**. Today the admin panel uploads files through the
server, so on Vercel:

- covers must be smaller than about 4 MB, and
- ebook files (PDF/EPUB) must be smaller than about 4 MB.

Browsing, accounts and the cart are not affected. Larger ebooks need direct-to-bucket uploads (the browser
sends the file straight to R2 with a signed URL). That is planned as its own step with its own tests, and
needs a CORS rule on the bucket. Until then, upload only small files in production.

## One-time setup

### 1. Cloudflare R2 (production bucket)

Use a **separate** bucket from development, for example `cookshelf-prod`.

1. R2 → Create bucket `cookshelf-prod`. Keep it private (do not enable public access or an r2.dev URL).
2. R2 → Manage API tokens → Create token → **Object Read & Write**, limited to that bucket.
3. Note the four values: account id endpoint (`https://<ACCOUNT_ID>.r2.cloudflarestorage.com`), bucket name,
   access key id, secret access key. Store them in your password manager.

### 2. Vercel project

1. Vercel → Add New → Project → import GitHub repository `cenjavaman/ebookstore`.
2. Project name: `cookshelf` (gives `cookshelf.vercel.app`; if the name is taken Vercel suggests another).
3. Framework preset: Next.js (detected). Leave root directory, build command and output as they are:
   the build command comes from `vercel.json` (`node scripts/deploy-build.mjs`).
4. **Do not click Deploy yet.** Add the database and variables first (steps 3 and 4), or the first build fails
   on purpose with a list of what is missing.
5. Settings → Git → **Production Branch**: set it to the branch you want live. Nothing is merged to `main`
   yet, so use `pr6-accounts-cart` for now. Pushes to any other branch are skipped on purpose
   (`ignoreCommand` in `vercel.json`) so they can never build against the production database.
   When you later merge to `main`, change the Production Branch back to `main`.
6. Settings → General → Node.js Version: **22.x** (also pinned in `package.json`).

### 3. Neon database

1. In the Vercel project: Storage → Create Database → **Neon** (Postgres). Region: **Singapore**
   (`aws-ap-southeast-1`), next to the `sin1` function region in `vercel.json`.
2. Connect it to the project for the **Production** environment only (untick Preview and Development).
   Vercel adds `DATABASE_URL` (pooled, used at runtime) and `DATABASE_URL_UNPOOLED` (direct, used for migrations).

### 4. Environment variables (Production only)

Settings → Environment Variables. Mark the secrets as Sensitive.

| Name | Value |
|------|-------|
| `PAYLOAD_SECRET` | 64 random hex characters. Generate: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. Changing it later logs everyone out. |
| `NEXT_PUBLIC_SERVER_URL` | `https://cookshelf.vercel.app` (exact origin, https, no trailing slash). Set it **before** the first build. |
| `INITIAL_ADMIN_EMAIL` | Your email. Only this address can create the first (superadmin) account. |
| `S3_ENDPOINT` | `https://<ACCOUNT_ID>.r2.cloudflarestorage.com` |
| `S3_BUCKET` | `cookshelf-prod` |
| `S3_ACCESS_KEY_ID` | from the R2 token |
| `S3_SECRET_ACCESS_KEY` | from the R2 token |
| `S3_REGION` | `auto` |

`DATABASE_URL` and `DATABASE_URL_UNPOOLED` come from the Neon integration.
Optional: `DATABASE_POOL_MAX` (default 10) if your database plan allows fewer connections.

### 5. Deploy and create the administrator

1. Deploy. The build checks the variables, applies the database migrations, then builds. If a migration
   fails the build fails and the previous deployment (if any) keeps serving.
2. Open `https://cookshelf.vercel.app/admin`. Create the first account with **the email in
   `INITIAL_ADMIN_EMAIL`**. It becomes the superadmin. Do this immediately after the first deploy.
3. Create the owner (the seller) in Admin → Users with role `owner`. There is exactly one owner.
4. Add categories, then books: upload a cover and at least one PDF/EPUB (see the size limit above), then publish.
5. Check the storefront, sign up as a buyer in a private window, add a book to the cart.

## Everyday operations

- **Changing collections or fields?** Production never auto-syncs the schema. Create a migration, review the SQL
  and commit it with the code change:
  `npm run payload -- migrate:create add_something`
  `npm run migrations:check` (fails if the collections and migrations disagree).
- **Rehearse a production release locally:** `npm run test:prod` applies the migrations to an empty database,
  builds, runs `next start` and checks headers, cookies, the first-admin safeguard and a sign-up and cart pass.
- **Rolling back code:** Vercel → Deployments → promote an earlier deployment. Migrations are not undone
  automatically; write a new migration for schema changes rather than editing an applied one.
- **Backups:** Neon keeps point-in-time history for a limited window that depends on your plan. Check it, and
  export a dump before risky changes. R2 has no versioning enabled by default.
- **Rotating secrets:** change them in the provider dashboard first, then in Vercel, then redeploy.
- **Custom domain later:** Vercel → Domains → add it, then change `NEXT_PUBLIC_SERVER_URL` to the new origin and redeploy.
  The CSRF and CORS allow-lists use exactly that value.

## What is and is not in place

In place: HTTPS, security headers (HSTS, nosniff, frame and referrer policies), HttpOnly Secure SameSite=Lax
cookies, a private bucket with short-lived signed URLs, migrations on deploy, a first-administrator safeguard,
no GraphQL playground in production.

Not yet: direct-to-R2 uploads for large ebooks, email (verification and password reset need a provider to be
chosen), rate limiting of sign-ups by IP, a Content-Security-Policy, error monitoring, and real payments
(checkout arrives in the next steps).
