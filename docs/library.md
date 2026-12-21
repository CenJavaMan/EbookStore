# Library, reading and downloads

A buyer's **library** (`/library`) lists every book they own, with buttons to **read** it in the browser and to
**download** it as PDF or EPUB. One purchase unlocks both formats.

## Reading lists

Each owned book can be marked **Want to read** or **Finished** (one or the other; pressing the active button removes
it), on the library page and at the top of the reader. **Downloaded** is recorded automatically when a download link
is used, with the date. The tabs above the list (All, Want to read, Finished, Downloaded) filter it; the choice is in
the address (`/library?shelf=finished`), so it can be bookmarked.

The data lives on the ownership row (`entitlements.shelf`, `entitlements.downloadedAt`, migration
`reading_shelves`), is written only by server code after checking that the signed-in account owns the book, and
survives the entry being revoked and bought again. The buttons are plain forms, so they work without JavaScript. These are
for owned books only; there is no wishlist for books not yet bought.

## Who owns what

Ownership is an **active entitlement** (created when a verified payment arrives, see
[payments.md](payments.md)). Everything below checks it **on every request**, so revoking an entitlement (staff
only, for example after abuse) stops reading and downloading immediately, even for a book that is already open in a tab (the next page or chapter request is refused).

| Who | Library page | Files |
| --- | --- | --- |
| Guest | sent to log in | 401 / sent to log in |
| Buyer | books they own | books they own |
| Owner, superadmin | sent to their account (they own no books) | any book (to check how it reads) |

A book keeps working for the people who bought it even if the owner later unpublishes it from the shop.

## Routes

| Route | What it does |
| --- | --- |
| `GET /library` | The library page |
| `GET /library/:slug/read/:format` | The reader page (`format` is `pdf` or `epub`) |
| `GET /library/:slug/file/:format` | The bytes, for the readers. Supports `Range` requests |
| `GET /library/:slug/download/:format` | Checks ownership, then redirects to a **60 second signed URL** that saves the file |

Unknown book, unknown format and "you do not own this" all answer the same **404**, so nobody can probe which
books or files exist. The slug is validated before it is used for a lookup.

## How the readers get the file

The reader fetches `/library/:slug/file/:format` from **our own server**, which streams the object from the
private bucket. A signed URL would also work, but streaming through the server means:

- the browser never sees a bucket address and the bucket needs **no CORS rules**;
- access is re-checked on every range request (revoking has immediate effect);
- nothing sensitive can be copied from the page source or the address bar.

Responses are `Cache-Control: private, no-store`, `X-Content-Type-Options: nosniff` and
`Content-Security-Policy: default-src 'none'; sandbox`. The trade-off is that bytes pass through the server
(function time on Vercel, `maxDuration` is set to 60 s). If traffic ever makes that expensive, switch the readers to
a short-lived signed URL plus bucket CORS; `createBookFileUrl(..., purpose: 'read')` already exists for that.

**Downloads** do use the signed URL (a 302 redirect), because a plain browser download needs no CORS and the bytes
then flow straight from the bucket.

## The readers

Both load only when a book is opened (the page itself stays small).

- **PDF**: [PDF.js](https://mozilla.github.io/pdf.js/) (`pdfjs-dist`). One page at a time, previous/next, go to page,
  zoom, a selectable text layer, arrow keys and PageUp/PageDown. "Fit" is capped at 880 px so lines stay readable.
- **EPUB**: [epub.js](https://github.com/futurepress/epub.js) (`epubjs`). Paged reading, table of contents, text
  size, a progress figure, and the page colors follow the site's light/dark switch. Scripts inside a book never
  run: every chapter is rendered in a sandboxed iframe (`allow-same-origin` only).

Where you stopped (page number or EPUB location) is remembered **in this browser only** (`localStorage`). It is
not sent anywhere and nothing breaks if storage is blocked; there is no cross-device sync yet.

### Known limits

- PDF.js is not given its font and image-decoder resources, so PDFs that rely on non-embedded standard fonts
  or on JPEG 2000 images may render with substitutes. Real ebooks normally embed what they need.
- epub.js is not actively maintained (last stable release 2022). It is pinned, `@xmldom/xmldom` is overridden to a
  fixed version in `package.json` (the copy epub.js asks for has known advisories; the browser never uses it), and
  scripts are disabled. Chrome logs "Permissions policy violation: unload" for the epub.js frame; it is harmless.
- The file stream goes through the server (see above).
- Only PDF and EPUB, as uploaded by the owner. There is no DRM: a buyer can download the file, so the reader is
  a convenience, not a copy protection.

## Demo content

The demo seed (`npm run seed:demo`, `npm run seed:demo:remote`) now creates **real** files: a seven page PDF and a
valid EPUB 3 per book, with invented filler text that says so. Existing demo books from earlier seeds still have the
blank placeholder PDF. Give them real files, without touching books, prices or orders, with:

```
npm run seed:demo -- --refresh-files                              # local
npm run seed:demo:remote -- https://cookshelf.vercel.app --refresh-files
```

Files are replaced **in place** (a published book may never be left without a file, so "delete, then upload" is refused by the catalog rules), and a missing EPUB is added.

(`--reset` would delete books, which is refused for books that have been ordered.)

## Tests

`npm test -- library` (52 checks): ownership for guests, strangers, owners and staff; exact bytes and `Range`
handling (206, suffix, open-ended, multiple/malformed/backwards ignored, 416); identical 404s for probing;
signed download URL contents; reader pages; unpublished books; a revoked entry loses access immediately and a re-purchase
restores it. `npm run test:prod` repeats the guest checks on the production build.
