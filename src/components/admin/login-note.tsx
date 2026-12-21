import type { ServerProps } from 'payload'

import { adminText } from './i18n'
import { LanguageSwitch } from './language-switch'

/** A line above the admin sign-in form, so the page says what it is for, and the EN/ID switch. */
export function LoginNote({ i18n }: ServerProps) {
  const language = i18n?.language
  return (
    <div className="cs-login-note">
      <p>{adminText(language).loginNote}</p>
      <LanguageSwitch current={language ?? 'en'} label={adminText(language).language} />
    </div>
  )
}
