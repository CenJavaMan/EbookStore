import type { MetadataRoute } from 'next'

import { isDemoMode } from '@/lib/demo'

const base = process.env.NEXT_PUBLIC_SERVER_URL || 'http://localhost:3000'

export default function robots(): MetadataRoute.Robots {
  // A demo site must stay out of search results.
  if (isDemoMode()) return { rules: { userAgent: '*', disallow: '/' } }
  return {
    rules: { userAgent: '*', allow: '/', disallow: ['/admin', '/api/', '/cart', '/account', '/orders', '/library', '/reports', '/pay', '/webhooks', '/login', '/register'] },
    sitemap: `${base}/sitemap.xml`,
  }
}
