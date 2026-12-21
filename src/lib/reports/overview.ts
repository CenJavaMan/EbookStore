import 'server-only'

import type { Payload } from 'payload'

import type { Order, User } from '@/payload-types'

/** What the owner should look at first. Counts only, each one answers "is there something to do?". */
export type Attention = {
  /** Payments that arrived after their order was closed: the money must be refunded at the provider. */
  latePayments: number
  /** Orders created but not yet paid and not yet expired. */
  openOrders: number
  /** Books saved as drafts (not on sale). */
  draftBooks: number
  /** Published books that have a PDF but no EPUB. */
  publishedWithoutEpub: number
}

export type RecentOrder = { id: number; orderNumber: string; status: string; total: number; currency: string; createdAt: string; customer: string }

const LIMIT = 2000

export async function getAttention(payload: Payload, now: Date = new Date()): Promise<Attention> {
  const [late, open, drafts, published, epubs] = await Promise.all([
    payload.count({ collection: 'payments', where: { status: { equals: 'late' } }, overrideAccess: true }),
    payload.count({ collection: 'orders', where: { and: [{ status: { equals: 'pending' } }, { expiresAt: { greater_than: now.toISOString() } }] }, overrideAccess: true }),
    payload.count({ collection: 'books', where: { status: { equals: 'draft' } }, overrideAccess: true }),
    payload.find({ collection: 'books', where: { status: { equals: 'published' } }, select: {}, limit: LIMIT, pagination: false, depth: 0, overrideAccess: true }),
    payload.find({ collection: 'book-files', where: { format: { equals: 'epub' } }, select: { book: true }, limit: LIMIT, pagination: false, depth: 0, overrideAccess: true }),
  ])
  const withEpub = new Set(epubs.docs.map((file) => (typeof file.book === 'object' ? file.book.id : file.book)))
  return {
    latePayments: late.totalDocs,
    openOrders: open.totalDocs,
    draftBooks: drafts.totalDocs,
    publishedWithoutEpub: published.docs.filter((book) => !withEpub.has(book.id)).length,
  }
}

/** The three numbers shown in the sidebar. Kept to plain counts: the sidebar is drawn on every admin page. */
export async function getNavCounts(payload: Payload, now: Date = new Date()): Promise<Pick<Attention, 'latePayments' | 'openOrders' | 'draftBooks'>> {
  const [late, open, drafts] = await Promise.all([
    payload.count({ collection: 'payments', where: { status: { equals: 'late' } }, overrideAccess: true }),
    payload.count({ collection: 'orders', where: { and: [{ status: { equals: 'pending' } }, { expiresAt: { greater_than: now.toISOString() } }] }, overrideAccess: true }),
    payload.count({ collection: 'books', where: { status: { equals: 'draft' } }, overrideAccess: true }),
  ])
  return { latePayments: late.totalDocs, openOrders: open.totalDocs, draftBooks: drafts.totalDocs }
}

export async function getRecentOrders(payload: Payload, limit = 8): Promise<RecentOrder[]> {
  const orders = await payload.find({ collection: 'orders', sort: '-createdAt', limit, depth: 1, overrideAccess: true })
  return orders.docs.map((order: Order) => {
    const user = typeof order.user === 'object' ? (order.user as User) : null
    return {
      id: order.id,
      orderNumber: order.orderNumber,
      status: order.status,
      total: order.total,
      currency: order.currency,
      createdAt: order.createdAt,
      customer: user?.name ?? 'Deleted account',
    }
  })
}
