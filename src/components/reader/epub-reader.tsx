'use client'

import { ChevronLeft, ChevronRight, List, Minus, Plus, X } from 'lucide-react'
import type { NavItem, Rendition } from 'epubjs'
import { useEffect, useRef, useState } from 'react'

import { loadPosition, savePosition } from './position'
import { ReaderStatus, type ReaderState } from './reader-status'
import { fill, type ReaderProps } from './types'

const FONT_SIZES = [80, 90, 100, 115, 130, 150, 180]
const DEFAULT_FONT = 2

const toolButton =
  'inline-flex size-9 items-center justify-center rounded-full border bg-background text-foreground outline-none transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/60 disabled:pointer-events-none disabled:opacity-40'

/** The page colors inside the book follow the site theme (the `dark` class on <html>). */
const themeRules = (dark: boolean) => ({
  body: {
    color: dark ? '#efe7df' : '#241d18',
    background: dark ? '#26201b' : '#ffffff',
    'font-family': 'Georgia, "Times New Roman", serif',
    'line-height': '1.65',
  },
  a: { color: dark ? '#f0a57d' : '#9a3f1d' },
})

const isDark = () => document.documentElement.classList.contains('dark')

export default function EpubReader({ slug, fileUrl, labels, loginHref }: ReaderProps) {
  const viewerRef = useRef<HTMLDivElement>(null)
  const renditionRef = useRef<Rendition | null>(null)
  const [state, setState] = useState<ReaderState>('loading')
  const [toc, setToc] = useState<NavItem[]>([])
  const [showToc, setShowToc] = useState(false)
  const [fontIndex, setFontIndex] = useState(DEFAULT_FONT)
  const [percent, setPercent] = useState<number | null>(null)
  const fontRef = useRef(fontIndex)

  useEffect(() => {
    fontRef.current = fontIndex
    renditionRef.current?.themes.fontSize(`${FONT_SIZES[fontIndex]}%`)
  }, [fontIndex])

  useEffect(() => {
    const viewer = viewerRef.current
    if (!viewer) return
    let cancelled = false
    let destroy: (() => void) | undefined
    let observer: MutationObserver | undefined

    ;(async () => {
      const response = await fetch(fileUrl, { credentials: 'same-origin' })
      if (response.status === 401) throw Object.assign(new Error('login'), { login: true })
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      const data = await response.arrayBuffer()
      const { default: ePub } = await import('epubjs')
      if (cancelled) return

      const book = ePub(data)
      // Scripts inside the book never run: epub.js puts each chapter in a sandboxed iframe (allow-same-origin only).
      const rendition = book.renderTo(viewer, { width: '100%', height: '100%', flow: 'paginated', spread: 'none', allowScriptedContent: false })
      renditionRef.current = rendition
      destroy = () => {
        renditionRef.current = null
        rendition.destroy()
        book.destroy()
      }
      rendition.themes.register('cookshelf', themeRules(isDark()))
      rendition.themes.select('cookshelf')
      rendition.themes.fontSize(`${FONT_SIZES[fontRef.current]}%`)

      // Follow the theme toggle while reading.
      observer = new MutationObserver(() => {
        rendition.themes.register('cookshelf', themeRules(isDark()))
        rendition.themes.select('cookshelf')
      })
      observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })

      rendition.on('relocated', (location: { start: { cfi: string; percentage?: number } }) => {
        savePosition(slug, 'epub', location.start.cfi)
        if (book.locations.length()) setPercent(Math.round((book.locations.percentageFromCfi(location.start.cfi) ?? 0) * 100))
      })
      rendition.on('keyup', (event: KeyboardEvent) => {
        if (event.key === 'ArrowRight') void rendition.next()
        if (event.key === 'ArrowLeft') void rendition.prev()
      })

      await rendition.display(loadPosition(slug, 'epub') ?? undefined).catch(() => rendition.display())
      if (cancelled) return
      setState('ready')
      void book.loaded.navigation.then((navigation) => !cancelled && setToc(navigation.toc))
      // Page numbers for the progress figure. Runs in the background, the book is already readable.
      void book.locations.generate(1500).then(() => {
        const current = rendition.currentLocation() as unknown as { start?: { cfi: string } } | undefined
        if (!cancelled && current?.start) setPercent(Math.round((book.locations.percentageFromCfi(current.start.cfi) ?? 0) * 100))
      })
    })().catch((error: { login?: boolean }) => {
      if (!cancelled) setState(error?.login ? 'login' : 'error')
    })

    return () => {
      cancelled = true
      observer?.disconnect()
      destroy?.()
    }
  }, [fileUrl, slug])

  const ready = state === 'ready'
  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      <div className="flex flex-wrap items-center justify-center gap-2" role="toolbar" aria-label={labels.contents}>
        <button type="button" className={toolButton} onClick={() => void renditionRef.current?.prev()} disabled={!ready} aria-label={labels.previous} title={labels.previous}>
          <ChevronLeft className="size-5" aria-hidden />
        </button>
        <button type="button" className={toolButton} onClick={() => void renditionRef.current?.next()} disabled={!ready} aria-label={labels.next} title={labels.next}>
          <ChevronRight className="size-5" aria-hidden />
        </button>
        <span className="mx-1 h-6 w-px bg-border" aria-hidden />
        <button type="button" className={toolButton} onClick={() => setShowToc((v) => !v)} disabled={toc.length === 0} aria-expanded={showToc} aria-label={showToc ? labels.closeContents : labels.contents} title={labels.contents}>
          {showToc ? <X className="size-4" aria-hidden /> : <List className="size-4" aria-hidden />}
        </button>
        <button type="button" className={toolButton} onClick={() => setFontIndex((i) => Math.max(0, i - 1))} disabled={!ready || fontIndex === 0} aria-label={labels.smallerText} title={labels.smallerText}>
          <Minus className="size-4" aria-hidden />
        </button>
        <button type="button" className={toolButton} onClick={() => setFontIndex((i) => Math.min(FONT_SIZES.length - 1, i + 1))} disabled={!ready || fontIndex === FONT_SIZES.length - 1} aria-label={labels.largerText} title={labels.largerText}>
          <Plus className="size-4" aria-hidden />
        </button>
        {percent !== null && <span className="ml-1 text-sm tabular-nums text-muted-foreground">{fill(labels.progress, { percent })}</span>}
      </div>

      <div className="relative flex min-h-0 flex-1 overflow-hidden rounded-xl border bg-background">
        <ReaderStatus state={state} opening={labels.opening} failed={labels.failed} loginAgain={labels.loginAgain} loginHref={loginHref} />
        {showToc && (
          <nav aria-label={labels.contents} className="absolute inset-y-0 left-0 z-20 w-72 max-w-[85%] overflow-y-auto border-r bg-background p-3 text-sm shadow-lg">
            <ul className="flex flex-col gap-1">
              {toc.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    className="w-full rounded-md px-2 py-1.5 text-left outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/60"
                    onClick={() => {
                      void renditionRef.current?.display(item.href)
                      setShowToc(false)
                    }}
                  >
                    {item.label.trim()}
                  </button>
                </li>
              ))}
            </ul>
          </nav>
        )}
        {/* A comfortable line length on wide screens. */}
        <div className="mx-auto h-full w-full max-w-3xl min-w-0 flex-1">
          <div ref={viewerRef} className="h-full w-full" />
        </div>
      </div>
    </div>
  )
}
