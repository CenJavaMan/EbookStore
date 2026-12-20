import 'server-only'

import config from '@payload-config'
import { commitTransaction, createLocalReq, getPayload, initTransaction, killTransaction } from 'payload'

import type { Currency } from '@/lib/currency'
import { MAX_CART_ITEMS } from '@/lib/cart/limits'
import type { Order, OrderItem, User } from '@/payload-types'

import { generateOrderNumber, MAX_PENDING_ORDERS, ORDER_NUMBER_PATTERN, ORDER_TTL_MS } from './constants'
import { lockOrder } from '@/lib/payments/process'

import { listOwnedBookIds } from './ownership'

/**
 * Checkout and order reads. Everything that decides money happens here, on the server:
 * the client only says "check out"; the books come from the buyer's stored cart and the
 * prices from the catalog at this moment.
 */

export type CheckoutFailure = 'not-buyer' | 'empty' | 'too-many-pending'
export type CheckoutResult = { ok: true; orderNumber: string; reused: boolean } | { ok: false; reason: CheckoutFailure }

const bookIdOf = (value: number | { id: number }): number => (typeof value === 'object' ? value.id : value)

/**
 * Marks this user's unpaid orders that passed their deadline as expired.
 * Called whenever orders are read or created, so no background job is needed for correctness.
 */
export async function expireStaleOrders(userId: number): Promise<void> {
  const payload = await getPayload({ config })
  await payload.update({
    collection: 'orders',
    where: { and: [{ user: { equals: userId } }, { status: { equals: 'pending' } }, { expiresAt: { less_than: new Date().toISOString() } }] },
    data: { status: 'expired' },
    overrideAccess: true, // system transition, not an action by the user
  })
}

export async function createOrderFromCart(user: User, currency: Currency): Promise<CheckoutResult> {
  // Only customers buy. The owner and superadmin manage the store; their test purchases would pollute reports.
  if (user.role !== 'buyer') return { ok: false, reason: 'not-buyer' }

  const payload = await getPayload({ config })
  await expireStaleOrders(user.id)

  const cart = await payload.find({
    collection: 'cart-items',
    where: { user: { equals: user.id } },
    limit: MAX_CART_ITEMS,
    pagination: false,
    depth: 0,
    overrideAccess: false,
    user,
  })
  const cartIds = cart.docs.map((row) => bookIdOf(row.book))
  if (cartIds.length === 0) return { ok: false, reason: 'empty' }

  const [books, owned] = await Promise.all([
    // No user on purpose: the public read rule returns published books only.
    payload.find({ collection: 'books', where: { id: { in: cartIds } }, limit: cartIds.length, pagination: false, depth: 0, overrideAccess: false }),
    listOwnedBookIds(user.id),
  ])

  // Books that are not on sale in this currency, or that the buyer already owns, are skipped.
  const lines = books.docs.flatMap((book) => {
    const price = book.prices.find((p) => p.currency === currency)
    if (!price || owned.has(book.id)) return []
    return [{ book, amount: price.amount }]
  })
  if (lines.length === 0) return { ok: false, reason: 'empty' }
  const total = lines.reduce((sum, line) => sum + line.amount, 0)
  const key = lines.map((line) => line.book.id).sort((a, b) => a - b).join(',')

  // A double click, a refresh or a second tab must not create a second order for the same basket.
  const pending = await payload.find({
    collection: 'orders',
    where: { and: [{ user: { equals: user.id } }, { status: { equals: 'pending' } }] },
    limit: MAX_PENDING_ORDERS + 1,
    pagination: false,
    depth: 0,
    overrideAccess: true,
  })
  for (const order of pending.docs) {
    if (order.currency !== currency || order.total !== total) continue
    const items = await payload.find({ collection: 'order-items', where: { order: { equals: order.id } }, limit: MAX_CART_ITEMS, pagination: false, depth: 0, overrideAccess: true })
    const orderKey = items.docs.map((item) => bookIdOf(item.book)).sort((a, b) => a - b).join(',')
    if (orderKey === key) return { ok: true, orderNumber: order.orderNumber, reused: true }
  }
  if (pending.docs.length >= MAX_PENDING_ORDERS) return { ok: false, reason: 'too-many-pending' }

  // The order and its lines are written in one transaction: either all of it exists or none of it.
  const expiresAt = new Date(Date.now() + ORDER_TTL_MS).toISOString()
  for (let attempt = 0; attempt < 3; attempt++) {
    const orderNumber = generateOrderNumber()
    const req = await createLocalReq({}, payload)
    const started = await initTransaction(req)
    try {
      const order = await payload.create({
        collection: 'orders',
        data: { orderNumber, user: user.id, status: 'pending', currency, total, expiresAt },
        overrideAccess: true, // creating orders is closed to every API caller; this function is the only writer
        req,
      })
      for (const { book, amount } of lines) {
        await payload.create({
          collection: 'order-items',
          data: { order: order.id, book: book.id, title: book.title, authors: book.authors.join(', '), unitAmount: amount },
          overrideAccess: true,
          req,
        })
      }
      if (started) await commitTransaction(req)
      return { ok: true, orderNumber, reused: false }
    } catch (error) {
      if (started) await killTransaction(req)
      const message = error instanceof Error ? error.message : ''
      // A clash on the random order number is astronomically unlikely; try once more with a new one.
      if (/order_number|unique|duplicate/i.test(message) && attempt < 2) continue
      throw error
    }
  }
  throw new Error('Could not allocate an order number.')
}

