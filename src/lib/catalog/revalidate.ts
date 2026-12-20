import type { CollectionAfterChangeHook, CollectionAfterDeleteHook, RequestContext } from 'payload'

export const CATALOG_TAG = 'catalog'

/**
 * Marks all cached catalog data as stale.
 *
 * It runs in `after()`, i.e. once the response is sent. Payload runs collection
 * hooks BEFORE the database transaction commits, so invalidating immediately
 * would let a concurrent request re-cache the old data. Outside a Next.js
 * runtime (CLI, scripts) there is no cache to invalidate, so this is a no-op.
 * Set `context.skipRevalidate` to opt out, e.g. for bulk imports.
 */
async function revalidateCatalog(context: RequestContext | undefined, logWarn: (message: string) => void) {
  if (context?.skipRevalidate) return
  // Plain Node (seed scripts, Payload CLI) has no Next.js cache to invalidate.
  if (!process.env.NEXT_RUNTIME) return
  try {
    const [{ revalidateTag }, { after }] = await Promise.all([import('next/cache'), import('next/server')])
    after(() => revalidateTag(CATALOG_TAG, { expire: 0 }))
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    if (!/outside a request scope|static generation store/i.test(message)) {
      logWarn(`Catalog cache was not invalidated: ${message}`)
    }
  }
}

export const revalidateCatalogAfterChange: CollectionAfterChangeHook = async ({ doc, context, req }) => {
  await revalidateCatalog(context, (m) => req.payload.logger.warn(m))
  return doc
}

export const revalidateCatalogAfterDelete: CollectionAfterDeleteHook = async ({ doc, context, req }) => {
  await revalidateCatalog(context, (m) => req.payload.logger.warn(m))
  return doc
}
