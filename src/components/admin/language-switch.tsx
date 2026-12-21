'use client'

/** A year is what a person expects from "remember my language". */
function remember(language: string) {
  document.cookie = `payload-lng=${language}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax${location.protocol === 'https:' ? '; secure' : ''}`
  location.reload()
}

/**
 * EN / ID for the admin panel. Payload reads the choice from the `payload-lng` cookie (the same one its account
 * page writes) and renders every screen in that language, so switching reloads the page.
 */
export function LanguageSwitch({ current, label }: { current: string; label: string }) {
  const choose = (language: string) => {
    if (language !== current) remember(language)
  }
  return (
    <div className="cs-lang" role="group" aria-label={label}>
      {(['en', 'id'] as const).map((language) => (
        <button key={language} type="button" lang={language} aria-pressed={current === language} className={current === language ? 'is-active' : undefined} onClick={() => choose(language)}>
          {language.toUpperCase()}
        </button>
      ))}
    </div>
  )
}
