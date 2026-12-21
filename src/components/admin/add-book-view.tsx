import { DefaultTemplate } from '@payloadcms/next/templates'
import { Gutter } from '@payloadcms/ui'
import type { AdminViewServerProps } from 'payload'

import { hasRole } from '@/access/index'
import { directUploadsEnabled } from '@/lib/storage/config'

import { AddBookForm } from './add-book-form'
import { AdminStyles } from './admin-styles'

/** /admin/add-book: the one-screen way to put a new book on sale. Staff only. */
export async function AddBookView({ initPageResult, params, searchParams }: AdminViewServerProps) {
  const { req, permissions, locale, visibleEntities } = initPageResult
  const user = req.user
  const allowed = Boolean(user) && hasRole(user, 'superadmin', 'owner')
  const categories = allowed ? (await req.payload.find({ collection: 'categories', sort: 'name', limit: 100, pagination: false, depth: 0, overrideAccess: true })).docs : []

  return (
    <DefaultTemplate i18n={req.i18n} locale={locale} params={params} payload={req.payload} permissions={permissions} searchParams={searchParams} user={user || undefined} visibleEntities={visibleEntities}>
      <AdminStyles />
      <Gutter>
        <div className="cs-sales">
          <header>
            <h1>Add a book</h1>
            <p className="cs-muted">Details, price and files on one screen. To change a book later, open it under Books.</p>
          </header>
          {allowed ? (
            <AddBookForm categories={categories.map((c) => ({ id: c.id, name: c.name }))} direct={directUploadsEnabled()} />
          ) : (
            <p>Only the store owner and administrators can add books.</p>
          )}
        </div>
      </Gutter>
    </DefaultTemplate>
  )
}
