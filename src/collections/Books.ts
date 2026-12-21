import {
  APIError,
  ValidationError,
  type CollectionConfig,
  type ArrayFieldValidation,
  type NumberFieldSingleValidation,
  type TextFieldSingleValidation,
  type Where,
} from 'payload'

import { hasRole, isStaff } from '../access/index.ts'
import { both, cell, say, timestampField } from '../fields/admin-cells.ts'
import { slugField } from '../fields/slug.ts'
import { CURRENCIES, isCurrency } from '../lib/currency.ts'
import { revalidateCatalogAfterChange, revalidateCatalogAfterDelete } from '../lib/catalog/revalidate.ts'

const validateAmount: NumberFieldSingleValidation = (value) =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0
    ? true
    : 'Amount must be a whole number of 0 or more. IDR: whole rupiah. USD: cents.'

const validatePrices: ArrayFieldValidation = (value) => {
  const rows = Array.isArray(value) ? (value as { currency?: unknown }[]) : []
  if (rows.length < 1) return 'Add at least one price.'
  const currencies = rows.map((row) => row.currency)
  if (!currencies.every(isCurrency)) return 'Unsupported currency.'
  if (new Set(currencies).size !== currencies.length) return 'Each currency can only be listed once.'
  return true
}

const validatePageCount: NumberFieldSingleValidation = (value) =>
  value == null || (Number.isInteger(value) && value > 0) ? true : 'Page count must be a positive whole number.'

const validateIsbn: TextFieldSingleValidation = (value) =>
  !value || /^(?:\d{9}[\dX]|\d{13})$/.test(value)
    ? true
    : 'ISBN must be 10 or 13 characters (digits, final character of an ISBN-10 may be X).'

const validateLanguage: TextFieldSingleValidation = (value) =>
  typeof value === 'string' && /^[a-z]{2}$/.test(value)
    ? true
    : 'Use a two-letter ISO 639-1 language code, e.g. "en".'

