import type { CollectionConfig } from 'payload'

import { isStaff } from '../access/index.ts'
import { slugField } from '../fields/slug.ts'
import { revalidateCatalogAfterChange, revalidateCatalogAfterDelete } from '../lib/catalog/revalidate.ts'

export const Categories: CollectionConfig = {
  slug: 'categories',
  admin: {
    group: 'Catalog',
    useAsTitle: 'name',
    defaultColumns: ['name', 'slug', 'updatedAt'],
    description: 'Groups books on the storefront (for example Baking or Indonesian Cuisine). Customers can filter by category.',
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
    { name: 'name', type: 'text', required: true, unique: true, maxLength: 80 },
    slugField('name'),
    { name: 'description', type: 'textarea', maxLength: 500 },
  ],
}
