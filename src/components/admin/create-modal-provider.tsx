import type { ReactNode } from 'react'

import { directUploadsEnabled } from '@/lib/storage/config'

import { CreateModals } from './create-modal'

/** Wraps the whole admin panel. Server side only to read the upload setting for the "Add a book" modal. */
export function CreateModalProvider({ children }: { children?: ReactNode }) {
  return <CreateModals direct={directUploadsEnabled()}>{children}</CreateModals>
}
