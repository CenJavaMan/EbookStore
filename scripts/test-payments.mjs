/**
 * Black-box test for payments (PR8, simulator provider): the webhook is the only thing that changes an order,
 * it must be signed, it is idempotent under replays and parallel delivery, order + entitlements change in one
 * transaction, and a redirect back from the "gateway" grants nothing.
 * Run through the test runner:
 *
 *   npm test -- payments
 */
import { randomBytes } from 'node:crypto'

import pg from 'pg'

import { api, BASE, check, createBook, email, login, mkUser, PASSWORD, summary } from './lib/helpers.mjs'
import { hasField, Session, submitForm } from './lib/web.mjs'
import { DEV_WEBHOOK_SECRET, SIGNATURE_HEADER, signBody } from '../src/lib/payments/signature.ts'

console.log(`Testing ${BASE}\n`)

const SECRET = process.env.PAYMENT_WEBHOOK_SECRET || DEV_WEBHOOK_SECRET
const db = new pg.Client({ connectionString: process.env.DATABASE_URL })
await db.connect()
const sql = async (text, params = []) => (await db.query(text, params)).rows

const orderNumberOf = (res) => res.location?.match(/\/orders\/(CS-[0-9A-HJKMNP-TV-Z]{10})/)?.[1] ?? null
const isCheckoutForm = (f) => f.inputs.some((i) => i.name?.startsWith('$ACTION_ID')) && !hasField('bookId')(f) && !f.buttons.some((b) => b.name === 'locale')
const checkout = (s) => submitForm(s, '/cart', isCheckoutForm)
const addBook = (s, book) => submitForm(s, `/books/${book.slug}`, hasField('bookId', book.id), {})
const payForm = (f) => hasField('orderNumber')(f) && f.html.includes('Pay now')
const cancelForm = (f) => hasField('orderNumber')(f) && f.html.includes('Cancel order')
const simForm = (outcome) => (f) => hasField('outcome', outcome)(f)

// --- setup ---------------------------------------------------------------------------
const first = await api('/api/users/first-register', { method: 'POST', body: mkUser('superadmin') })
if (!first.ok) {
  console.log('Could not create the administrator', JSON.stringify(first.json))
  process.exit(2)
}
const superToken = first.json.token
await api('/api/users', { method: 'POST', token: superToken, body: mkUser('owner', { role: 'owner' }) })
const ownerToken = await login('owner')
const mk = async (title, prices) => {
  const r = await createBook(ownerToken, { title, prices, publish: true })
  if (!r.ok) throw new Error(`could not create ${title}: ${JSON.stringify(r.json)}`)
  return { id: r.doc.id, slug: r.doc.slug }
}
const price = (usd) => [{ currency: 'IDR', amount: usd * 100 }, { currency: 'USD', amount: usd }]
const A = await mk('Alpha Tales', price(1000))
const B = await mk('Beta Guide', price(850))
const C = await mk('Gamma Notes', price(1500))
const D = await mk('Delta Bakes', price(700))
const E = await mk('Epsilon Eats', price(500))
console.log('Setup: five published books\n')

async function makeBuyer(label) {
  await api('/api/users', { method: 'POST', body: mkUser(label) })
  const r = await api('/api/users/login', { method: 'POST', body: { email: email(label), password: PASSWORD } })
  const s = new Session({ locale: 'en' })
  await submitForm(s, '/login', hasField('email'), { email: email(label), password: PASSWORD })
  return { s, id: r.json.user.id, token: r.json.token }
}
/** A buyer with a pending order for the given books. */
async function pendingOrder(label, books) {
  const buyer = await makeBuyer(label)
  for (const book of books) await addBook(buyer.s, book)
  const number = orderNumberOf(await checkout(buyer.s))
  const [order] = await sql('select * from orders where order_number = $1', [number])
  return { ...buyer, number, order }
}
const startPayment = async (buyer) => {
  const page = await buyer.s.get(`/orders/${buyer.number}`)
  const res = await submitForm(buyer.s, `/orders/${buyer.number}`, payForm, {}, { page })
  const [payment] = await sql('select * from payments where order_id = $1 order by id desc limit 1', [buyer.order.id])
  return { res, payment }
}
const orderOf = async (number) => (await sql('select * from orders where order_number = $1', [number]))[0]
const entitlementsOf = (userId) => sql('select * from entitlements where user_id = $1 order by id', [userId])

