import { DefaultTemplate } from '@payloadcms/next/templates'
import { Gutter, SetStepNav } from '@payloadcms/ui'
import type { AdminViewServerProps } from 'payload'

import { hasRole } from '@/access/index'
import { directUploadsEnabled } from '@/lib/storage/config'

import { AddBookForm } from './add-book-form'
import { AdminStyles } from './admin-styles'
import { adminText } from './i18n'

/** /admin/add-book: the one-screen way to put a new book on sale. Staff only. */
export async function AddBookView({ initPageResult, params, searchParams }: AdminViewServerProps) {
  const { req, permissions, locale, visibleEntities } = initPageResult
  const user = req.user
  const t = adminText(req.i18n.language)
  const allowed = Boolean(user) && hasRole(user, 'superadmin', 'owner')
  const categories = allowed ? (await req.payload.find({ collection: 'categories', sort: 'name', limit: 100, pagination: false, depth: 0, overrideAccess: true })).docs : []

  return (
    <DefaultTemplate i18n={req.i18n} locale={locale} params={params} payload={req.payload} permissions={permissions} searchParams={searchParams} user={user || undefined} visibleEntities={visibleEntities}>
      <AdminStyles />
      <SetStepNav nav={[{ label: t.addBook }]} />
      <Gutter>
        <div className="cs-sales">
          <header>
            <h1>{t.addBook}</h1>
          </header>
          {allowed ? (
            <AddBookForm categories={categories.map((c) => ({ id: c.id, name: c.name }))} direct={directUploadsEnabled()} />
          ) : (
            <p>{t.staffOnlyAdd}</p>
          )}
        </div>
      </Gutter>
    </DefaultTemplate>
  )
}
