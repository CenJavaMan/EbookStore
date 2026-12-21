# The admin panel for the store owner

The panel at `/admin` is Payload's, dressed in the Cookshelf theme and arranged around what the owner does every
day. Only `owner` and `superadmin` accounts can sign in (customers use the storefront).

## What you see

- **Sign in**: terracotta button on warm paper, with a line saying who the page is for.
- **Home** (`OwnerHome`): a greeting, quick actions (Add a book, Orders, Sales report, Open the store; plus
  Accounts for a superadmin), the last 30 days (revenue per currency, new customers, checkout conversion),
  **Needs your attention**, and the latest orders. The standard collection cards sit underneath under "All data".
- **Sidebar** (`nav.tsx`, replaces Payload's menu): brand, an **Add a book** button, then **Overview** (Home, Sales
  report), **Sales** (Orders, Payments, Customer libraries), **Catalog** (Books, Ebook files, Covers, Categories) and
  **People** (Accounts). A superadmin also gets Carts and a **Technical** group (order lines, payment events).
  Numbers show where work waits: unpaid orders and draft books. At the bottom: open the
  store, your account with its role, and log out. The current page is highlighted. On laptops it starts **open**
  (Payload hides its menu up to 1440px wide) and remembers if you close it; on phones it covers the page and closes
  after you pick something.
- **Add a book** (`/admin/add-book`, from the sidebar or the home page): details, categories, prices typed the
  normal way (`129000` rupiah, `10.99` dollars), cover, PDF, EPUB and "put it on sale now" on one screen, with upload
  progress. It creates the book as a draft, uploads each file, then publishes, through the same API and rules as the
  other screens; if a step fails, fix it and press the button again to continue without creating a second copy.
  Files over 4 MB need direct uploads (see [storage.md](storage.md)). Editing an existing book still happens under Books.
- **Create new opens in a modal**, never a new page: list headers, the home page cards, the sidebar, the quick
  actions and the "+" inside forms. Books get the Add a book form. One click listener (`create-modal.tsx`) catches
  links to `/admin/collections/<name>/create` and `/admin/add-book`; Ctrl/middle click still opens a tab and the
  pages keep working by address. Payload's drawers are styled as centered modals in `custom.scss`.
- **Lists** read like a shop, not a database:

  | Was | Is now |
  | --- | --- |
  | `paid`, `pending` | coloured pills: Paid, Waiting for payment, Failed, Expired ... |
  | `1099` (USD cents) | $10.99, in each row's own currency |
  | a customer id | name with the email below |
  | `["Helen Park"]` | Helen Park |
  | UTC, "December 21st 2026, 12:16 AM" | `21 Dec 2026, 00:16 WIB` |

- **Book form**: a **publish checklist** in the sidebar (cover, a file, a price, a description, plus optional PDF and
  EPUB), and under the price rows a **"What customers will see"** preview that updates as you type and warns when a
  currency is missing (that language's store cannot sell the book). Fields are named plainly (ISBN, Pages).
- No explanation paragraphs: list pages, cards and charts show titles and data only. Short help stays where it
  stops a wrong value (price units, upload limits).

### Needs your attention

| Item | Meaning |
| --- | --- |
| Orders waiting for payment | Placed, not yet paid, not expired. |
| Books still a draft | Saved but not on sale. |
| Published books with no EPUB | They have a PDF only; EPUB reads better on phones. |

## English and Indonesian

The whole panel is available in both languages. Switch with **EN / ID** at the bottom of the sidebar or under the
sign-in form; the choice is stored in Payload's `payload-lng` cookie (the account page changes the same setting).

- Payload translates its own screens (`i18n.supportedLanguages` in `payload.config.ts`).
- Collection names, field labels, descriptions and server error messages carry both languages (`both()` and `say()`
  in `src/fields/admin-cells.ts`).
- Our own screens take their text from `src/components/admin/i18n.ts`. Add a key to `en` and the compiler demands
  the Indonesian one.
- Not translated: the browser tab title of the two custom pages (Add a book, Sales), and content the owner typed
  (book titles, category names).

## Theme

`src/app/(payload)/custom.scss` replaces Payload's `--color-base-*` scale with warm paper-to-ink tones and the
success colour with green. Payload derives light **and dark** mode from that one scale, so both follow the brand.
Buttons and links use `--cs-primary` (terracotta). Headings use Fraunces, loaded in `src/app/(payload)/layout.tsx`.
Status pills and shared page styles: `cells.tsx`, `admin-styles.tsx`.

## How it is built

- **Cells** (`src/components/admin/cells.tsx`): server components referenced from the collections with
  `admin.components.Cell` (see `src/fields/admin-cells.ts`). Payload shows `createdAt` and `updatedAt` in UTC, so
  those fields are declared explicitly (same column, same index) to attach the Jakarta-time cell. No migration is needed.
- **Home, menu shortcuts, login note, checklist, price preview**: `owner-home.tsx`, `nav.tsx` + `nav-client.tsx`,
  `login-note.tsx`, `publish-checklist.tsx`, `price-preview.tsx`, registered in `payload.config.ts` and in the
  generated `importMap.js` (run `npm run generate:importmap` after adding a component).
- Data for the home page: `src/lib/reports/overview.ts` and the sales report (`docs/reports.md`).

### Rules to keep

- **A new collection does not appear in the sidebar by itself**: add it in `nav.tsx`.
- **Collection order in `payload.config.ts` matters twice.** It sets the order of the cards on the home page, and Payload
  numbers same-named indexes by it (`user_book_idx`). `CartItems` must stay before `Entitlements`, or the next
  `migrations:check` reports drift and a pointless index rename.
- Cells that read other collections (customer, book) run only inside admin lists, which only staff can open.
- Anything new for the panel should use the `--theme-*` and `--cs-*` variables, never fixed colours, so dark mode works.

## Tests

`npm test -- admin` builds a small shop (paid, failed and waiting orders, drafts, a book without
an EPUB) and checks the home page, the lists, the book form helpers, the menu, the sign-in page and access for owner,
superadmin, buyer and guest.