/** Posts a webhook event the way a gateway would. */
async function send(payment, type, { id = `evt_${randomBytes(8).toString('hex')}`, amount, currency, occurredAt, sign = true, secret = SECRET, timestamp, raw } = {}) {
  const body =
    raw ??
    JSON.stringify({ id, type, reference: payment.reference, amount: amount ?? Number(payment.amount), currency: currency ?? payment.currency, occurredAt: occurredAt ?? new Date().toISOString() })
  const headers = { 'Content-Type': 'application/json' }
  if (sign) headers[SIGNATURE_HEADER] = signBody(secret, body, timestamp)
  const res = await fetch(`${BASE}/webhooks/payments/simulator`, { method: 'POST', headers, body })
  return { status: res.status, json: await res.json().catch(() => null), id }
}

// --- the webhook refuses anything unsigned -----------------------------------------------
console.log('Webhook signature')
const probe = await pendingOrder('probe', [E])
const { res: probeRes, payment: probePay } = await startPayment(probe)
check('"Pay now" opens the provider page', probeRes.status === 303 && probeRes.location === `/pay/simulator/${probePay?.reference}`, `${probeRes.status} ${probeRes.location}`)
check('the stored payment matches the order (server-side amount and currency)', Number(probePay.amount) === Number(probe.order.total) && probePay.currency === probe.order.currency && probePay.status === 'pending')

const unsigned = await send(probePay, 'payment.succeeded', { sign: false })
check('an unsigned request is refused (401)', unsigned.status === 401, String(unsigned.status))
const wrongSecret = await send(probePay, 'payment.succeeded', { secret: 'not-the-secret' })
check('a wrong signature is refused (401)', wrongSecret.status === 401)
const stale = await send(probePay, 'payment.succeeded', { timestamp: Math.floor(Date.now() / 1000) - 3600 })
check('a signature older than five minutes is refused, so captured requests cannot be replayed later', stale.status === 401)
const goodBody = JSON.stringify({ id: 'evt_tamper', type: 'payment.succeeded', reference: probePay.reference, amount: Number(probePay.amount), currency: probePay.currency, occurredAt: new Date().toISOString() })
const tampered = await fetch(`${BASE}/webhooks/payments/simulator`, { method: 'POST', headers: { [SIGNATURE_HEADER]: signBody(SECRET, goodBody) }, body: goodBody.replace('succeeded', 'refunded') })
check('changing the body after signing is detected (401)', tampered.status === 401)
check('the order is still pending after all of that', (await orderOf(probe.number)).status === 'pending')
check('malformed JSON with a valid signature is a 400', (await send(probePay, 'x', { raw: '{nope' })).status === 400)
check('an unknown event type is a 400', (await send(probePay, 'payment.hacked')).status === 400)
check('a negative amount is a 400', (await send(probePay, 'payment.succeeded', { amount: -5 })).status === 400)
const huge = await fetch(`${BASE}/webhooks/payments/simulator`, { method: 'POST', headers: { [SIGNATURE_HEADER]: signBody(SECRET, 'x'.repeat(40000)) }, body: 'x'.repeat(40000) })
check('an oversized body is refused (413)', huge.status === 413, String(huge.status))
check('GET is not allowed', (await fetch(`${BASE}/webhooks/payments/simulator`)).status === 405)
check('an unknown provider is a 404', (await fetch(`${BASE}/webhooks/payments/nope`, { method: 'POST', body: '{}' })).status === 404)
const unknownRef = await send({ reference: 'sim_000000000000000000000000', amount: 1, currency: 'USD' }, 'payment.succeeded')
check('a signed event for an unknown payment is acknowledged and ignored', unknownRef.status === 200 && unknownRef.json?.status === 'ignored', JSON.stringify(unknownRef.json))

