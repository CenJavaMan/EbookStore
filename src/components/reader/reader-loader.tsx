'use client'

import dynamic from 'next/dynamic'

import type { ReaderProps } from './types'

// The reader engines are large and only needed here, so they load in the browser when a book is opened.
const loading = () => <div className="h-full min-h-64 animate-pulse rounded-xl border bg-muted/50" aria-hidden />
const PdfReader = dynamic(() => import('./pdf-reader'), { ssr: false, loading })
const EpubReader = dynamic(() => import('./epub-reader'), { ssr: false, loading })

export function ReaderLoader({ format, ...props }: ReaderProps & { format: 'pdf' | 'epub' }) {
  return format === 'pdf' ? <PdfReader {...props} /> : <EpubReader {...props} />
}
