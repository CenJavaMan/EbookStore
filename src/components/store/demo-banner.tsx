import { isDemoMode } from '@/lib/demo'
import type { Messages } from '@/lib/i18n/messages'

/** Shown only when DEMO_MODE=true. Sets expectations for anyone who finds the demo site. */
export function DemoBanner({ t }: { t: Messages }) {
  if (!isDemoMode()) return null
  return (
    <div role="note" className="bg-amber-100 px-4 py-1.5 text-center text-xs text-amber-950 dark:bg-amber-950 dark:text-amber-100">
      {t.demoBanner}
    </div>
  )
}
