import { ValidationError, type CollectionConfig } from 'payload'

import { isStaff } from '../access/index.ts'
import { revalidateCatalogAfterChange, revalidateCatalogAfterDelete } from '../lib/catalog/revalidate.ts'
import { both, say } from '../fields/admin-cells.ts'

const MAX_COVER_BYTES = 5 * 1024 * 1024

export const Covers: CollectionConfig = {
  slug: 'covers',
  labels: { singular: both('Cover', 'Sampul'), plural: both('Covers', 'Sampul') },
  admin: {
    group: both('Catalog', 'Katalog'),
    useAsTitle: 'alt',
    defaultColumns: ['alt', 'filename', 'updatedAt'],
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
            errors: [{ message: say(req, 'Cover images must be 5 MB or smaller.', 'Gambar sampul maksimal 5 MB.'), path: 'file' }],
          })
        }
        return data
      },
    ],
  },
  fields: [
    {
      name: 'alt', label: both('Image description', 'Deskripsi gambar'),
      type: 'text',
      required: true,
      maxLength: 200,
      admin: { description: both('The book title is enough.', 'Cukup judul bukunya.') },
    },
  ],
}
