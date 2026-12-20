'use server'

import { revalidatePath } from 'next/cache'

import { addToCart, removeFromCart } from '@/lib/cart'

/** Book ids are positive integers. Anything else (including a forged form field) is ignored. */
function parseBookId(value: FormDataEntryValue | null): number | null {
  if (typeof value !== 'string' || !/^[1-9]\d{0,9}$/.test(value)) return null
  const id = Number(value)
  return Number.isSafeInteger(id) ? id : null
}

export async function addToCartAction(formData: FormData): Promise<void> {
  const bookId = parseBookId(formData.get('bookId'))
  if (bookId === null) return
  await addToCart(bookId)
  revalidatePath('/', 'layout')
}

export async function removeFromCartAction(formData: FormData): Promise<void> {
  const bookId = parseBookId(formData.get('bookId'))
  if (bookId === null) return
  await removeFromCart(bookId)
  revalidatePath('/', 'layout')
}
