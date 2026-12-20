import path from 'path'

/**
 * Local upload directories (development and tests).
 * Both are gitignored and live OUTSIDE /public, so nothing here is served
 * statically. Files are only reachable through Payload's access-controlled routes.
 * PR4 moves ebook files to a private Cloudflare R2 bucket.
 */
export const COVERS_DIR = path.resolve(process.env.UPLOADS_DIR || 'uploads', 'covers')
export const BOOK_FILES_DIR = path.resolve(
  process.env.PRIVATE_UPLOADS_DIR || 'private-uploads',
  'book-files',
)
