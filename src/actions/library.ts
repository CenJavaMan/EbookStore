'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'

import { getCurrentUser } from '@/lib/auth'
import { isShelf, setShelf } from '@/lib/library'

/**
 * "Want to read" / "Finished" buttons. The form sends the book and the wanted list ("none" removes it); the
 * account always comes from the session, and only a book that account owns can be changed.
 */
export async function setShelfAction(formData: FormData): Promise<void> {
  const user = await getCurrentUser()
  if (!user) redirect('/login?next=/library')

  const bookId = Number(formData.get('bookId'))
  const value = formData.get('shelf')
  if (user.role !== 'buyer' || !Number.isInteger(bookId) || bookId <= 0 || !(value === 'none' || isShelf(value))) return

  await setShelf(user, bookId, value === 'none' ? null : value)
  revalidatePath('/library', 'layout')
}