export type OrderWithItems = { order: Order; items: OrderItem[] }

/** The signed-in user's order, or null. Another user's order number looks exactly like one that does not exist. */
export async function getOrderForUser(user: User, orderNumber: string): Promise<OrderWithItems | null> {
  if (!ORDER_NUMBER_PATTERN.test(orderNumber)) return null
  await expireStaleOrders(user.id)
  const payload = await getPayload({ config })
  const found = await payload.find({
    collection: 'orders',
    where: { and: [{ orderNumber: { equals: orderNumber } }, { user: { equals: user.id } }] },
    limit: 1,
    depth: 0,
    overrideAccess: false,
    user,
  })
  const order = found.docs[0]
  if (!order) return null
  const items = await payload.find({
    collection: 'order-items',
    where: { order: { equals: order.id } },
    sort: 'createdAt',
    limit: MAX_CART_ITEMS,
    pagination: false,
    depth: 0,
    overrideAccess: false,
    user,
  })
  return { order, items: items.docs }
}

export type OrderSummary = { order: Order; itemCount: number }

export async function listOrdersForUser(user: User): Promise<OrderSummary[]> {
  await expireStaleOrders(user.id)
  const payload = await getPayload({ config })
  const orders = await payload.find({
    collection: 'orders',
    where: { user: { equals: user.id } },
    sort: '-createdAt',
    limit: 100,
    pagination: false,
    depth: 0,
    overrideAccess: false,
    user,
  })
  if (orders.docs.length === 0) return []
  const items = await payload.find({
    collection: 'order-items',
    where: { order: { in: orders.docs.map((o) => o.id) } },
    limit: 5000,
    pagination: false,
    depth: 0,
    overrideAccess: false,
    user,
  })
  const counts = new Map<number, number>()
  for (const item of items.docs) counts.set(bookIdOf(item.order), (counts.get(bookIdOf(item.order)) ?? 0) + 1)
  return orders.docs.map((order) => ({ order, itemCount: counts.get(order.id) ?? 0 }))
}

/** The buyer cancels one of their own unpaid orders. Returns false if there is nothing to cancel. */
export async function cancelOrder(user: User, orderNumber: string): Promise<boolean> {
  const found = await getOrderForUser(user, orderNumber)
  if (!found || found.order.status !== 'pending') return false
  const payload = await getPayload({ config })
  const req = await createLocalReq({}, payload)
  const started = await initTransaction(req)
  try {
    await lockOrder(payload, req, found.order.id)
    // Re-read under the lock: a payment may have been confirmed a moment ago.
    const current = await payload.findByID({ collection: 'orders', id: found.order.id, depth: 0, overrideAccess: true, req })
    if (current.status !== 'pending') {
      if (started) await killTransaction(req)
      return false
    }
    await payload.update({ collection: 'orders', id: current.id, data: { status: 'cancelled' }, overrideAccess: true, req })
    // The buyer no longer intends to pay: close the open payment so its page cannot be used any more.
    await payload.update({
      collection: 'payments',
      where: { and: [{ order: { equals: current.id } }, { status: { equals: 'pending' } }] },
      data: { status: 'expired' },
      overrideAccess: true,
      req,
    })
    if (started) await commitTransaction(req)
    return true
  } catch (error) {
    if (started) await killTransaction(req)
    throw error
  }
}
