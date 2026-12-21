'use client'

import Link from 'next/link'
import React, { useEffect, useRef, useState } from 'react'

import { formatAmount } from '@/lib/currency'

import { ApiError, send, THROUGH_SERVER_LIMIT, uploadDocument } from './add-book-upload'

/**
 * Everything needed to put a new book on sale, on one screen: details, prices typed the normal way, cover, PDF,
 * EPUB and "publish". Behind the button it runs the same API calls the admin screens use, one after another, so
 * every server rule still applies. If a step fails the book stays as a draft, and pressing the button again
 * carries on from where it stopped instead of creating a second copy.
 */

const MAX_BOOK_FILE = 200 * 1024 * 1024
const MAX_COVER = 5 * 1024 * 1024

type Kind = 'cover' | 'pdf' | 'epub'
type Step = 'book' | Kind | 'publish'
type StepState = { status: 'working' | 'done' | 'failed'; progress?: number }

const KINDS: Record<Kind, { label: string; accept: string; types: Record<string, string>; max: number; hint: string }> = {
  cover: { label: 'Cover image', accept: '.jpg,.jpeg,.png,.webp', types: { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' }, max: MAX_COVER, hint: 'JPG, PNG or WebP, up to 5 MB. Portrait 2:3 looks best.' },
  pdf: { label: 'PDF file', accept: '.pdf', types: { pdf: 'application/pdf' }, max: MAX_BOOK_FILE, hint: 'Up to 200 MB.' },
  epub: { label: 'EPUB file', accept: '.epub', types: { epub: 'application/epub+zip' }, max: MAX_BOOK_FILE, hint: 'Up to 200 MB. Reads best on phones.' },
}

// Windows often reports no type for .epub, so the type is taken from the file extension.
const mimeOf = (kind: Kind, file: File): string | undefined => KINDS[kind].types[file.name.split('.').pop()?.toLowerCase() ?? '']
const megabytes = (bytes: number) =>
  bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(bytes < 10 * 1024 * 1024 ? 1 : 0)} MB`

/** "10.99" -> 1099 cents. Null for anything that is not a plain price. */
const centsOf = (text: string): number | null => (/^\d{1,7}(\.\d{1,2})?$/.test(text.trim()) ? Math.round(Number(text) * 100) : null)
/** "129.000" or "129000" -> 129000 rupiah. */
const rupiahOf = (text: string): number | null => (/^(\d{1,12}|\d{1,3}(\.\d{3}){1,3})$/.test(text.trim()) ? Number(text.trim().replace(/\./g, '')) : null)

/** A local preview of a picked image; the temporary address is released when the file changes. */
function Preview({ file }: { file: File }) {
  const image = useRef<HTMLImageElement>(null)
  useEffect(() => {
    const url = URL.createObjectURL(file)
    if (image.current) image.current.src = url
    return () => URL.revokeObjectURL(url)
  }, [file])
  // eslint-disable-next-line @next/next/no-img-element -- a file that has not been uploaded yet
  return <img ref={image} alt="" className="cs-drop__preview" />
}

function FileBox({ kind, file, onPick, state, error }: { kind: Kind; file: File | null; onPick: (file: File | null) => void; state?: StepState; error?: string }) {
  const [over, setOver] = useState(false)
  const info = KINDS[kind]
  const percent = state ? Math.round((state.status === 'done' ? 1 : (state.progress ?? 0)) * 100) : 0
  return (
    <div className="cs-field">
      <span className="cs-field__label">{info.label}</span>
      <label
        className={`cs-drop${over ? ' is-over' : ''}${file ? ' has-file' : ''}`}
        onDragOver={(event) => {
          event.preventDefault()
          setOver(true)
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(event) => {
          event.preventDefault()
          setOver(false)
          onPick(event.dataTransfer.files[0] ?? null)
        }}
      >
        {kind === 'cover' && file && <Preview file={file} />}
        <span className="cs-drop__text">
          <strong>{file ? file.name : 'Drop a file here or click to choose'}</strong>
          <span className="cs-muted">{file ? `${megabytes(file.size)} · click to replace` : info.hint}</span>
        </span>
        <input type="file" accept={info.accept} aria-label={info.label} onChange={(event) => onPick(event.target.files?.[0] ?? null)} />
      </label>
      {state && (
        <div className="cs-progress" role="progressbar" aria-label={`Uploading ${info.label}`} aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
          <span className={state.status === 'failed' ? 'is-failed' : ''} style={{ width: `${percent}%` }} />
        </div>
      )}
      {error && <span className="cs-error">{error}</span>}
    </div>
  )
}

export function AddBookForm({ categories, direct }: { categories: { id: number; name: string }[]; direct: boolean }) {
  const [title, setTitle] = useState('')
  const [authors, setAuthors] = useState('')
  const [description, setDescription] = useState('')
  const [idr, setIdr] = useState('')
  const [usd, setUsd] = useState('')
  const [picked, setPicked] = useState<number[]>([])
  const [language, setLanguage] = useState('en')
  const [pageCount, setPageCount] = useState('')
  const [publisher, setPublisher] = useState('')
  const [isbn, setIsbn] = useState('')
  const [publish, setPublish] = useState(true)
  const [files, setFiles] = useState<Record<Kind, File | null>>({ cover: null, pdf: null, epub: null })
  const [steps, setSteps] = useState<Partial<Record<Step, StepState>>>({})
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [failure, setFailure] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<{ id: number; slug: string; published: boolean } | null>(null)
  // What already reached the server, so a second try continues instead of starting again.
  const saved = useRef<{ bookId?: number; uploaded: Partial<Record<Kind, File>>; documents: Partial<Record<Kind, number>> }>({ uploaded: {}, documents: {} })

  useEffect(() => {
    if (!busy) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [busy])

  const usdCents = usd.trim() ? centsOf(usd) : null
  const idrAmount = idr.trim() ? rupiahOf(idr) : null

  function pick(kind: Kind, file: File | null) {
    const problem = !file
      ? ''
      : !mimeOf(kind, file)
        ? `"${file.name}" is not a ${KINDS[kind].accept.replaceAll(',', ', ')} file.`
        : file.size > KINDS[kind].max
          ? `"${file.name}" is ${megabytes(file.size)}; the limit is ${megabytes(KINDS[kind].max)}.`
          : file.size > THROUGH_SERVER_LIMIT && !direct
            ? 'Files over 4 MB need direct uploads, which are not switched on for this site (see docs/storage.md).'
            : ''
    setErrors((current) => ({ ...current, [kind]: problem }))
    if (!problem) setFiles((current) => ({ ...current, [kind]: file }))
  }

  function validate(): Record<string, string> {
    const found: Record<string, string> = {}
    if (!title.trim()) found.title = 'Enter the title.'
    if (!authors.split(',').some((a) => a.trim())) found.authors = 'Enter at least one author.'
    if (!description.trim()) found.description = 'Enter a short description.'
    if (idr.trim() && idrAmount === null) found.idr = 'Whole rupiah only, for example 129000.'
    if (usd.trim() && usdCents === null) found.usd = 'For example 10.99.'
    if (!idr.trim() && !usd.trim()) found.idr = 'Set at least one price.'
    if (!/^[a-z]{2}$/.test(language)) found.language = 'Two letters, for example en or id.'
    if (pageCount && !/^[1-9]\d{0,4}$/.test(pageCount)) found.pageCount = 'A whole number of pages.'
    if (publish && !files.cover) found.cover = 'A cover is needed to publish.'
    if (publish && !files.pdf && !files.epub) found.pdf = 'Add a PDF or an EPUB to publish.'
    return found
  }

  const mark = (step: Step, state: StepState) => setSteps((current) => ({ ...current, [step]: state }))

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setFailure('')
    const found = validate()
    setErrors(found)
    if (Object.keys(found).length) return setFailure('Please check the highlighted fields.')

    setBusy(true)
    let current: Step = 'book'
    try {
      const data = {
        title: title.trim(),
        authors: authors.split(',').map((a) => a.trim()).filter(Boolean),
        description: description.trim(),
        prices: [...(idrAmount !== null ? [{ currency: 'IDR', amount: idrAmount }] : []), ...(usdCents !== null ? [{ currency: 'USD', amount: usdCents }] : [])],
        categories: picked,
        language,
        pageCount: pageCount ? Number(pageCount) : null,
        publisher: publisher.trim() || null,
        isbn: isbn.trim() || null,
      }

      mark('book', { status: 'working' })
      let slug = ''
      if (saved.current.bookId) {
        slug = (await send<{ doc: { slug: string } }>(`/api/books/${saved.current.bookId}?depth=0`, 'PATCH', data)).doc.slug
      } else {
        const created = await send<{ doc: { id: number; slug: string } }>('/api/books?depth=0', 'POST', { ...data, status: 'draft' })
        saved.current.bookId = created.doc.id
        slug = created.doc.slug
      }
      const bookId = saved.current.bookId as number
      mark('book', { status: 'done' })

      for (const kind of ['cover', 'pdf', 'epub'] as const) {
        const file = files[kind]
        if (!file || saved.current.uploaded[kind] === file) continue
        current = kind
        mark(kind, { status: 'working', progress: 0 })
        // A different file chosen after an earlier upload replaces it: a book has one file per format.
        const previous = saved.current.documents[kind]
        if (previous && kind !== 'cover') {
          const response = await fetch(`/api/book-files/${previous}`, { method: 'DELETE', credentials: 'include' })
          if (!response.ok) throw new ApiError('Could not remove the file uploaded earlier.')
          delete saved.current.documents[kind]
        }
        const documentId = await uploadDocument({
          collection: kind === 'cover' ? 'covers' : 'book-files',
          file,
          mimeType: mimeOf(kind, file) as string,
          data: kind === 'cover' ? { alt: `Cover of ${data.title}`.slice(0, 200) } : { book: bookId },
          direct,
          onProgress: (progress) => mark(kind, { status: 'working', progress }),
        })
        saved.current.documents[kind] = documentId
        if (kind === 'cover') await send(`/api/books/${bookId}?depth=0`, 'PATCH', { cover: documentId })
        saved.current.uploaded[kind] = file
        mark(kind, { status: 'done' })
      }

      if (publish) {
        current = 'publish'
        mark('publish', { status: 'working' })
        await send(`/api/books/${bookId}?depth=0`, 'PATCH', { status: 'published' })
        mark('publish', { status: 'done' })
      }
      setDone({ id: bookId, slug, published: publish })
    } catch (error) {
      mark(current, { status: 'failed', progress: 1 })
      const raw = error instanceof Error ? error.message : 'Something went wrong.'
      // The server checks what is inside the file, not its name.
      const reason =
        (current === 'pdf' || current === 'epub') && /not allowed|invalid pdf|only pdf/i.test(raw)
          ? `The ${KINDS[current].label} is not a real ${current.toUpperCase()}. Choose another file.`
          : raw
      setFailure(saved.current.bookId ? `${reason} The book is saved as a draft; fix the problem and press the button again to continue.` : reason)
    } finally {
      setBusy(false)
    }
  }

  if (done) {
    return (
      <div className="cs-done" role="status">
        <h2>{done.published ? 'The book is on sale' : 'Saved as a draft'}</h2>
        <p className="cs-muted">{done.published ? 'It can take a moment before the shop list shows it.' : 'Open it to publish when you are ready.'}</p>
        <div className="cs-done__links">
          {done.published && (
            <a className="cs-button" href={`/books/${done.slug}`} target="_blank" rel="noopener">
              See it in the store
            </a>
          )}
          <Link className="cs-secondary" href={`/admin/collections/books/${done.id}`}>
            Open the book
          </Link>
          {/* A full reload on purpose: it empties the form. */}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a className="cs-secondary" href="/admin/add-book">
            Add another book
          </a>
        </div>
      </div>
    )
  }

  // A field's message goes away as soon as it is edited ("set at least one price" belongs to both price boxes).
  const clear = (key: string) => () => {
    setFailure('')
    setErrors((list) => ({ ...list, [key]: '', ...(key === 'usd' ? { idr: '' } : {}) }))
  }
  const field = (key: string, label: string, input: React.ReactNode, hint?: string) => (
    <label className="cs-field" onInput={clear(key)}>
      <span className="cs-field__label">{label}</span>
      {input}
      {errors[key] ? <span className="cs-error">{errors[key]}</span> : hint ? <span className="cs-muted">{hint}</span> : null}
    </label>
  )
  const working = (Object.keys(steps) as Step[]).find((step) => steps[step]?.status === 'working')
  const doing: Record<Step, string> = { book: 'Saving the book…', cover: 'Uploading the cover…', pdf: 'Uploading the PDF…', epub: 'Uploading the EPUB…', publish: 'Publishing…' }

  return (
    <form className="cs-form" onSubmit={submit} noValidate>
      <fieldset className="cs-form__column" disabled={busy}>
        <section className="cs-panel">
          <h2>About the book</h2>
          {field('title', 'Title', <input value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} />)}
          {field('authors', 'Authors', <input value={authors} maxLength={600} onChange={(e) => setAuthors(e.target.value)} />, 'Separate several authors with commas.')}
          {field('description', 'Description', <textarea value={description} maxLength={5000} rows={5} onChange={(e) => setDescription(e.target.value)} />)}
          {categories.length > 0 && (
            <div className="cs-field">
              <span className="cs-field__label">Categories</span>
              <div className="cs-chips">
                {categories.map((category) => (
                  <label key={category.id} className={`cs-chip${picked.includes(category.id) ? ' is-on' : ''}`}>
                    <input type="checkbox" checked={picked.includes(category.id)} onChange={(e) => setPicked((list) => (e.target.checked ? [...list, category.id] : list.filter((id) => id !== category.id)))} />
                    {category.name}
                  </label>
                ))}
              </div>
            </div>
          )}
        </section>

        <section className="cs-panel">
          <h2>Price</h2>
          <div className="cs-two">
            {field('idr', 'Rupiah (Indonesian store)', <input inputMode="numeric" placeholder="129000" value={idr} onChange={(e) => setIdr(e.target.value)} />, idrAmount !== null ? `Customers see ${formatAmount(idrAmount, 'IDR')}` : 'Leave empty to not sell in rupiah.')}
            {field('usd', 'US dollars (English store)', <input inputMode="decimal" placeholder="9.99" value={usd} onChange={(e) => setUsd(e.target.value)} />, usdCents !== null ? `Customers see ${formatAmount(usdCents, 'USD')}` : 'Leave empty to not sell in dollars.')}
          </div>
        </section>

        <details className="cs-panel">
          <summary>More details (optional)</summary>
          <div className="cs-two">
            {field('language', 'Language', <input value={language} maxLength={2} onChange={(e) => setLanguage(e.target.value.toLowerCase())} />)}
            {field('pageCount', 'Pages', <input inputMode="numeric" value={pageCount} onChange={(e) => setPageCount(e.target.value)} />)}
            {field('publisher', 'Publisher', <input value={publisher} maxLength={120} onChange={(e) => setPublisher(e.target.value)} />)}
            {field('isbn', 'ISBN', <input value={isbn} maxLength={20} onChange={(e) => setIsbn(e.target.value)} />)}
          </div>
        </details>
      </fieldset>

      <fieldset className="cs-form__column" disabled={busy}>
        <section className="cs-panel">
          <h2>Files</h2>
          {(['cover', 'pdf', 'epub'] as const).map((kind) => (
            <FileBox key={kind} kind={kind} file={files[kind]} onPick={(file) => pick(kind, file)} state={steps[kind]} error={errors[kind]} />
          ))}
        </section>

        <section className="cs-panel">
          <label className="cs-check-line">
            <input type="checkbox" checked={publish} onChange={(e) => setPublish(e.target.checked)} />
            <span>
              <strong>Put it on sale now</strong>
              <span className="cs-muted">Untick to keep it as a draft.</span>
            </span>
          </label>
          {failure && (
            <p className="cs-alert" role="alert">
              {failure}
            </p>
          )}
          <button type="submit" className="cs-button cs-button--wide">
            {busy ? (working ? doing[working] : 'Working…') : publish ? 'Add and publish' : 'Save as draft'}
          </button>
        </section>
      </fieldset>
    </form>
  )
}
