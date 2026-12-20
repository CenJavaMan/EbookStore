/**
 * Dark mode. The visitor's explicit choice is kept in the `theme` cookie ("light" or "dark").
 * Without the cookie the site follows the operating system setting.
 * The cookie is readable by JavaScript on purpose: the toggle writes it, and it holds no personal data.
 */
export const THEME_COOKIE = 'theme'
export type Theme = 'light' | 'dark'

export const isTheme = (value: unknown): value is Theme => value === 'light' || value === 'dark'

/**
 * Runs in <head> before the first paint, so there is no flash of the wrong theme when the visitor
 * follows the system setting. It only adds or removes the `dark` class on <html>.
 */
export const THEME_INIT_SCRIPT = `(function(){try{var m=document.cookie.match(/(?:^|; )${THEME_COOKIE}=(light|dark)/);var d=m?m[1]==='dark':window.matchMedia('(prefers-color-scheme: dark)').matches;document.documentElement.classList.toggle('dark',d)}catch(e){}})()`