// --- starting a payment ------------------------------------------------------------------
console.log('\nStarting a payment')
const again = await startPayment(probe)
check('clicking "Pay now" twice reuses the same payment', again.payment.reference === probePay.reference && (await sql('select 1 from payments where order_id = $1', [probe.order.id])).length === 1)
const stranger = await makeBuyer('stranger')
const probePage = await probe.s.get(`/orders/${probe.number}`)
await submitForm(stranger.s, `/orders/${probe.number}`, payForm, {}, { page: probePage }).catch(() => null)
check("another buyer cannot start a payment for this order", (await sql('select 1 from payments where order_id = $1', [probe.order.id])).length === 1)
const simPage = await new Session({ locale: 'en' }).get(`/pay/simulator/${probePay.reference}`)
check('the simulator page shows the stored total and status', simPage.status === 200 && simPage.html.includes('Simulated payment') && simPage.html.includes('$5.00') && simPage.html.includes('pending'))
check('a malformed reference is a 404', (await new Session({ locale: 'en' }).get('/pay/simulator/not-a-reference')).status === 404)
check('payments and events are closed to the API for guests and writes', (await api('/api/payments')).status === 403 && (await api('/api/payments', { method: 'POST', token: superToken, body: {} })).status === 403 && (await api('/api/payment-events', { method: 'POST', token: ownerToken, body: {} })).status === 403)
check('the owner can read payments', (await api('/api/payments', { token: ownerToken })).ok)

// --- a redirect grants nothing ------------------------------------------------------------
console.log('\nRedirect success grants nothing')
const sneaky = await pendingOrder('sneaky', [B])
await startPayment(sneaky)
const back = await sneaky.s.get(`/orders/${sneaky.number}?returned=1&status=success&payment=paid&paid=true`)
check('opening the "return" URL while unpaid leaves the order pending and says we are waiting', (await orderOf(sneaky.number)).status === 'pending' && back.html.includes('Waiting for the payment provider'))
check('and grants no entitlement', (await entitlementsOf(sneaky.id)).length === 0)

// --- paying ---------------------------------------------------------------------------------
console.log('\nPaying through the simulator page')
const buyer = await pendingOrder('payer', [A, C])
await addBook(buyer.s, D) // added after checkout: must stay in the cart when the order is paid
const { payment: pay1 } = await startPayment(buyer)
const guestSim = new Session({ locale: 'en' })
const paid = await submitForm(guestSim, `/pay/simulator/${pay1.reference}`, simForm('succeed'))
check('the simulated gateway sends a signed webhook and the buyer is returned to the order', paid.status === 303 && paid.location?.startsWith(`/orders/${buyer.number}`), `${paid.status} ${paid.location}`)
const orderPaid = await orderOf(buyer.number)
check('the order is paid with a paid_at timestamp', orderPaid.status === 'paid' && orderPaid.paid_at !== null)
check('the payment is marked succeeded', (await sql('select status from payments where id = $1', [pay1.id]))[0].status === 'succeeded')
const ents = await entitlementsOf(buyer.id)
check('both books were unlocked in the same step', ents.length === 2 && ents.every((e) => e.status === 'active' && e.order_id === orderPaid.id) && [A.id, C.id].every((id) => ents.some((e) => e.book_id === id)))
const cartAfter = await buyer.s.get('/cart')
check('the bought books left the cart, the others stayed', !cartAfter.html.includes('Alpha Tales') && !cartAfter.html.includes('Gamma Notes') && cartAfter.html.includes('Delta Bakes'))
const [evt] = await sql("select * from payment_events where reference = $1 and type = 'payment.succeeded'", [pay1.reference])
check('the event was recorded with its outcome', evt?.outcome.startsWith('applied'), evt?.outcome)
const paidPage = await buyer.s.get(`/orders/${buyer.number}`)
check('the order page shows Paid and no payment buttons', paidPage.html.includes('Paid') && !paidPage.html.includes('Pay now') && !paidPage.html.includes('Cancel order'))
const fileOfA = (await api(`/api/book-files?where[book][equals]=${A.id}`, { token: ownerToken })).json.docs[0].id
const dl = await api(`/api/book-files/${fileOfA}/download`, { token: buyer.token })
check('the buyer can now get a signed download URL', dl.ok && dl.json.url.includes('X-Amz-Signature'), String(dl.status))
const fileOfD = (await api(`/api/book-files?where[book][equals]=${D.id}`, { token: ownerToken })).json.docs[0].id
check('but not for a book they did not buy', (await api(`/api/book-files/${fileOfD}/download`, { token: buyer.token })).status === 404)
check('the simulator page is no longer payable but offers a refund', await (async () => {
  const p = await guestSim.get(`/pay/simulator/${pay1.reference}`)
  return p.html.includes('succeeded') && !p.html.includes('Pay (simulate success)') && p.html.includes('Simulate a refund')
})())

