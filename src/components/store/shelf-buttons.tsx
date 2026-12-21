import { BookmarkCheck, BookmarkPlus, CheckCircle2, Circle } from 'lucide-react'

import { setShelfAction } from '@/actions/library'
import type { Messages } from '@/lib/i18n/messages'
import type { Shelf } from '@/lib/library'
import { cn } from '@/lib/utils'

const toggle = (on: boolean) =>
  cn(
    'inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/60',
    on ? 'border-primary bg-primary/10 text-primary' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
  )

/** One form per button, so both work without JavaScript. Pressing an active button takes the book off the list. */
function ShelfButton({ bookId, shelf, on, label, icon }: { bookId: number; shelf: Shelf; on: boolean; label: string; icon: React.ReactNode }) {
  return (
    <form action={setShelfAction}>
      <input type="hidden" name="bookId" value={bookId} />
      <input type="hidden" name="shelf" value={on ? 'none' : shelf} />
      <button type="submit" className={toggle(on)} aria-pressed={on}>
        {icon}
        {label}
      </button>
    </form>
  )
}

export function ShelfButtons({ bookId, title, shelf, t }: { bookId: number; title: string; shelf: Shelf | null; t: Messages }) {
  const want = shelf === 'want_to_read'
  const done = shelf === 'finished'
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label={t.readingList(title)}>
      <ShelfButton bookId={bookId} shelf="want_to_read" on={want} label={t.wantToRead} icon={want ? <BookmarkCheck className="size-3.5" aria-hidden /> : <BookmarkPlus className="size-3.5" aria-hidden />} />
      <ShelfButton bookId={bookId} shelf="finished" on={done} label={done ? t.finishedReading : t.markFinished} icon={done ? <CheckCircle2 className="size-3.5" aria-hidden /> : <Circle className="size-3.5" aria-hidden />} />
    </div>
  )
}
