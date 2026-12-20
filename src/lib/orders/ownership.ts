import 'server-only'

import config from '@payload-config'
import { getPayload } from 'payload'

/** Ids of the books this user owns right now (active entitlements). */
export async function listOwnedBookIds(userId: number): Promise<Set<number>> {
  const payload = await getPayload({ config })
  const result = await payload.find({
    collection: 'entitlements',
    where: { and: [{ user: { equals: userId } }, { status: { equals: 'active' } }] },
    limit: 1000,
    pagination: false,
    depth: 0,
    overrideAccess: true, // internal lookup for the signed-in user's own id
  })
  return new Set(result.docs.map((row) => (typeof row.book === 'object' ? row.book.id : row.book)))
}
