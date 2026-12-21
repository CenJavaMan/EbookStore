import { postgresAdapter } from '@payloadcms/db-postgres'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import { en } from '@payloadcms/translations/languages/en'
import { id } from '@payloadcms/translations/languages/id'
import path from 'path'
import { buildConfig } from 'payload'
import { fileURLToPath } from 'url'
import sharp from 'sharp'

import { s3Storage } from '@payloadcms/storage-s3'

import { BookFiles } from './collections/BookFiles.ts'
import { CartItems } from './collections/CartItems.ts'
import { Entitlements } from './collections/Entitlements.ts'
import { OrderItems } from './collections/OrderItems.ts'
import { Orders } from './collections/Orders.ts'
import { PaymentEvents } from './collections/PaymentEvents.ts'
import { Payments } from './collections/Payments.ts'
import { Books } from './collections/Books.ts'
import { Categories } from './collections/Categories.ts'
import { Covers } from './collections/Covers.ts'
import { Users } from './collections/Users.ts'
import {
  assertStorageConfigured,
  BOOK_FILES_PREFIX,
  BUCKET,
  COVERS_PREFIX,
  directUploadsEnabled,
  s3ClientConfig,
} from './lib/storage/config.ts'
import { hasRole } from './access/index.ts'

assertStorageConfigured()

const serverURL = process.env.NEXT_PUBLIC_SERVER_URL || 'http://localhost:3000'

const filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(filename)

export default buildConfig({
  admin: {
    user: Users.slug,
    importMap: {
      baseDir: path.resolve(dirname),
    },
    // Times are shown in Jakarta time by our own cells; this keeps the remaining dates compact.
    dateFormat: 'dd MMM yyyy, HH:mm',
    meta: {
      titleSuffix: '- Cookshelf',
      icons: [{ rel: 'icon', type: 'image/svg+xml', url: '/icon.svg' }],
    },
    components: {
      graphics: {
        Logo: '/components/brand/admin-graphics#AdminLogo',
        Icon: '/components/brand/admin-graphics#AdminIcon',
      },
      // Sales dashboard for the owner: our own sidebar, an owner home page, and a full report.
      Nav: '/components/admin/nav#AdminNav',
      // "Create new" opens in a modal instead of navigating to a new page.
      providers: ['/components/admin/create-modal-provider#CreateModalProvider'],
      beforeDashboard: ['/components/admin/owner-home#OwnerHome'],
      beforeLogin: ['/components/admin/login-note#LoginNote'],
      views: {
        addBook: { Component: '/components/admin/add-book-view#AddBookView', path: '/add-book', meta: { title: 'Add a book' } },
        sales: { Component: '/components/admin/sales-view#SalesView', path: '/sales', meta: { title: 'Sales' } },
      },
    },
  },
  serverURL,
  // The admin panel speaks English and Indonesian. Payload translates its own screens; our labels and views
  // carry both. The choice is remembered in the `payload-lng` cookie (see the EN/ID switch in the sidebar).
  i18n: { supportedLanguages: { en, id }, fallbackLanguage: 'en' },
  // Cookie-authenticated requests are only accepted from our own origin.
  cors: [serverURL],
  csrf: [serverURL],
  // The admin menu groups follow this order: Catalog, Sales, Accounts, Technical.
  // Keep CartItems before Entitlements: Payload numbers same-named indexes (user_book_idx) by collection order,
  // so swapping them would rename two unique indexes and need a pointless migration.
  collections: [Books, Categories, Covers, BookFiles, CartItems, Orders, Payments, Entitlements, Users, OrderItems, PaymentEvents],
  upload: {
    // Safety cap for any single upload. Raise it if you sell very large ebooks.
    limits: { fileSize: 200 * 1024 * 1024 },
    abortOnLimit: true,
  },
  editor: lexicalEditor(),
  secret: process.env.PAYLOAD_SECRET || '',
  typescript: {
    outputFile: path.resolve(dirname, 'payload-types.ts'),
  },
  db: postgresAdapter({
    pool: {
      connectionString: process.env.DATABASE_URL || '',
      // Serverless: each instance keeps a small pool. Raise it only if your database allows more connections.
      max: Number(process.env.DATABASE_POOL_MAX) || 10,
    },
  }),
  sharp,
  plugins: [
    // All uploads live in a PRIVATE S3 compatible bucket (Cloudflare R2 in production).
    s3Storage({
      bucket: BUCKET,
      config: s3ClientConfig,
      // Large files go from the browser straight to the bucket (serverless hosts cap request bodies). Only staff
      // may get an upload address; Payload also checks the collection's create/update access.
      clientUploads: directUploadsEnabled() ? { access: ({ req }) => hasRole(req.user, 'superadmin', 'owner') } : false,
      collections: {
        // Public images, streamed through Payload (public read access) and cached by next/image.
        covers: { prefix: COVERS_PREFIX },
        // Ebooks: Payload's file route answers with a 60 second signed URL, and only after access.read passes.
        'book-files': { prefix: BOOK_FILES_PREFIX, signedDownloads: { expiresIn: 60 } },
      },
    }),
  ],
})
