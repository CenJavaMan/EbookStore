'use client'

import { useRouter } from 'next/navigation'
import type { ReactNode } from 'react'

/**
 * A normal download link (it works without JavaScript). Downloading does not leave the page, so shortly after the
 * click the page is refreshed (twice) to show the book under "Downloaded".
 */
export function DownloadLink({ href, className, children }: { href: string; className: string; children: ReactNode }) {
  const router = useRouter()
  return (
    <a
      href={href}
      className={className}
      // Twice: once for the normal case, once more for a slow start (a sleeping server can take several seconds).
      onClick={() => [2000, 8000].forEach((delay) => setTimeout(() => router.refresh(), delay))}
    >
      {children}
    </a>
  )
}
