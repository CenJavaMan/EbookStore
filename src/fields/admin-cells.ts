import type { DateField, PayloadRequest } from 'payload'

/** A label in both admin languages. */
export const both = (en: string, id: string): Record<string, string> => ({ en, id })

/** A message in the language of the person who triggered it (for errors raised on the server). */
export const say = (req: Partial<PayloadRequest>, en: string, id: string): string => (req.i18n?.language === 'id' ? id : en)

/** Path of a cell component in src/components/admin/cells.tsx, as Payload's import map expects it. */
export const cell = (name: string) => `/components/admin/cells#${name}`

/**
 * Payload adds `createdAt` and `updatedAt` itself and shows them in UTC with a long format. Declaring the field
 * ourselves (same name, same column, same index) lets the lists show Jakarta time and a friendlier label.
 */
export const timestampField = (name: 'createdAt' | 'updatedAt', label: Record<string, string>): DateField => ({
  name,
  type: 'date',
  label,
  index: true,
  admin: { disableBulkEdit: true, hidden: true, components: { Cell: cell('DateTimeCell') } },
})
