import type { Messages } from '@/lib/i18n/messages'

export type ReaderLabels = Messages['reader']

export type ReaderProps = {
  slug: string
  /** Same-origin address of the file. The server checks ownership on every request. */
  fileUrl: string
  labels: ReaderLabels
  /** Where to send someone whose session ended while reading. */
  loginHref: string
}

/** Fills "Page {page} of {total}" style labels. */
export const fill = (template: string, values: Record<string, string | number>): string =>
  template.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ''))
