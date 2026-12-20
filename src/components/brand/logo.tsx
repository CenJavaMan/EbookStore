import { cn } from '@/lib/utils'

/**
 * The Cookshelf mark: a chef's toque resting on an open cookbook.
 * Geometry lives here once; `public/icon.svg` is the same drawing with fixed colors.
 */
export function LogoGlyph({ background, foreground }: { background: string; foreground: string }) {
  return (
    <>
      <rect width="48" height="48" rx="12" fill={background} />
      <g fill={foreground}>
        <circle cx="17.5" cy="15.5" r="5.5" />
        <circle cx="24" cy="12.5" r="6.5" />
        <circle cx="30.5" cy="15.5" r="5.5" />
        <rect x="17" y="16" width="14" height="8.5" rx="1.5" />
        <path d="M7.5 29.5Q15.5 26.5 23.25 30.5V40.5Q15.5 37 7.5 40Z" />
        <path d="M40.5 29.5Q32.5 26.5 24.75 30.5V40.5Q32.5 37 40.5 40Z" />
      </g>
      <rect x="17" y="21.5" width="14" height="1.6" fill={background} />
    </>
  )
}

/** The mark alone, colored by the site theme. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true" focusable="false" className={cn('size-8 shrink-0', className)}>
      <LogoGlyph background="var(--primary)" foreground="var(--primary-foreground)" />
    </svg>
  )
}

/** Mark plus the name set in the heading font. Pass `name` from the site messages. */
export function Logo({ name, className, hideNameOnMobile = false }: { name: string; className?: string; hideNameOnMobile?: boolean }) {
  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <LogoMark />
      <span className={cn('font-heading text-xl font-semibold tracking-tight', hideNameOnMobile && 'max-sm:sr-only')}>{name}</span>
    </span>
  )
}
