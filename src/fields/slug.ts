import type { TextField, TextFieldSingleValidation } from 'payload'

import { SLUG_PATTERN, slugify } from '../lib/slugify.ts'

const validateSlug: TextFieldSingleValidation = (value) =>
  typeof value === 'string' && SLUG_PATTERN.test(value)
    ? true
    : 'Slug may only contain lowercase letters, numbers and single hyphens. Enter one manually if the title has no Latin letters.'

/**
 * URL identifier. Generated from `sourceField` on creation when left empty and
 * never changed automatically afterwards, so public URLs stay stable.
 */
export const slugField = (sourceField: string): TextField => ({
  name: 'slug',
  type: 'text',
  required: true,
  unique: true,
  index: true,
  maxLength: 100,
  admin: {
    position: 'sidebar',
    description: 'URL identifier. Generated from the title or name when left empty.',
  },
  hooks: {
    beforeValidate: [
      ({ value, siblingData, originalDoc, operation }) => {
        if (typeof value === 'string' && value.trim()) return slugify(value)
        if (operation === 'update' && originalDoc?.slug) return originalDoc.slug
        return slugify(String(siblingData?.[sourceField] ?? ''))
      },
    ],
  },
  validate: validateSlug,
})
