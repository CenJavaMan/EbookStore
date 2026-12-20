import { APIError, ValidationError, type CollectionConfig } from 'payload'

import { isStaff } from '../access/index.ts'
import { BOOK_FILES_DIR } from '../lib/paths.ts'

const relationId = (value: unknown): number | string | undefined =>
  typeof value === 'object' && value !== null ? (value as { id: number | string }).id : (value as number | string | undefined)

const MIME_TO_FORMAT: Record<string, 'pdf' | 'epub'> = {
  'application/pdf': 'pdf',
  'application/epub+zip': 'epub',
}

/**
 * The actual ebook files (PDF and EPUB). One purchase unlocks both formats.
 *
 * SECURITY: read access is staff-only for now. Buyer access is granted in
 * phase 3 through entitlements (ownership checked on the server). These files
 * are never served statically, and PR4 moves them to a private R2 bucket
 * behind short-lived signed URLs.
 */
export const BookFiles: CollectionConfig = {
  slug: 'book-files',
  labels: { singular: 'Book file', plural: 'Book files' },
  admin: {
    group: 'Catalog',
    useAsTitle: 'filename',
    defaultColumns: ['filename', 'book', 'format', 'filesize', 'updatedAt'],
  },
  access: {
    read: isStaff,
    create: isStaff,
    update: isStaff,
    delete: isStaff,
  },
  upload: {
    staticDir: BOOK_FILES_DIR,
    mimeTypes: Object.keys(MIME_TO_FORMAT),
    // Not images: no resizing, cropping or thumbnails.
    focalPoint: false,
    crop: false,
    displayPreview: false,
  },
  hooks: {
    beforeValidate: [
      // Derive the format from the detected file type and allow one file per format per book.
      async ({ data, originalDoc, req }) => {
        const mimeType: string | undefined = data?.mimeType ?? originalDoc?.mimeType
        const format = mimeType ? MIME_TO_FORMAT[mimeType] : undefined
        if (!format) {
          throw new ValidationError({
            errors: [{ message: 'Only PDF and EPUB files are allowed.', path: 'file' }],
          })
        }

        const bookId = relationId(data?.book ?? originalDoc?.book)
        if (bookId) {
          const { totalDocs } = await req.payload.count({
            collection: 'book-files',
            where: {
              and: [
                { book: { equals: bookId } },
                { format: { equals: format } },
                ...(originalDoc?.id ? [{ id: { not_equals: originalDoc.id } }] : []),
              ],
            },
            overrideAccess: true,
            req,
          })
          if (totalDocs > 0) {
            throw new ValidationError({
              errors: [
                { message: `This book already has a ${format.toUpperCase()} file. Delete it first.`, path: 'book' },
              ],
            })
          }
        }
        return { ...data, format }
      },
    ],
    beforeDelete: [
      // A live book must always keep at least one file.
      async ({ id, req, context }) => {
        if (context?.cascadeFromBook) return
        const file = await req.payload.findByID({
          collection: 'book-files',
          id,
          depth: 0,
          overrideAccess: true,
          req,
        })
        const bookId = relationId(file.book)
        if (bookId === undefined) return
        const book = await req.payload
          .findByID({ collection: 'books', id: bookId, depth: 0, overrideAccess: true, req })
          .catch(() => null)
        if (book?.status !== 'published') return
        const { totalDocs } = await req.payload.count({
          collection: 'book-files',
          where: { and: [{ book: { equals: bookId } }, { id: { not_equals: id } }] },
          overrideAccess: true,
          req,
        })
        if (totalDocs === 0) {
          throw new APIError('Unpublish the book before removing its last file.', 400, null, true)
        }
      },
    ],
  },
  fields: [
    {
      name: 'book',
      type: 'relationship',
      relationTo: 'books',
      required: true,
      index: true,
      access: { update: () => false }, // a file never moves to another book
    },
    {
      name: 'format',
      type: 'select',
      options: [
        { label: 'PDF', value: 'pdf' },
        { label: 'EPUB', value: 'epub' },
      ],
      index: true,
      admin: { readOnly: true, description: 'Detected automatically from the uploaded file.' },
    },
  ],
}
