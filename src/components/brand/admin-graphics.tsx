import { LogoGlyph } from './logo'

// The admin panel has its own theme, so these use fixed brand colors instead of the storefront variables.
const TERRACOTTA = '#b4502b'
const CREAM = '#fff6e9'

/** Shown on the admin login screen. */
export function AdminLogo() {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.75rem' }}>
      <svg viewBox="0 0 48 48" width="56" height="56" aria-hidden="true">
        <LogoGlyph background={TERRACOTTA} foreground={CREAM} />
      </svg>
      <span style={{ fontFamily: 'Georgia, "Times New Roman", serif', fontSize: '2rem', fontWeight: 600, letterSpacing: '-0.02em' }}>Cookshelf</span>
    </span>
  )
}

/** Shown in the admin navigation. */
export function AdminIcon() {
  return (
    <svg viewBox="0 0 48 48" width="28" height="28" aria-label="Cookshelf">
      <LogoGlyph background={TERRACOTTA} foreground={CREAM} />
    </svg>
  )
}
