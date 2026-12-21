import { APIError, type CollectionConfig, type PayloadRequest, type SelectFieldSingleValidation, ValidationError, type Where } from 'payload'

import { canAccessAdminPanel, hasRole, isSuperadminField } from '../access/index.ts'
import { isRole, ROLES } from '../access/roles.ts'
import { both, say, timestampField } from '../fields/admin-cells.ts'

const isProduction = process.env.NODE_ENV === 'production'

const PASSWORD_MIN = 8
const PASSWORD_MAX = 128 // long enough for passphrases, short enough to keep hashing cheap

const validateRole: SelectFieldSingleValidation = async (value, { id, req }) => {
  if (!isRole(value)) return 'Role must be one of: superadmin, owner, buyer.'
  if (value === 'owner') {
    // There is exactly one owner (the only seller).
    const where: Where = id
      ? { and: [{ role: { equals: 'owner' } }, { id: { not_equals: id } }] }
      : { role: { equals: 'owner' } }
    const { totalDocs } = await req.payload.count({
      collection: 'users',
      where,
      overrideAccess: true,
      req,
    })
    if (totalDocs > 0) return 'There can only be one owner.'
  }
  return true
}

export const Users: CollectionConfig = {
  slug: 'users',
  labels: { singular: both('Account', 'Akun'), plural: both('Accounts', 'Akun') },
  admin: {
    group: both('Accounts', 'Akun'),
    useAsTitle: 'email',
    defaultColumns: ['email', 'name', 'role', 'createdAt'],
  },
  auth: {
    tokenExpiration: 60 * 60 * 2, // 2 hours
    maxLoginAttempts: 5,
    lockTime: 10 * 60 * 1000, // 10 minutes
    cookies: {
      sameSite: 'Lax',
      secure: isProduction,
    },
  },
  access: {
    // Only superadmin and owner can open the admin panel. Buyers use the storefront.
    admin: ({ req: { user } }) => canAccessAdminPanel(user),

    // Public registration. The role field is superadmin-only, so anonymous
    // sign-ups always become "buyer" (the field default).
    create: () => true,

    read: ({ req: { user } }): boolean | Where => {
      if (!user) return false
      if (hasRole(user, 'superadmin')) return true
      // The owner manages users but never sees superadmin accounts.
      if (hasRole(user, 'owner')) return { role: { not_equals: 'superadmin' } }
      return { id: { equals: user.id } }
    },

    update: ({ req: { user } }): boolean | Where => {
      if (!user) return false
      if (hasRole(user, 'superadmin')) return true
      if (hasRole(user, 'owner')) return { role: { not_equals: 'superadmin' } }
      return { id: { equals: user.id } }
    },

    delete: ({ req: { user } }): boolean | Where => {
      if (!user) return false
      if (hasRole(user, 'superadmin')) return true
      // The owner can delete buyers only. Buyers cannot delete accounts through the API.
      if (hasRole(user, 'owner')) return { role: { equals: 'buyer' } }
      return false
    },

    unlock: ({ req: { user } }) => hasRole(user, 'superadmin', 'owner'),
  },
  hooks: {
    beforeValidate: [
      // Password policy. Applies to the storefront, the API and the admin alike.
      async ({ data, req }) => {
        const password = data?.password
        if (typeof password === 'string' && (password.length < PASSWORD_MIN || password.length > PASSWORD_MAX)) {
          throw new ValidationError({
            collection: 'users',
            errors: [{ message: `Password must be ${PASSWORD_MIN} to ${PASSWORD_MAX} characters.`, path: 'password' }],
            req,
          })
        }
        return data
      },
      // Bootstrap: the very first account ever created becomes the superadmin.
      // The built-in /api/users/first-register endpoint runs with overrideAccess,
      // so field access alone cannot protect it. Create the superadmin before
      // the site is reachable from the internet.
      async ({ data, operation, req }) => {
        if (operation !== 'create') return data
        const { totalDocs } = await req.payload.count({
          collection: 'users',
          overrideAccess: true,
          req,
        })
        if (totalDocs > 0) return data

        // Production safeguard: when INITIAL_ADMIN_EMAIL is set, only that address may create the
        // first account. Without it, whoever reaches /admin first on a fresh deployment would
        // become superadmin. The users table stays empty until the right person signs up.
        const allowed = process.env.INITIAL_ADMIN_EMAIL?.trim().toLowerCase()
        const email = typeof data?.email === 'string' ? data.email.trim().toLowerCase() : ''
        if (allowed && email !== allowed) {
          throw new ValidationError({
            collection: 'users',
            errors: [{ message: 'The first account can only be created with the administrator email configured for this site.', path: 'email' }],
            req,
          })
        }
        return { ...data, role: 'superadmin' }
      },
    ],
    beforeChange: [
      // Never demote the last superadmin.
      async ({ data, originalDoc, operation, req }) => {
        if (operation !== 'update') return data
        if (originalDoc?.role === 'superadmin' && data.role && data.role !== 'superadmin') {
          await assertAnotherSuperadminExists(req, originalDoc.id)
        }
        return data
      },
    ],
    beforeDelete: [
      // Never delete the last superadmin.
      async ({ id, req }) => {
        // Orders are financial records. An account that has bought (or tried to buy) cannot be deleted.
        const orders = await req.payload.count({ collection: 'orders', where: { user: { equals: id } }, overrideAccess: true, req })
        if (orders.totalDocs > 0) throw new APIError(say(req, 'This account has orders and cannot be deleted.', 'Akun ini punya pesanan sehingga tidak bisa dihapus.'), 400, null, true)
        // Cart rows reference the user and cannot be nulled by the database: remove them first.
        await req.payload.delete({ collection: 'cart-items', where: { user: { equals: id } }, overrideAccess: true, req })
        const doc = await req.payload.findByID({
          collection: 'users',
          id,
          depth: 0,
          overrideAccess: true,
          req,
        })
        if (doc.role === 'superadmin') await assertAnotherSuperadminExists(req, doc.id)
      },
    ],
  },
  fields: [
    // Email and password are added by Payload's auth.
    {
      name: 'name', label: both('Name', 'Nama'),
      type: 'text',
      required: true,
      maxLength: 120,
    },
    {
      name: 'role', label: both('Role', 'Peran'),
      type: 'select',
      required: true,
      defaultValue: 'buyer',
      options: ROLES.map((role) => ({ label: { superadmin: both('Administrator', 'Administrator'), owner: both('Store owner', 'Pemilik toko'), buyer: both('Customer', 'Pelanggan') }[role], value: role })),
      index: true,
      access: {
        // Only a superadmin can assign roles. Everyone else gets "buyer" on creation.
        create: isSuperadminField,
        update: isSuperadminField,
      },
      validate: validateRole,
    },
    timestampField('createdAt', both('Joined', 'Bergabung')),
  ],
}

async function assertAnotherSuperadminExists(req: PayloadRequest, excludeId: number | string) {
  const { totalDocs } = await req.payload.count({
    collection: 'users',
    where: { and: [{ role: { equals: 'superadmin' } }, { id: { not_equals: excludeId } }] },
    overrideAccess: true,
    req,
  })
  if (totalDocs === 0) {
    throw new APIError('At least one superadmin must remain.', 400, null, true)
  }
}
