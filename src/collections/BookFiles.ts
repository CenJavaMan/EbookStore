import { APIError, ValidationError, type CollectionConfig, type Endpoint } from 'payload'

import { canAccessBookFile } from '../access/downloads.ts'
import { isStaff } from '../access/index.ts'
import { revalidateCatalogAfterChange, revalidateCatalogAfterDelete } from '../lib/catalog/revalidate.ts'
import { relationId } from '../lib/relation.ts'
import { createBookFileUrl, type SignedUrlPurpose } from '../lib/storage/signed-url.ts'
import { both, say } from '../fields/admin-cells.ts'

const MIME_TO_FORMAT: Record<string, 'pdf' | 'epub'> = {
  'application/pdf': 'pdf',
  'application/epub+zip': 'epub',
}

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })

/**
 * GET /api/book-files/:id/download?purpose=download|read
 *
 * Returns a short-lived signed URL for the file. The server decides whether
 * this user may have it (see canAccessBookFile) BEFORE any URL is minted.
 * Missing files and files the user may not access answer identically (404) so
 * ids cannot be probed.
 */
const downloadEndpoint: Endpoint = {
  path: '/:id/download',
  method: 'get',
  handler: async (req) => {
    if (!req.user) return json({ error: 'Authentication required.' }, 401)

    const purpose = req.searchParams.get('purpose') ?? 'download'
    if (purpose !== 'download' && purpose !== 'read') {
      return json({ error: 'purpose must be "download" or "read".' }, 400)
    }

    const id = req.routeParams?.id
    if (typeof id !== 'string' || !/^\d+$/.test(id)) return json({ error: 'File not found.' }, 404)

    // Ownership is checked explicitly below, so the lookup itself bypasses collection access.
    const file = await req.payload
      .findByID({ collection: 'book-files', id, depth: 0, overrideAccess: true, showHiddenFields: true })
      .catch(() => null)
    const bookId = file ? relationId(file.book) : undefined
    if (!file || bookId === undefined) return json({ error: 'File not found.' }, 404)

    const allowed = await canAccessBookFile({ user: req.user, bookId, payload: req.payload })
    if (!allowed) return json({ error: 'File not found.' }, 404)

    const book = await req.payload
      .findByID({ collection: 'books', id: bookId, depth: 0, overrideAccess: true })
      .catch(() => null)
    const downloadName = `${book?.slug ?? 'ebook'}.${file.format ?? 'bin'}`

    const signed = await createBookFileUrl({ file, downloadName, purpose: purpose as SignedUrlPurpose })
    return json({ ...signed, filename: downloadName })
  },
}

/**
 * The actual ebook files (PDF and EPUB). One purchase unlocks both formats.
 *
 * SECURITY: files live in a PRIVATE bucket. Collection read access is staff-only,
 * and buyers receive files only through the download endpoint above, after an
 * ownership check. Even Payload's own file route redirects to a 60 second signed
 * URL (see payload.config.ts). Nothing is served statically.
 */
export const BookFiles: CollectionConfig = {
  slug: 'book-files',
  labels: { singular: both('Ebook file', 'File ebook'), plural: both('Ebook files', 'File ebook') },
  admin: {
    group: both('Catalog', 'Katalog'),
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
    mimeTypes: Object.keys(MIME_TO_FORMAT),
    // Not images: no resizing, cropping or thumbnails.
    focalPoint: false,
    crop: false,
    displayPreview: false,
  },
  endpoints: [downloadEndpoint],
  hooks: {
    afterChange: [revalidateCatalogAfterChange],
    afterDelete: [revalidateCatalogAfterDelete],
    beforeValidate: [
      // Derive the format from the detected file type and allow one file per format per book.
      async ({ data, originalDoc, req }) => {
        const mimeType: string | undefined = data?.mimeType ?? originalDoc?.mimeType
        const format = mimeType ? MIME_TO_FORMAT[mimeType] : undefined
        if (!format) {
          throw new ValidationError({
            errors: [{ message: say(req, 'Only PDF and EPUB files are allowed.', 'Hanya file PDF dan EPUB yang diizinkan.'), path: 'file' }],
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
                { message: say(req, `This book already has a ${format.toUpperCase()} file. Delete it first.`, `Buku ini sudah punya file ${format.toUpperCase()}. Hapus dulu file itu.`), path: 'book' },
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
          throw new APIError(say(req, 'Unpublish the book before removing its last file.', 'Batalkan penerbitan buku sebelum menghapus file terakhirnya.'), 400, null, true)
        }
      },
    ],
  },
  fields: [
    {
      name: 'book', label: both('Book', 'Buku'),
      type: 'relationship',
      relationTo: 'books',
      required: true,
      index: true,
      access: { update: () => false }, // a file never moves to another book
    },
    {
      name: 'format', label: both('Format', 'Format'),
      type: 'select',
      options: [
        { label: 'PDF', value: 'pdf' },
        { label: 'EPUB', value: 'epub' },
      ],
      index: true,
      admin: { readOnly: true },
    },
  ],
}
