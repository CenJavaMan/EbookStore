import Link from 'next/link'
import type { UIFieldServerProps } from 'payload'

/**
 * Sidebar card on the book form: what is done and what is missing before the book can go on sale. It mirrors the
 * rules the server enforces when you press Publish (a cover and at least one ebook file), plus the things a
 * customer would notice (a price, a description, an EPUB for phone readers).
 */
export async function PublishChecklist({ data, id, payload }: UIFieldServerProps) {
  const saved = id !== undefined && id !== null
  let formats: string[] = []
  if (saved) {
    const files = await payload.find({ collection: 'book-files', where: { book: { equals: id } }, limit: 5, depth: 0, pagination: false, select: { format: true }, overrideAccess: true })
    formats = files.docs.map((file) => String(file.format))
  }
  const prices = Array.isArray(data?.prices) ? data.prices.length : 0
  const items: { ok: boolean; label: string; required: boolean }[] = [
    { ok: Boolean(data?.cover), label: 'Cover image', required: true },
    { ok: formats.length > 0, label: 'At least one ebook file', required: true },
    { ok: prices > 0, label: 'A price', required: true },
    { ok: Boolean(data?.description), label: 'Description', required: true },
    { ok: formats.includes('pdf'), label: 'PDF file', required: false },
    { ok: formats.includes('epub'), label: 'EPUB file (reads best on phones)', required: false },
  ]
  const ready = items.filter((item) => item.required).every((item) => item.ok)
  return (
    <div className="cs-check">
      <strong>{!saved ? 'Before publishing' : ready ? 'Ready to publish' : 'Not ready to publish yet'}</strong>
      <ul>
        {items.map((item) => (
          <li key={item.label} className={item.ok ? 'is-done' : item.required ? 'is-missing' : 'is-optional'}>
            <span aria-hidden>{item.ok ? '✓' : item.required ? '✗' : '○'}</span>
            {item.label}
            {!item.ok && !item.required && <small> (optional)</small>}
          </li>
        ))}
      </ul>
      {!saved ? (
        <p>Save the book first. Then add its files under Book files.</p>
      ) : formats.length === 0 ? (
        <p>
          <Link href="/admin/collections/book-files/create">Upload the ebook file</Link>, choosing this book.
        </p>
      ) : null}
      <style>{`
        .cs-check { border: 1px solid var(--theme-elevation-150); background: var(--theme-elevation-50); border-radius: var(--style-radius-m); padding: 0.9rem 1rem; margin-bottom: 1.25rem; font-size: 0.9rem; }
        .cs-check ul { list-style: none; margin: 0.6rem 0 0; padding: 0; display: flex; flex-direction: column; gap: 0.3rem; }
        .cs-check li span { display: inline-block; width: 1.3rem; font-weight: 700; }
        .cs-check .is-done span { color: var(--theme-success-600); }
        .cs-check .is-missing { color: var(--theme-error-700); }
        .cs-check .is-optional { color: var(--theme-elevation-600); }
        .cs-check p { margin: 0.7rem 0 0; color: var(--theme-elevation-700); }
      `}</style>
    </div>
  )
}
