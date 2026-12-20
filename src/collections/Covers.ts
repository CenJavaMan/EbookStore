import { ValidationError, type CollectionConfig } from 'payload'

import { isStaff } from '../access/index.ts'
import { revalidateCatalogAfterChange, revalidateCatalogAfterDelete } from '../lib/catalog/revalidate.ts'

const MAX_COVER_BYTES = 5 * 1024 * 1024

export const Covers: CollectionConfig = {
  slug: 'covers',
  labels: { singular: 'Cover', plural: 'Covers' },
  admin: {
    group: 'Catalog',
    useAsTitle: 'alt',
    defaultColumns: ['alt', 'filename', 'updatedAt'],
    description: 'Cover images. Upload one here, then pick it on the book. Portrait 2:3 (for example 1200 x 1800) looks best.',
  },
  access: {
    // Covers are marketing images and are shown to guests.
    read: () => true,
    create: isStaff,
    update: isStaff,
    delete: isStaff,
  },
  upload: {
    mimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
    focalPoint: false,
    crop: false,
    adminThumbnail: 'thumbnail',
    imageSizes: [
      { name: 'thumbnail', width: 200, height: undefined, formatOptions: { format: 'webp' } },
      { name: 'card', width: 400, height: undefined, formatOptions: { format: 'webp' } },
      { name: 'detail', width: 800, height: undefined, formatOptions: { format: 'webp' } },
    ],
  },
  hooks: {
    afterChange: [revalidateCatalogAfterChange],
    afterDelete: [revalidateCatalogAfterDelete],
    beforeValidate: [
      ({ data, req }) => {
        const size = req.file?.size
        if (typeof size === 'number' && size > MAX_COVER_BYTES) {
          throw new ValidationError({
            errors: [{ message: 'Cover images must be 5 MB or smaller.', path: 'file' }],
          })
        }
        return data
      },
    ],
  },
  fields: [
    {
      name: 'alt',
      type: 'text',
      required: true,
      maxLength: 200,
      admin: { description: 'Short description for screen readers, e.g. the book title.' },
    },
  ],
}