export const Books: CollectionConfig = {
  slug: 'books',
  labels: { singular: both('Book', 'Buku'), plural: both('Books', 'Buku') },
  admin: {
    group: both('Catalog', 'Katalog'),
    useAsTitle: 'title',
    defaultColumns: ['title', 'authors', 'status', 'prices', 'updatedAt'],
  },
  access: {
    // Guests and buyers see published books only. Staff see everything.
    read: ({ req: { user } }): boolean | Where =>
      hasRole(user, 'superadmin', 'owner') ? true : { status: { equals: 'published' } },
    create: isStaff,
    update: isStaff,
    delete: isStaff,
  },
  hooks: {
    afterChange: [revalidateCatalogAfterChange],
    afterDelete: [revalidateCatalogAfterDelete],
    beforeChange: [
      // A book can only go live when it can actually be sold.
      async ({ data, originalDoc, req }) => {
        const status = data.status ?? originalDoc?.status
        if (status !== 'published') return data

        const cover = 'cover' in data ? data.cover : originalDoc?.cover
        const errors: { message: string; path: string }[] = []
        if (!cover) errors.push({ message: say(req, 'A cover is required to publish.', 'Sampul wajib ada untuk menerbitkan.'), path: 'cover' })

        let fileCount = 0
        if (originalDoc?.id) {
          const result = await req.payload.count({
            collection: 'book-files',
            where: { book: { equals: originalDoc.id } },
            overrideAccess: true,
            req,
          })
          fileCount = result.totalDocs
        }
        if (fileCount === 0) {
          errors.push({
            message: say(req, 'Save the book as a draft and upload at least one ebook file (PDF or EPUB) before publishing.', 'Simpan buku sebagai draf dan unggah minimal satu file ebook (PDF atau EPUB) sebelum menerbitkan.'),
            path: 'status',
          })
        }
        if (errors.length) throw new ValidationError({ collection: 'books', errors, req })

        if (!data.publishedAt && !originalDoc?.publishedAt) data.publishedAt = new Date().toISOString()
        return data
      },
    ],
    beforeDelete: [
      // Files must go first: book_files.book is required and cannot be nulled by the database.
      async ({ id, req }) => {
        // A book that was ordered stays in the history. Unpublish it instead of deleting it.
        const [ordered, owned] = await Promise.all([
          req.payload.count({ collection: 'order-items', where: { book: { equals: id } }, overrideAccess: true, req }),
          req.payload.count({ collection: 'entitlements', where: { book: { equals: id } }, overrideAccess: true, req }),
        ])
        if (ordered.totalDocs > 0 || owned.totalDocs > 0) {
          throw new APIError(say(req, 'This book has been ordered and cannot be deleted. Unpublish it instead.', 'Buku ini sudah pernah dipesan sehingga tidak bisa dihapus. Batalkan penerbitannya saja.'), 400, null, true)
        }
        // Remove the book from every cart first (cart rows cannot be nulled by the database).
        await req.payload.delete({ collection: 'cart-items', where: { book: { equals: id } }, overrideAccess: true, req })
        await req.payload.delete({
          collection: 'book-files',
          where: { book: { equals: id } },
          overrideAccess: true,
          context: { cascadeFromBook: true },
          req,
        })
      },
    ],
  },
  fields: [
    { name: 'title', label: both('Title', 'Judul'), type: 'text', required: true, maxLength: 200 },
    slugField('title'),
    {
      name: 'authors', label: both('Authors', 'Penulis'),
      type: 'text',
      hasMany: true,
      required: true,
      minRows: 1,
      maxRows: 10,
      maxLength: 120,
      admin: { components: { Cell: cell('ListCell') } },
    },
    { name: 'description', label: both('Description', 'Deskripsi'), type: 'textarea', required: true, maxLength: 5000 },
    {
      name: 'prices', label: both('Prices', 'Harga'),
      type: 'array',
      required: true,
      minRows: 1,
      maxRows: CURRENCIES.length,
      labels: { singular: both('Price', 'Harga'), plural: both('Prices', 'Harga') },
      validate: validatePrices,
      admin: {
        description:
          both('IDR in rupiah, USD in cents (999 = $9.99).', 'IDR dalam rupiah, USD dalam sen (999 = $9.99).'),
        components: { Cell: cell('PricesCell') },
      },
      fields: [
        {
          type: 'row',
          fields: [
            {
              name: 'currency', label: both('Currency', 'Mata uang'),
              type: 'select',
              required: true,
              options: CURRENCIES.map((currency) => ({ label: currency, value: currency })),
            },
            { name: 'amount', label: both('Amount', 'Jumlah'), type: 'number', required: true, min: 0, validate: validateAmount },
          ],
        },
      ],
    },
    {
      name: 'pricePreview',
      type: 'ui',
      admin: { components: { Field: '/components/admin/price-preview#PricePreview' } },
    },
    {
      name: 'categories', label: both('Categories', 'Kategori'),
      type: 'relationship',
      relationTo: 'categories',
      hasMany: true,
    },
    { name: 'cover', label: both('Cover', 'Sampul'), type: 'upload', relationTo: 'covers' },
    {
      type: 'row',
      fields: [
        {
          name: 'language', label: both('Language', 'Bahasa'),
          type: 'text',
          required: true,
          defaultValue: 'en',
          maxLength: 2,
          validate: validateLanguage,
        },
        { name: 'pageCount', label: both('Pages', 'Halaman'), type: 'number', min: 1, validate: validatePageCount },
      ],
    },
    {
      type: 'row',
      fields: [
        { name: 'publisher', label: both('Publisher', 'Penerbit'), type: 'text', maxLength: 120 },
        {
          name: 'isbn',
          type: 'text',
          label: 'ISBN',
          maxLength: 13,
          validate: validateIsbn,
          hooks: {
            beforeValidate: [
              ({ value }) =>
                typeof value === 'string' && value.trim()
                  ? value.replace(/[\s-]/g, '').toUpperCase()
                  : undefined,
            ],
          },
        },
      ],
    },
    {
      name: 'status', label: both('Status', 'Status'),
      type: 'select',
      required: true,
      defaultValue: 'draft',
      index: true,
      options: [
        { label: both('Draft', 'Draf'), value: 'draft' },
        { label: both('Published', 'Terbit'), value: 'published' },
      ],
      admin: { position: 'sidebar', components: { Cell: cell('StatusCell') } },
    },
    {
      name: 'readiness',
      type: 'ui',
      admin: { position: 'sidebar', components: { Field: '/components/admin/publish-checklist#PublishChecklist' } },
    },
    {
      name: 'publishedAt', label: both('Published at', 'Tanggal terbit'),
      type: 'date',
      admin: { position: 'sidebar', readOnly: true, date: { pickerAppearance: 'dayAndTime' } },
    },
    timestampField('updatedAt', both('Last edited', 'Terakhir diubah')),
  ],
}
