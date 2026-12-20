import { postgresAdapter } from '@payloadcms/db-postgres'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import path from 'path'
import { buildConfig } from 'payload'
import { fileURLToPath } from 'url'
import sharp from 'sharp'

import { BookFiles } from './collections/BookFiles.ts'
import { Books } from './collections/Books.ts'
import { Categories } from './collections/Categories.ts'
import { Covers } from './collections/Covers.ts'
import { Users } from './collections/Users.ts'

const serverURL = process.env.NEXT_PUBLIC_SERVER_URL || 'http://localhost:3000'

const filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(filename)

export default buildConfig({
  admin: {
    user: Users.slug,
    importMap: {
      baseDir: path.resolve(dirname),
    },
  },
  serverURL,
  // Cookie-authenticated requests are only accepted from our own origin.
  cors: [serverURL],
  csrf: [serverURL],
  collections: [Users, Categories, Covers, Books, BookFiles],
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
    },
  }),
  sharp,
  plugins: [],
})
