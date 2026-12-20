import { postgresAdapter } from '@payloadcms/db-postgres'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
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
  s3ClientConfig,
} from './lib/storage/config.ts'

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
    meta: {
      titleSuffix: '- Cookshelf',
      icons: [{ rel: 'icon', type: 'image/svg+xml', url: '/icon.svg' }],
    },
    components: {
      graphics: {
        Logo: '/components/brand/admin-graphics#AdminLogo',
        Icon: '/components/brand/admin-graphics#AdminIcon',
      },
      // Sales dashboard for the owner: a link in the navigation, a 30 day summary on the home page, and a full report.
      afterNavLinks: ['/components/admin/sales-nav-link#SalesNavLink'],
      beforeDashboard: ['/components/admin/sales-glance#SalesGlance'],
      views: {
        sales: { Component: '/components/admin/sales-view#SalesView', path: '/sales', meta: { title: 'Sales' } },
      },
    },
  },
  serverURL,
  // Cookie-authenticated requests are only accepted from our own origin.
  cors: [serverURL],
  csrf: [serverURL],
  collections: [Users, Categories, Covers, Books, BookFiles, CartItems, Orders, OrderItems, Entitlements, Payments, PaymentEvents],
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
      collections: {
        // Public images, streamed through Payload (public read access) and cached by next/image.
        covers: { prefix: COVERS_PREFIX },
        // Ebooks: Payload's file route answers with a 60 second signed URL, and only after access.read passes.
        'book-files': { prefix: BOOK_FILES_PREFIX, signedDownloads: { expiresIn: 60 } },
      },
    }),
  ],
})