// --- idempotency ------------------------------------------------------------------------------
console.log('\nReplays and parallel delivery')
const rep = await pendingOrder('replay', [A, B])
const { payment: repPay } = await startPayment(rep)
const eventId = 'evt_replay_fixed'
const burst = await Promise.all(Array.from({ length: 6 }, () => send(repPay, 'payment.succeeded', { id: eventId })))
const statuses = burst.map((r) => r.json?.status).sort()
check('six identical deliveries: exactly one is applied, the rest are acknowledged as duplicates', burst.every((r) => r.status === 200) && statuses.filter((s) => s === 'applied').length === 1 && statuses.filter((s) => s === 'duplicate').length === 5, JSON.stringify(statuses))
check('exactly one event row exists', (await sql('select 1 from payment_events where event_id = $1', [eventId])).length === 1)
check('each book is unlocked exactly once', (await entitlementsOf(rep.id)).length === 2)
const replayLater = await send(repPay, 'payment.succeeded', { id: eventId })
check('a replay later is still a duplicate', replayLater.json?.status === 'duplicate')

const dup = await pendingOrder('dupids', [C])
const { payment: dupPay } = await startPayment(dup)
const two = await Promise.all([send(dupPay, 'payment.succeeded'), send(dupPay, 'payment.succeeded')])
check('two different events for the same payment: one applies, one is ignored', two.map((r) => r.json?.status).sort().join() === 'applied,ignored', JSON.stringify(two.map((r) => r.json)))
check('still one entitlement', (await entitlementsOf(dup.id)).length === 1)

console.log('\nConflicting events arriving together')
let consistent = true
let sawPaid = 0
let sawExpired = 0
for (let i = 0; i < 4; i++) {
  const race = await pendingOrder(`race${i}`, [D])
  const { payment: racePay } = await startPayment(race)
  await Promise.all([send(racePay, 'payment.succeeded'), send(racePay, 'payment.expired')])
  const status = (await orderOf(race.number)).status
  const ent = (await entitlementsOf(race.id)).length
  const payStatus = (await sql('select status from payments where id = $1', [racePay.id]))[0].status
  if (status === 'paid') sawPaid++
  if (status === 'expired') sawExpired++
  if (!((status === 'paid' && ent === 1 && payStatus === 'succeeded') || (status === 'expired' && ent === 0 && (payStatus === 'expired' || payStatus === 'late')))) consistent = false
}
check('"succeeded" and "expired" racing never leave a half-applied state (paid <=> unlocked)', consistent, `paid=${sawPaid} expired=${sawExpired}`)

// --- never trusting the payload ----------------------------------------------------------------
console.log('\nAmounts and states are checked')
const amt = await pendingOrder('amount', [A])
const { payment: amtPay } = await startPayment(amt)
const lowball = await send(amtPay, 'payment.succeeded', { amount: 1 })
check('an event with a different amount is ignored', lowball.json?.status === 'ignored' && (await orderOf(amt.number)).status === 'pending')
const wrongCur = await send(amtPay, 'payment.succeeded', { currency: amtPay.currency === 'USD' ? 'IDR' : 'USD' })
check('an event with a different currency is ignored', wrongCur.json?.status === 'ignored' && (await orderOf(amt.number)).status === 'pending')
check('no access was granted by either', (await entitlementsOf(amt.id)).length === 0)

const failed = await pendingOrder('failed', [B])
const { payment: failPay } = await startPayment(failed)
await send(failPay, 'payment.failed')
check('a failed payment fails the order', (await orderOf(failed.number)).status === 'failed')
const afterFail = await send(failPay, 'payment.succeeded')
check('a "succeeded" event after a failure does not unlock anything', (await orderOf(failed.number)).status === 'failed' && (await entitlementsOf(failed.id)).length === 0, JSON.stringify(afterFail.json))

