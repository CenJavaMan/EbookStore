import Link from 'next/link'

export type ReaderState = 'loading' | 'ready' | 'error' | 'login'

/** What to show instead of the book while it opens, or when it cannot be opened. */
export function ReaderStatus({ state, opening, failed, loginAgain, loginHref }: { state: ReaderState; opening: string; failed: string; loginAgain: string; loginHref: string }) {
  if (state === 'ready') return null
  return (
    <div role={state === 'loading' ? 'status' : 'alert'} className="absolute inset-0 z-10 flex items-center justify-center bg-background/80 p-6 text-center text-sm text-muted-foreground">
      {state === 'loading' && <p>{opening}</p>}
      {state === 'error' && <p className="text-destructive">{failed}</p>}
      {state === 'login' && (
        <Link href={loginHref} className="font-medium text-foreground underline underline-offset-4">
          {loginAgain}
        </Link>
      )}
    </div>
  )
}
