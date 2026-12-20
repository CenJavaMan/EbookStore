/**
 * Helpers for testing the storefront like a browser without JavaScript:
 * a cookie jar, HTML form parsing, and form submission (which is how Next.js
 * server actions work when JS is off).
 */
import { BASE } from './helpers.mjs'

const decode = (s) =>
  s.replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')

const attrsOf = (tag) => {
  const attrs = {}
  for (const m of tag.matchAll(/([a-zA-Z_:][\w:.-]*)(?:="([^"]*)")?/g)) attrs[m[1].toLowerCase()] = m[2] === undefined ? '' : decode(m[2])
  return attrs
}

export class Session {
  constructor(cookies = {}) {
    this.jar = new Map(Object.entries(cookies))
    this.raw = new Map() // last Set-Cookie line per cookie name, for attribute checks
  }

  cookie(name) {
    return this.jar.get(name)
  }

  set(name, value) {
    this.jar.set(name, value)
  }

  header() {
    return [...this.jar].map(([k, v]) => `${k}=${v}`).join('; ')
  }

  store(res) {
    for (const line of res.headers.getSetCookie?.() ?? []) {
      const [pair, ...attrs] = line.split(';').map((p) => p.trim())
      const eq = pair.indexOf('=')
      const name = pair.slice(0, eq)
      const value = pair.slice(eq + 1)
      const maxAge = attrs.find((a) => /^max-age=/i.test(a))
      const expires = attrs.find((a) => /^expires=/i.test(a))
      const gone =
        value === '' ||
        (maxAge && Number(maxAge.split('=')[1]) <= 0) ||
        (expires && new Date(expires.split('=')[1]).getTime() < Date.now())
      this.raw.set(name, line)
      if (gone) this.jar.delete(name)
      else this.jar.set(name, value)
    }
  }

  async request(path, { method = 'GET', body, headers = {} } = {}) {
    const res = await fetch(path.startsWith('http') ? path : `${BASE}${path}`, {
      method,
      body,
      redirect: 'manual',
      // Browsers always send Sec-Fetch-Site. Payload relies on it (or Origin) to accept cookie sessions.
      headers: { 'Sec-Fetch-Site': 'same-origin', ...(this.jar.size ? { Cookie: this.header() } : {}), ...headers },
    })
    this.store(res)
    // React inserts <!-- --> between adjacent text nodes. Drop comments so text can be matched.
    const html = (await res.text()).replace(/<!--[\s\S]*?-->/g, '')
    return { status: res.status, html, location: res.headers.get('location'), headers: res.headers }
  }

  get(path, options) {
    return this.request(path, options)
  }
}

/** Every <form> on the page with its hidden fields, inputs and buttons. */
export function parseForms(html) {
  return [...html.matchAll(/<form\b([^>]*)>([\s\S]*?)<\/form>/g)].map((m) => {
    const attrs = attrsOf(m[1])
    const inner = m[2]
    return {
      attrs,
      inputs: [...inner.matchAll(/<input\b([^>]*?)\/?>/g)].map((i) => attrsOf(i[1])),
      buttons: [...inner.matchAll(/<button\b([^>]*)>/g)].map((b) => attrsOf(b[1])),
      html: inner,
    }
  })
}

/**
 * Loads `path`, finds the form chosen by `pick`, fills it in and submits it the way a browser
 * without JavaScript would: all hidden fields (including the server action id) plus `fields`.
 * Pass `fresh: html` to reuse an already loaded page.
 */
export async function submitForm(session, path, pick, fields = {}, { origin = BASE, button, page } = {}) {
  const loaded = page ?? (await session.get(path))
  const form = parseForms(loaded.html).find(pick)
  if (!form) throw new Error(`No matching form on ${path}`)
  const data = new FormData()
  for (const input of form.inputs) {
    if (!input.name) continue
    if (input.type === 'hidden') data.append(input.name, input.value ?? '')
  }
  for (const [name, value] of Object.entries(fields)) {
    data.delete(name)
    data.append(name, value)
  }
  const submit = button ? form.buttons.find((b) => b.name === button.name && b.value === button.value) : null
  if (submit?.name) data.append(submit.name, submit.value ?? '')
  const target = form.attrs.action ? form.attrs.action : path
  return session.request(target, { method: 'POST', body: data, headers: { Origin: origin } })
}

/** Convenience pickers. */
export const hasField = (name, value) => (form) => form.inputs.some((i) => i.name === name && (value === undefined || String(i.value) === String(value)))
