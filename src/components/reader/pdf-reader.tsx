'use client'

import 'pdfjs-dist/web/pdf_viewer.css'

import { ChevronLeft, ChevronRight, Maximize2, ZoomIn, ZoomOut } from 'lucide-react'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { useCallback, useEffect, useRef, useState } from 'react'

import { loadPosition, savePosition } from './position'
import { ReaderStatus, type ReaderState } from './reader-status'
import { fill, type ReaderProps } from './types'

const ZOOM_STEPS = [0.6, 0.8, 1, 1.25, 1.5, 2, 3]
const PAGE_PADDING = 32
/** "Fit" never makes a page wider than this, so text stays readable on large screens. */
const MAX_FIT_WIDTH = 880

let pdfjsPromise: Promise<typeof import('pdfjs-dist')> | undefined

/** Loads PDF.js once, with its worker, only when someone opens a PDF. */
function loadPdfjs() {
  pdfjsPromise ??= import('pdfjs-dist').then((pdfjs) => {
    if (!pdfjs.GlobalWorkerOptions.workerPort) {
      pdfjs.GlobalWorkerOptions.workerPort = new Worker(new URL('pdfjs-dist/build/pdf.worker.mjs', import.meta.url), { type: 'module' })
    }
    return pdfjs
  })
  return pdfjsPromise
}

const toolButton =
  'inline-flex size-9 items-center justify-center rounded-full border bg-background text-foreground outline-none transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/60 disabled:pointer-events-none disabled:opacity-40'

