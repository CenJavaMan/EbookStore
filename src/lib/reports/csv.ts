export type CsvCell = string | number | null | undefined

/**
 * Spreadsheet programs run text that starts with = + - @ (or a tab or carriage return) as a formula. A book
 * title or any other text we export must never do that, so such text gets a leading apostrophe.
 * Numbers are written as numbers and never touched.
 */
const FORMULA_START = /^[=+\-@\t\r]/

export function csvCell(value: CsvCell): string {
  if (value === null || value === undefined) return ''
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : ''
  const safe = FORMULA_START.test(value) ? `'${value}` : value
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

/** A CSV file as text, with a byte order mark so Excel reads UTF-8 correctly. */
export const toCsv = (rows: CsvCell[][]): string => `\uFEFF${rows.map((row) => row.map(csvCell).join(',')).join('\r\n')}\r\n`
