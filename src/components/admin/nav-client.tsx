'use client'

import { Hamburger, useNav, usePreferences } from '@payloadcms/ui'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { PREFERENCE_KEYS } from 'payload/shared'
import React, { useEffect, useRef } from 'react'

/** Screens narrower than this show the menu as a panel over the page, so it starts closed there. */
const DESKTOP_MIN = 1025

/**
 * The frame of the admin sidebar. It follows Payload's open/close state (the menu button keeps working) and fixes
 * one thing: Payload starts with the menu HIDDEN on screens up to 1440px wide, which covers most laptops. Here it
 * starts open on desktop, unless the person closed it themselves, and that choice is remembered.
 */
export function NavShell({ children, closeLabel }: { children: React.ReactNode; closeLabel: string }) {
  const { hydrated, navOpen, navRef, setNavOpen, shouldAnimate } = useNav()
  const { getPreference, setPreference } = usePreferences()
  const restored = useRef(false)
  const openRef = useRef(navOpen)

  useEffect(() => {
    openRef.current = navOpen
  }, [navOpen])

  useEffect(() => {
    if (!hydrated || restored.current) return
    restored.current = true
    if (window.innerWidth < DESKTOP_MIN) return
    void getPreference<{ open?: boolean }>(PREFERENCE_KEYS.NAV).then((preference) => {
      if (preference?.open !== false) setNavOpen(true)
    })
  }, [hydrated, getPreference, setNavOpen])

  // Remember a click on the menu button. (Payload itself only saves this above 1440px.)
  useEffect(() => {
    const remember = (event: MouseEvent) => {
      const onToggle = (event.target as Element | null)?.closest('.nav-toggler, .cs-nav__close')
      if (onToggle && window.innerWidth >= DESKTOP_MIN) void setPreference(PREFERENCE_KEYS.NAV, { open: !openRef.current }, true)
    }
    document.addEventListener('click', remember, true)
    return () => document.removeEventListener('click', remember, true)
  }, [setPreference])

  const state = [navOpen && 'nav--nav-open', shouldAnimate && 'nav--nav-animate', hydrated && 'nav--nav-hydrated'].filter(Boolean).join(' ')

  return (
    <aside className={`nav cs-nav ${state}`} inert={!navOpen ? true : undefined}>
      <div className="nav__scroll" ref={navRef}>
        {/* Only visible on phones, where the menu covers the page and needs its own way out. */}
        <button type="button" className="cs-nav__close" onClick={() => setNavOpen(false)} aria-label={closeLabel}>
          <Hamburger isActive />
        </button>
        {children}
      </div>
    </aside>
  )
}

type LinkProps = { href: string; exact?: boolean; className?: string; children: React.ReactNode }

/** A menu link that knows whether it points at the current page. */
export function NavItemLink({ href, exact, className = 'cs-nav__link', children }: LinkProps) {
  const pathname = usePathname()
  const active = pathname === href || (!exact && pathname.startsWith(`${href}/`))
  return (
    <Link href={href} className={`${className}${active ? ' is-active' : ''}`} aria-current={active ? 'page' : undefined} prefetch={false}>
      {children}
    </Link>
  )
}