export default function PdfReader({ slug, fileUrl, labels, loginHref }: ReaderProps) {
  const stageRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const textRef = useRef<HTMLDivElement>(null)
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null)
  const [state, setState] = useState<ReaderState>('loading')
  const [page, setPage] = useState(1)
  const [zoomIndex, setZoomIndex] = useState(2) // 1.0 = fit to width
  const [width, setWidth] = useState(0)
  const total = doc?.numPages ?? 0

  // Open the document.
  useEffect(() => {
    let cancelled = false
    let task: { destroy: () => Promise<void> } | undefined
    loadPdfjs()
      .then((pdfjs) => {
        const loading = pdfjs.getDocument({ url: fileUrl, enableXfa: false })
        task = loading
        return loading.promise
      })
      .then((opened) => {
        if (cancelled) return
        const saved = Number(loadPosition(slug, 'pdf'))
        setPage(Number.isInteger(saved) && saved >= 1 && saved <= opened.numPages ? saved : 1)
        setDoc(opened)
        setState('ready')
      })
      .catch((error: { status?: number; name?: string }) => {
        if (cancelled) return
        setState(error?.status === 401 ? 'login' : 'error')
      })
    return () => {
      cancelled = true
      void task?.destroy()
    }
  }, [fileUrl, slug])

  // Follow the width of the reading area.
  useEffect(() => {
    const stage = stageRef.current
    if (!stage) return
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width))
    observer.observe(stage)
    return () => observer.disconnect()
  }, [])

  // Draw the current page: canvas for the picture, a transparent text layer for selecting and searching.
  useEffect(() => {
    if (!doc || width === 0) return
    let cancelled = false
    let renderTask: { cancel: () => void; promise: Promise<unknown> } | undefined
    let textLayer: { cancel: () => void; render: () => Promise<unknown> } | undefined
    ;(async () => {
      const pdfjs = await loadPdfjs()
      const pdfPage = await doc.getPage(page)
      const base = pdfPage.getViewport({ scale: 1 })
      const fitWidth = Math.min(Math.max(width - PAGE_PADDING, 200), MAX_FIT_WIDTH)
      const scale = (fitWidth / base.width) * ZOOM_STEPS[zoomIndex]
      const viewport = pdfPage.getViewport({ scale })
      const canvas = canvasRef.current
      const textDiv = textRef.current
      if (cancelled || !canvas || !textDiv) return
      const ratio = window.devicePixelRatio || 1
      canvas.width = Math.floor(viewport.width * ratio)
      canvas.height = Math.floor(viewport.height * ratio)
      canvas.style.width = `${Math.floor(viewport.width)}px`
      canvas.style.height = `${Math.floor(viewport.height)}px`
      textDiv.replaceChildren()
      textDiv.style.width = canvas.style.width
      textDiv.style.height = canvas.style.height
      textDiv.style.setProperty('--total-scale-factor', String(scale))
      textDiv.style.setProperty('--scale-factor', String(scale))
      renderTask = pdfPage.render({ canvas, viewport, transform: ratio === 1 ? undefined : [ratio, 0, 0, ratio, 0, 0] })
      await renderTask.promise
      if (cancelled) return
      textLayer = new pdfjs.TextLayer({ textContentSource: pdfPage.streamTextContent(), container: textDiv, viewport })
      await textLayer.render()
    })().catch((error: { name?: string }) => {
      if (!cancelled && error?.name !== 'RenderingCancelledException') setState('error')
    })
    return () => {
      cancelled = true
      renderTask?.cancel()
      textLayer?.cancel()
    }
  }, [doc, page, width, zoomIndex])

  const goTo = useCallback(
    (next: number) => {
      if (!doc) return
      const clamped = Math.min(Math.max(1, Math.round(next)), doc.numPages)
      setPage(clamped)
      savePosition(slug, 'pdf', String(clamped))
      stageRef.current?.scrollTo({ top: 0 })
    },
    [doc, slug],
  )

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return
      if (event.key === 'ArrowRight' || event.key === 'PageDown') goTo(page + 1)
      else if (event.key === 'ArrowLeft' || event.key === 'PageUp') goTo(page - 1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [goTo, page])

  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      <div className="flex flex-wrap items-center justify-center gap-2" role="toolbar" aria-label={labels.contents}>
        <button type="button" className={toolButton} onClick={() => goTo(page - 1)} disabled={!doc || page <= 1} aria-label={labels.previous} title={labels.previous}>
          <ChevronLeft className="size-5" aria-hidden />
        </button>
        <label className="flex items-center gap-2 text-sm tabular-nums">
          <span className="sr-only">{labels.goToPage}</span>
          <input
            key={page}
            type="number"
            min={1}
            max={total || 1}
            defaultValue={page}
            disabled={!doc}
            onKeyDown={(event) => {
              if (event.key === 'Enter') goTo(Number(event.currentTarget.value))
            }}
            onBlur={(event) => goTo(Number(event.currentTarget.value) || page)}
            className="h-9 w-16 rounded-full border bg-background px-3 text-center outline-none focus-visible:ring-3 focus-visible:ring-ring/60"
          />
          <span aria-live="polite" className="text-muted-foreground">
            / {total || '–'}
          </span>
        </label>
        <button type="button" className={toolButton} onClick={() => goTo(page + 1)} disabled={!doc || page >= total} aria-label={labels.next} title={labels.next}>
          <ChevronRight className="size-5" aria-hidden />
        </button>
        <span className="mx-1 h-6 w-px bg-border" aria-hidden />
        <button type="button" className={toolButton} onClick={() => setZoomIndex((i) => Math.max(0, i - 1))} disabled={zoomIndex === 0} aria-label={labels.zoomOut} title={labels.zoomOut}>
          <ZoomOut className="size-4" aria-hidden />
        </button>
        <button type="button" className={toolButton} onClick={() => setZoomIndex(2)} aria-label={labels.fitWidth} title={labels.fitWidth}>
          <Maximize2 className="size-4" aria-hidden />
        </button>
        <button type="button" className={toolButton} onClick={() => setZoomIndex((i) => Math.min(ZOOM_STEPS.length - 1, i + 1))} disabled={zoomIndex === ZOOM_STEPS.length - 1} aria-label={labels.zoomIn} title={labels.zoomIn}>
          <ZoomIn className="size-4" aria-hidden />
        </button>
      </div>

      <div className="relative min-h-0 flex-1 overflow-hidden rounded-xl border bg-muted/50">
        <ReaderStatus state={state} opening={labels.opening} failed={labels.failed} loginAgain={labels.loginAgain} loginHref={loginHref} />
        <div ref={stageRef} className="h-full overflow-auto p-4" tabIndex={0} aria-label={doc ? fill(labels.pageOf, { page, total }) : labels.opening}>
          <div className="relative mx-auto w-fit bg-white shadow-md">
            <canvas ref={canvasRef} className="block" />
            <div ref={textRef} className="textLayer absolute inset-0" />
          </div>
        </div>
      </div>
    </div>
  )
}
