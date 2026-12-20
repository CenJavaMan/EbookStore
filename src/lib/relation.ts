/** A Payload relationship value is either an id or, when populated, the document. */
export const relationId = (value: unknown): number | string | undefined =>
  typeof value === 'object' && value !== null
    ? (value as { id: number | string }).id
    : (value as number | string | undefined)
