# Object storage

Covers and ebook files live in one **private** S3 compatible bucket.

| Environment | Backend | Where it is configured |
|-------------|---------|------------------------|
| Production | Cloudflare R2 | `S3_*` in the host's environment |
| Development | Local SeaweedFS container (`s3` in `docker-compose.yml`) or an R2 dev bucket | `.env` |
| Tests | Local SeaweedFS, bucket `ebookstore-test`, created and removed by `npm test` | the runner overrides `S3_*` |

Object layout: `covers/<file>` (public images, streamed through the app) and `book-files/<file>` (ebooks, private).

## How files are protected

- The bucket has no public access and no `r2.dev` URL. Anonymous reads are refused (verified by `npm run storage:check` and the storage test suite).
- Ebook files are never served by the app itself. Staff and (from phase 3) buyers receive a **signed URL** that points at the bucket.
- `GET /api/book-files/:id/download?purpose=download|read` mints that URL. The server first decides whether the user may have the file (`src/access/downloads.ts`), and answers 404 both for missing files and for files the user may not access.
- Lifetimes: `download` 60 s, `read` 900 s (in-browser readers make range requests while the person reads), hard cap 900 s. See `src/lib/storage/signed-url.ts`.
- Payload's own file route (`/api/book-files/file/<name>`) checks collection access first and then redirects to a 60 s signed URL.
- Until entitlements exist (phase 2 creates them, phase 3 checks them) buyers are denied. The check fails closed.

## Cloudflare R2 setup

1. R2 Object Storage, **Create bucket** (keep it private; do not enable public access or the `r2.dev` subdomain).
2. **Manage API Tokens**, create a token with **Object Read & Write**, limited to that bucket. Save the Access Key ID and Secret in a password manager.
3. Set:
   ```
   S3_ENDPOINT=https://<ACCOUNT_ID>.r2.cloudflarestorage.com   # no bucket name in it
   S3_BUCKET=<bucket name>
   S3_ACCESS_KEY_ID=...
   S3_SECRET_ACCESS_KEY=...
   S3_REGION=auto
   ```
4. Verify: `npm run storage:check`. Optional end-to-end smoke test through the app: `npm test -- storage --real-storage` (creates and deletes a few objects, never empties the bucket).

Use separate buckets and tokens for development and production.

## CORS (needed from phase 3, for the in-browser readers)

PDF.js and epub.js fetch the signed URL from the browser, so the bucket must allow your site's origin. In the bucket's **Settings, CORS Policy** paste (replace the production origin; origins are `scheme://host[:port]` with no path):

```json
[
  {
    "AllowedOrigins": ["https://your-domain.example", "http://localhost:3000"],
    "AllowedMethods": ["GET", "HEAD"],
    "AllowedHeaders": ["range"],
    "ExposeHeaders": ["Content-Length", "Content-Range", "Accept-Ranges", "ETag"],
    "MaxAgeSeconds": 3600
  }
]
```

Plain download links (browser navigation) do not need CORS. Reference: https://developers.cloudflare.com/r2/buckets/cors/

## Local S3

`docker compose up -d` starts the `s3` service on port 8333 with throwaway credentials from `docker/seaweedfs/s3.json` (`local-dev-access-key`, `local-dev-secret-key`). They are public in the repository on purpose and only valid against your local container. The local `.env.example` values use them; create the bucket once with `npm run storage:check -- --create-bucket`.

## Operational notes

- Rotate the R2 token if it is ever pasted into a chat, ticket or commit.
- Deleting a book deletes its files from the bucket. Covers are deleted separately.
- Backups: R2 does not version objects by default. Decide on a backup or bucket lock policy before launch (phase 6).

## Large files: uploading straight to the bucket

Serverless hosts cap request bodies (Vercel: 4.5 MB), so a real ebook cannot pass through the server. With
`S3_DIRECT_UPLOADS=true` the browser uploads files over 4 MB **directly to the bucket** with a signed URL (valid 10
minutes), then tells the server, which reads the file back, **checks its real content** (a renamed text file is
refused) and records it. Only owners and superadmins can get an upload address. Limit: 200 MB per file, covers 5 MB.

It needs the bucket to accept uploads from your site (CORS). Once per bucket:

1. Run `npm run storage:cors -- https://your-site.example http://localhost:3000`. It uses the S3 settings from `.env`.
2. Cloudflare R2 tokens limited to objects are refused; the script then prints the rules. Paste them in the
   Cloudflare dashboard: **R2 → your bucket → Settings → CORS policy**.
3. Set `S3_DIRECT_UPLOADS=true` (locally in `.env`, on Vercel as an environment variable) and redeploy.

Do it in that order: the switch also changes the admin's own upload fields to upload directly.

Notes:

- Files uploaded this way live in their own folder (`book-files/<random>/name.pdf`); the hidden `_objectKey` field
  records it. Read a book file with `showHiddenFields: true` before building its key (`bookFileKey`).
- The S3 client only adds checksums when a request requires them (`requestChecksumCalculation: 'WHEN_REQUIRED'`),
  otherwise presigned uploads are refused with `BadDigest`.
- A refused or replaced upload can leave its object behind in the bucket; nothing cleans those up yet.
- The server downloads the file once to inspect it, so very large files need a few seconds of function time.

