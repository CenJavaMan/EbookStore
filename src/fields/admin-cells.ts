import type { DateField } from 'payload'

/** Path of a cell component in src/components/admin/cells.tsx, as Payload's import map expects it. */
export const cell = (name: string) => `/components/admin/cells#${name}`

/**
 * Payload adds `createdAt` and `updatedAt` itself and shows them in UTC with a long format. Declaring the field
 * ourselves (same name, same column, same index) lets the lists show Jakarta time and a friendlier label.
 */
export const timestampField = (name: 'createdAt' | 'updatedAt', label: string): DateField => ({
  name,
  type: 'date',
  label,
  index: true,
  admin: { disableBulkEdit: true, hidden: true, components: { Cell: cell('DateTimeCell') } },
})

/** "pending" -> "Pending", for select options shown in filters. */
export const titleCase = (value: string): string => value.charAt(0).toUpperCase() + value.slice(1)
