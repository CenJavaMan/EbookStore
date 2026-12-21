import 'server-only'

import config from '@payload-config'
import { getPayload } from 'payload'

import { canAccessBookFile } from '@/access/downloads'
import { toCatalogBook, type CatalogBook } from '@/lib/catalog'
import { SLUG_PATTERN } from '@/lib/slugify'
import type { Book, BookFile, User } from '@/payload-types'

export const BOOK_FORMATS = ['pdf', 'epub'] as const
export type BookFormat = (typeof BOOK_FORMATS)[number]

export const isBookFormat = (value: unknown): value is BookFormat =>
  typeof value === 'string' && (BOOK_FORMATS as readonly string[]).includes(value)

export const SHELVES = ['want_to_read', 'finished'] as const
export type Shelf = (typeof SHELVES)[number]
export const isShelf = (value: unknown): value is Shelf => typeof value === 'string' && (SHELVES as readonly string[]).includes(value)

export type LibraryBook = { book: CatalogBook; formats: BookFormat[]; grantedAt: string; shelf: Shelf | null; downloadedAt: string | null }

/**
 * The books this account owns, newest purchase first.
 *
 * Ownership comes from ACTIVE entitlements, read as the user (they can only ever see their own). The books
 * themselves are then loaded by id regardless of status: someone who paid keeps their book even if the owner
 * later unpublishes it from the shop.
 */
export async function listLibrary(user: User): Promise<LibraryBook[]> {
  const payload = await getPayload({ config })
  const entitlements = await payload.find({
    collection: 'entitlements',
    where: { and: [{ user: { equals: user.id } }, { status: { equals: 'active' } }] },
    sort: '-grantedAt',
    limit: 1000,
    pagination: false,
    depth: 0,
    overrideAccess: false,
    user,
  })
  const bookIds = entitlements.docs.map((row) => (typeof row.book === 'object' ? row.book.id : row.book))
  if (bookIds.length === 0) return []

  const [books, files] = await Promise.all([
    payload.find({ collection: 'books', where: { id: { in: bookIds } }, limit: bookIds.length, pagination: false, depth: 1, overrideAccess: true }),
    payload.find({
      collection: 'book-files',
      where: { book: { in: bookIds } },
      limit: bookIds.length * BOOK_FORMATS.length,
      pagination: false,
      depth: 0,
      select: { book: true, format: true },
      overrideAccess: true,
    }),
  ])
  const byId = new Map<number, Book>(books.docs.map((book) => [book.id, book]))
  const formatsOf = new Map<number, BookFormat[]>()
  for (const file of files.docs) {
    const id = typeof file.book === 'object' ? file.book.id : file.book
    if (isBookFormat(file.format)) formatsOf.set(id, [...(formatsOf.get(id) ?? []), file.format])
  }
  return entitlements.docs.flatMap((row) => {
    const id = typeof row.book === 'object' ? row.book.id : row.book
    const book = byId.get(id)
    if (!book) return []
    const formats = BOOK_FORMATS.filter((format) => formatsOf.get(id)?.includes(format))
    return [{ book: toCatalogBook(book), formats, grantedAt: row.grantedAt, shelf: isShelf(row.shelf) ? row.shelf : null, downloadedAt: row.downloadedAt ?? null }]
  })
}

/** The user's ownership row for a book, only while it is active (never for a refunded or unknown book). */
async function activeEntitlement(userId: number, bookId: number) {
  const payload = await getPayload({ config })
  const found = await payload.find({
    collection: 'entitlements',
    where: { and: [{ user: { equals: userId } }, { book: { equals: bookId } }, { status: { equals: 'active' } }] },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  return { payload, entitlement: found.docs[0] ?? null }
}

/** Puts a book on the user's "want to read" or "finished" list, or takes it off (null). Owned books only. */
export async function setShelf(user: User, bookId: number, shelf: Shelf | null): Promise<boolean> {
  const { payload, entitlement } = await activeEntitlement(user.id, bookId)
  if (!entitlement) return false
  await payload.update({ collection: 'entitlements', id: entitlement.id, data: { shelf }, overrideAccess: true })
  return true
}

export async function getShelf(user: User, bookId: number): Promise<Shelf | null> {
  const { entitlement } = await activeEntitlement(user.id, bookId)
  return entitlement && isShelf(entitlement.shelf) ? entitlement.shelf : null
}

/** Remembers that the owner saved a copy of the book. Does nothing for accounts that do not own it. */
export async function markDownloaded(user: User, bookId: number, now: Date = new Date()): Promise<void> {
  const { payload, entitlement } = await activeEntitlement(user.id, bookId)
  if (!entitlement) return
  await payload.update({ collection: 'entitlements', id: entitlement.id, data: { downloadedAt: now.toISOString() }, overrideAccess: true })
}

export type OwnedFile = { book: Pick<Book, 'id' | 'slug' | 'title' | 'authors'>; file: BookFile }

/**
 * The file this user may read or download, or null. Null covers every reason alike (no such book, no such
 * format, not owned), so the answer never reveals which books or files exist.
 */
export async function getOwnedFile(user: User, slug: string, format: string): Promise<OwnedFile | null> {
  if (!SLUG_PATTERN.test(slug) || slug.length > 120 || !isBookFormat(format)) return null
  const payload = await getPayload({ config })
  const found = await payload.find({ collection: 'books', where: { slug: { equals: slug } }, limit: 1, depth: 0, overrideAccess: true })
  const book = found.docs[0]
  if (!book) return null
  if (!(await canAccessBookFile({ user, bookId: book.id, payload }))) return null
  const files = await payload.find({
    collection: 'book-files',
    where: { and: [{ book: { equals: book.id } }, { format: { equals: format } }] },
    limit: 1,
    depth: 0,
    overrideAccess: true,
    showHiddenFields: true, // the object's storage folder (_objectKey) is a hidden field
  })
  const file = files.docs[0]
  return file ? { book: { id: book.id, slug: book.slug, title: book.title, authors: book.authors }, file } : null
}

/** Which formats exist for a book the user may access (used by the reader to offer the other format). */
export async function listFormats(bookId: number): Promise<BookFormat[]> {
  const payload = await getPayload({ config })
  const files = await payload.find({ collection: 'book-files', where: { book: { equals: bookId } }, limit: 10, pagination: false, depth: 0, select: { format: true }, overrideAccess: true })
  return BOOK_FORMATS.filter((format) => files.docs.some((file) => file.format === format))
}
