import type { MetadataRoute } from 'next'

import { listPublishedSlugs } from '@/lib/catalog'

const base = process.env.NEXT_PUBLIC_SERVER_URL || 'http://localhost:3000'

// Built per request (the data itself is cached and invalidated by tag), so `next build` needs no database.
export const dynamic = 'force-dynamic'

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const books = await listPublishedSlugs()
  return [
    { url: `${base}/`, changeFrequency: 'daily', priority: 1 },
    { url: `${base}/books`, changeFrequency: 'daily', priority: 0.8 },
    ...books.map((book) => ({
      url: `${base}/books/${book.slug}`,
      lastModified: book.updatedAt,
      changeFrequency: 'weekly' as const,
      priority: 0.6,
    })),
  ]
}