console.log('\nLate and cancelled payments')
const late = await pendingOrder('late', [C])
const { payment: latePay } = await startPayment(late)
await sql("update orders set expires_at = now() - interval '1 minute' where id = $1", [late.order.id])
const lateEvt = await send(latePay, 'payment.succeeded')
check('money that arrives after the deadline does not reopen the order', (await orderOf(late.number)).status === 'expired' && (await entitlementsOf(late.id)).length === 0, JSON.stringify(lateEvt.json))
check('it is stored as "late" so the owner can refund it', (await sql('select status from payments where id = $1', [latePay.id]))[0].status === 'late')

const canc = await pendingOrder('canc', [E])
const { payment: cancPay } = await startPayment(canc)
const cancPage = await canc.s.get(`/orders/${canc.number}`)
await submitForm(canc.s, `/orders/${canc.number}`, cancelForm, {}, { page: cancPage })
check('cancelling closes the open payment', (await orderOf(canc.number)).status === 'cancelled' && (await sql('select status from payments where id = $1', [cancPay.id]))[0].status === 'expired')
check('the simulator page of a cancelled order is not payable', !(await new Session({ locale: 'en' }).get(`/pay/simulator/${cancPay.reference}`)).html.includes('Pay (simulate success)'))
await send(cancPay, 'payment.succeeded')
check('a payment that still arrives afterwards unlocks nothing and is kept as late', (await orderOf(canc.number)).status === 'cancelled' && (await entitlementsOf(canc.id)).length === 0 && (await sql('select status from payments where id = $1', [cancPay.id]))[0].status === 'late')

// --- refunds ----------------------------------------------------------------------------------------
console.log('\nRefunds')
const refunded = await submitForm(guestSim, `/pay/simulator/${pay1.reference}`, simForm('refund'))
check('the refund goes through the same signed webhook', refunded.status === 303 && refunded.location === `/pay/simulator/${pay1.reference}`, `${refunded.status} ${refunded.location}`)
check('the order is refunded', (await orderOf(buyer.number)).status === 'refunded')
check('access is revoked for every book of the order', (await entitlementsOf(buyer.id)).every((e) => e.status === 'revoked' && e.revoked_at !== null))
check('downloads stop immediately', (await api(`/api/book-files/${fileOfA}/download`, { token: buyer.token })).status === 404)
check('the payment is refunded', (await sql('select status from payments where id = $1', [pay1.id]))[0].status === 'refunded')
const refundAgain = await send(pay1, 'payment.refunded')
check('a second refund event changes nothing', refundAgain.json?.status === 'ignored' && (await orderOf(buyer.number)).status === 'refunded')
check('a refunded order cannot be paid again by a late "succeeded"', (await send(pay1, 'payment.succeeded')).json?.status === 'ignored' && (await orderOf(buyer.number)).status === 'refunded')

console.log('\nBuying a refunded book again')
const entIdsBefore = (await entitlementsOf(buyer.id)).map((e) => e.id).sort()
await addBook(buyer.s, A)
const reNumber = orderNumberOf(await checkout(buyer.s))
check('a refunded book can be bought again', Boolean(reNumber) && reNumber !== buyer.number)
const reOrder = { ...buyer, number: reNumber, order: await orderOf(reNumber) }
const { payment: rePay } = await startPayment(reOrder)
await send(rePay, 'payment.succeeded')
const entsAfter = await entitlementsOf(buyer.id)
const bookAEnt = entsAfter.filter((e) => e.book_id === A.id)
check('the old entitlement row is reactivated instead of duplicated', bookAEnt.length === 1 && bookAEnt[0].status === 'active' && bookAEnt[0].revoked_at === null && entIdsBefore.includes(bookAEnt[0].id))
check('the download works again', (await api(`/api/book-files/${fileOfA}/download`, { token: buyer.token })).ok)

console.log('\nAudit trail')
check('every verified event was stored once, with an outcome', (await sql("select count(*)::int as n from payment_events where outcome = 'received'"))[0].n === 0)
check('payment events cannot be deleted through the API', (await api('/api/payment-events/1', { method: 'DELETE', token: superToken })).status === 403)

await db.end()
summary()
