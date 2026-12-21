'use client'

import { Drawer, useDocumentDrawer, useModal, useTranslation } from '@payloadcms/ui'
import { usePathname, useRouter } from 'next/navigation'
import React, { useCallback, useEffect, useState } from 'react'

import { AddBookForm } from './add-book-form'
import { AdminStyles } from './admin-styles'
import { adminText } from './i18n'

/**
 * "Create new" opens in a modal instead of a new page.
 *
 * Payload links to /admin/collections/<name>/create from many places (list headers, the home page cards, the
 * sidebar, hints inside forms). Rather than replacing each of them, one listener catches a plain click on any such
 * link and opens a modal for it. Ctrl/middle click still opens the page in a new tab, and the pages themselves
 * keep working when typed into the address bar. New books get the one-screen "Add a book" form.
 */

const CREATE_PAGE = /^\/admin\/collections\/([a-z0-9-]+)\/create\/?$/
const ADD_BOOK_PAGE = /^\/admin\/add-book\/?$/
const BOOK_MODAL = 'cs-add-book'

type Target = { slug: string; key: number }

/** Any collection: Payload's own form, in Payload's drawer (styled as a modal in custom.scss). */
function DocumentModal({ slug, onClose }: { slug: string; onClose: () => void }) {
  const router = useRouter()
  const [DocumentDrawer, , { openDrawer, closeDrawer }] = useDocumentDrawer({ collectionSlug: slug })

  // Open once, when this modal is mounted. A new click mounts a new one.
  const open = React.useRef(openDrawer)
  useEffect(() => {
    open.current()
  }, [])

  return (
    <DocumentDrawer
      onSave={({ operation }) => {
        if (operation !== 'create') return
        closeDrawer()
        onClose()
        router.refresh()
      }}
    />
  )
}

function BookModal({ direct }: { direct: boolean }) {
  const router = useRouter()
  const { openModal } = useModal()
  const { i18n } = useTranslation()
  const t = adminText(i18n.language)
  const [categories, setCategories] = useState<{ id: number; name: string }[] | null>(null)

  const open = React.useRef(openModal)
  useEffect(() => {
    open.current(BOOK_MODAL)
    fetch('/api/categories?sort=name&limit=100&depth=0', { credentials: 'include' })
      .then((response) => response.json())
      .then((json: { docs?: { id: number; name: string }[] }) => setCategories((json.docs ?? []).map(({ id, name }) => ({ id, name }))))
      .catch(() => setCategories([]))
  }, [])

  return (
    <Drawer slug={BOOK_MODAL} title={t.addBook}>
      <AdminStyles />
      <div className="cs-sales" style={{ paddingTop: '1rem' }}>
        {categories ? <AddBookForm categories={categories} direct={direct} onSaved={() => router.refresh()} /> : <p className="cs-muted">{t.loading}</p>}
      </div>
    </Drawer>
  )
}

export function CreateModals({ direct, children }: { direct: boolean; children: React.ReactNode }) {
  const [target, setTarget] = useState<Target | null>(null)
  const { closeModal } = useModal()
  const pathname = usePathname()
  const close = useCallback(() => setTarget(null), [])

  useEffect(() => {
    const intercept = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
      const link = (event.target as Element | null)?.closest('a[href]') as HTMLAnchorElement | null
      if (!link || link.target === '_blank' || link.hasAttribute('download')) return
      const url = new URL(link.href, window.location.href)
      if (url.origin !== window.location.origin) return
      const slug = ADD_BOOK_PAGE.test(url.pathname) ? 'books' : CREATE_PAGE.exec(url.pathname)?.[1]
      if (!slug) return
      // Stop the page from changing: both the browser and Next's router would otherwise follow the link.
      event.preventDefault()
      event.stopPropagation()
      setTarget((current) => ({ slug, key: (current?.key ?? 0) + 1 }))
    }
    document.addEventListener('click', intercept, true)
    return () => document.removeEventListener('click', intercept, true)
  }, [])

  // Following a link out of a modal ("Open the book") closes it.
  const shownOn = React.useRef(pathname)
  useEffect(() => {
    if (shownOn.current === pathname) return
    shownOn.current = pathname
    closeModal(BOOK_MODAL)
    setTarget(null)
  }, [pathname, closeModal])

  return (
    <>
      {children}
      {target &&
        (target.slug === 'books' ? <BookModal key={target.key} direct={direct} /> : <DocumentModal key={target.key} slug={target.slug} onClose={close} />)}
    </>
  )
}
