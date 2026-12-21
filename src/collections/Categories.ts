import type { CollectionConfig } from 'payload'

import { isStaff } from '../access/index.ts'
import { slugField } from '../fields/slug.ts'
import { revalidateCatalogAfterChange, revalidateCatalogAfterDelete } from '../lib/catalog/revalidate.ts'
import { both } from '../fields/admin-cells.ts'

export const Categories: CollectionConfig = {
  slug: 'categories',
  labels: { singular: both('Category', 'Kategori'), plural: both('Categories', 'Kategori') },
  admin: {
    group: both('Catalog', 'Katalog'),
    useAsTitle: 'name',
    defaultColumns: ['name', 'slug', 'updatedAt'],
  },
  access: {
    read: () => true, // public: used by the storefront filters
    create: isStaff,
    update: isStaff,
    delete: isStaff,
  },
  hooks: {
    afterChange: [revalidateCatalogAfterChange],
    afterDelete: [revalidateCatalogAfterDelete],
  },
  fields: [
    { name: 'name', label: both('Name', 'Nama'), type: 'text', required: true, unique: true, maxLength: 80 },
    slugField('name'),
    { name: 'description', label: both('Description', 'Deskripsi'), type: 'textarea', maxLength: 500 },
  ],
}
