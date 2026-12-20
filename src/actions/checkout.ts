'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'

import { getCurrentUser } from '@/lib/auth'
import { getCurrency } from '@/lib/i18n/server'
import { ORDER_NUMBER_PATTERN } from '@/lib/orders/constants'
import { cancelOrder, createOrderFromCart } from '@/lib/orders'

/**
 * "Check out" button on the cart. The form carries no data on purpose: the books come from the stored cart,
 * the currency from the language, and every price from the catalog, all read on the server.
 */
export async function checkoutAction(): Promise<void> {
  const user = await getCurrentUser()
  if (!user) redirect('/login?next=/cart')

  const result = await createOrderFromCart(user, await getCurrency())
  if (!result.ok) redirect(`/cart?checkout=${result.reason}`)

  revalidatePath('/', 'layout')
  redirect(`/orders/${result.orderNumber}`)
}

export async function cancelOrderAction(formData: FormData): Promise<void> {
  const user = await getCurrentUser()
  if (!user) redirect('/login?next=/orders')

  const orderNumber = formData.get('orderNumber')
  if (typeof orderNumber !== 'string' || !ORDER_NUMBER_PATTERN.test(orderNumber)) redirect('/orders')

  await cancelOrder(user, orderNumber)
  revalidatePath('/orders', 'layout')
  redirect(`/orders/${orderNumber}`)
}
