/**
 * Black-box test for users, roles and access control (PR2).
 *
 * It talks to a running server over REST and needs an EMPTY users table,
 * because it tests the "first account becomes superadmin" bootstrap.
 * Never run it against real data. Use a throwaway database:
 *
 *   docker exec ebookstore-postgres psql -U ebookstore -d postgres -c "DROP DATABASE IF EXISTS ebookstore_test"
 *   docker exec ebookstore-postgres psql -U ebookstore -d postgres -c "CREATE DATABASE ebookstore_test"
 *   DATABASE_URL=postgresql://ebookstore:ebookstore_dev_password@localhost:5432/ebookstore_test \
 *     NEXT_PUBLIC_SERVER_URL=http://localhost:3100 npx next dev -p 3100
 *   node scripts/test-access.mjs http://localhost:3100
 */
const BASE = process.argv[2] || 'http://localhost:3100'
const PASSWORD = 'Test-password-123!'
const run = Date.now()

let failed = 0
let passed = 0
const check = (name, condition, detail = '') => {
  if (condition) {
    passed++
    console.log(`  ok   ${name}`)
  } else {
    failed++
    console.log(`  FAIL ${name} ${detail}`)
  }
}

async function api(path, { method = 'GET', body, token, cookie, origin } = {}) {
  const headers = { 'Content-Type': 'application/json' }
  if (token) headers.Authorization = `JWT ${token}`
  if (cookie) headers.Cookie = cookie
  if (origin) headers.Origin = origin
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  })
  let json = null
  try {
    json = await res.json()
  } catch {}
  return { status: res.status, ok: res.ok, json, res }
}

const email = (label) => `${label}-${run}@example.test`
const newUser = (label, extra = {}) => ({
  email: email(label),
  password: PASSWORD,
  name: `Test ${label}`,
  ...extra,
})
const login = async (label) => {
  const r = await api('/api/users/login', {
    method: 'POST',
    body: { email: email(label), password: PASSWORD },
  })
  return { token: r.json?.token, id: r.json?.user?.id, status: r.status, res: r.res }
}

console.log(`Testing ${BASE}\n`)

// --- bootstrap ---------------------------------------------------------
console.log('Bootstrap')
const anon = await api('/api/users/me')
check('anonymous /me returns no user', anon.json?.user === null)

const first = await api('/api/users/first-register', {
  method: 'POST',
  body: newUser('superadmin', { role: 'buyer' }), // role in the payload must be ignored
})
check('first-register succeeds on empty DB', first.ok, JSON.stringify(first.json))
check('first account is superadmin', first.json?.user?.role === 'superadmin', first.json?.user?.role)
const sa = { token: first.json?.token, id: first.json?.user?.id }

const second = await api('/api/users/first-register', { method: 'POST', body: newUser('late') })
check('first-register is closed once a user exists', second.status === 403, String(second.status))

// --- public registration ----------------------------------------------
console.log('\nPublic registration')
const asOwner = await api('/api/users', { method: 'POST', body: newUser('evil-owner', { role: 'owner' }) })
check('anonymous sign-up with role=owner becomes buyer', asOwner.json?.doc?.role === 'buyer', JSON.stringify(asOwner.json))
const asSuper = await api('/api/users', { method: 'POST', body: newUser('evil-super', { role: 'superadmin' }) })
check('anonymous sign-up with role=superadmin becomes buyer', asSuper.json?.doc?.role === 'buyer', JSON.stringify(asSuper.json))
const plain = await api('/api/users', { method: 'POST', body: newUser('buyer1') })
check('plain sign-up becomes buyer', plain.json?.doc?.role === 'buyer')
const noName = await api('/api/users', { method: 'POST', body: { email: email('noname'), password: PASSWORD } })
check('sign-up without name is rejected', noName.status === 400, String(noName.status))
const list = await api('/api/users')
check('anonymous cannot list users', list.status === 403 || (list.json?.docs?.length ?? 0) === 0, String(list.status))

// --- owner management --------------------------------------------------
console.log('\nOwner (single seller)')
const mkOwner = await api('/api/users', { method: 'POST', token: sa.token, body: newUser('owner', { role: 'owner' }) })
check('superadmin can create the owner', mkOwner.json?.doc?.role === 'owner', JSON.stringify(mkOwner.json))
const mkOwner2 = await api('/api/users', { method: 'POST', token: sa.token, body: newUser('owner2', { role: 'owner' }) })
check('a second owner is rejected', mkOwner2.status === 400, String(mkOwner2.status))

// --- owner permissions -------------------------------------------------
const ow = await login('owner')
const ownerList = await api('/api/users?limit=100', { token: ow.token })
const roles = (ownerList.json?.docs ?? []).map((u) => u.role)
check('owner can list users', ownerList.ok)
check('owner never sees superadmin accounts', ownerList.ok && !roles.includes('superadmin'), roles.join(','))
const ownerEditsSuper = await api(`/api/users/${sa.id}`, { method: 'PATCH', token: ow.token, body: { name: 'hacked' } })
check('owner cannot edit superadmin', [403, 404].includes(ownerEditsSuper.status), String(ownerEditsSuper.status))
const ownerDelSuper = await api(`/api/users/${sa.id}`, { method: 'DELETE', token: ow.token })
check('owner cannot delete superadmin', [403, 404].includes(ownerDelSuper.status), String(ownerDelSuper.status))
const ownerMakesBuyer = await api('/api/users', { method: 'POST', token: ow.token, body: newUser('byowner', { role: 'owner' }) })
check('owner-created user cannot be given a role (stays buyer)', ownerMakesBuyer.json?.doc?.role === 'buyer', JSON.stringify(ownerMakesBuyer.json))
const target = plain.json?.doc?.id
const ownerPromote = await api(`/api/users/${target}`, { method: 'PATCH', token: ow.token, body: { role: 'owner' } })
const afterPromote = await api(`/api/users/${target}`, { token: ow.token })
check('owner cannot change roles', afterPromote.json?.role === 'buyer', `${ownerPromote.status} ${afterPromote.json?.role}`)
const accessOwner = await api('/api/access', { token: ow.token })
check('owner can access admin panel', accessOwner.json?.canAccessAdmin === true, JSON.stringify(accessOwner.json?.canAccessAdmin))
const ownerDelBuyer = await api(`/api/users/${ownerMakesBuyer.json?.doc?.id}`, { method: 'DELETE', token: ow.token })
check('owner can delete a buyer', ownerDelBuyer.ok, String(ownerDelBuyer.status))

// --- buyer permissions -------------------------------------------------
console.log('\nBuyer')
const by = await login('buyer1')
const buyerList = await api('/api/users?limit=100', { token: by.token })
check('buyer only sees their own account', buyerList.ok && buyerList.json.docs.length === 1 && buyerList.json.docs[0].id === by.id, JSON.stringify(buyerList.json?.docs?.map((d) => d.id)))
const buyerReadsOther = await api(`/api/users/${sa.id}`, { token: by.token })
check('buyer cannot read another user', [403, 404].includes(buyerReadsOther.status), String(buyerReadsOther.status))
const buyerEditsOther = await api(`/api/users/${sa.id}`, { method: 'PATCH', token: by.token, body: { name: 'x' } })
check('buyer cannot edit another user', [403, 404].includes(buyerEditsOther.status), String(buyerEditsOther.status))
await api(`/api/users/${by.id}`, { method: 'PATCH', token: by.token, body: { role: 'superadmin', name: 'Renamed' } })
const meAfter = await api('/api/users/me', { token: by.token })
check('buyer cannot escalate own role', meAfter.json?.user?.role === 'buyer', meAfter.json?.user?.role)
check('buyer can edit own profile', meAfter.json?.user?.name === 'Renamed')
await api(`/api/users/${by.id}`, { method: 'PATCH', token: by.token, body: { lockUntil: '2999-01-01T00:00:00.000Z', loginAttempts: 99, _verified: true } })
const stillLogin = await login('buyer1')
check('buyer cannot set auth internals (lockUntil, loginAttempts)', stillLogin.status === 200, String(stillLogin.status))
const buyerDelSelf = await api(`/api/users/${by.id}`, { method: 'DELETE', token: by.token })
check('buyer cannot delete accounts via API', buyerDelSelf.status === 403, String(buyerDelSelf.status))
const accessBuyer = await api('/api/access', { token: by.token })
check('buyer cannot access admin panel', accessBuyer.json?.canAccessAdmin !== true, JSON.stringify(accessBuyer.json?.canAccessAdmin))
const leakKeys = ['hash', 'salt', 'resetPasswordToken', 'loginAttempts', 'lockUntil']
check('API responses never expose password hash or auth internals', leakKeys.every((k) => !(k in (meAfter.json?.user ?? {}))), Object.keys(meAfter.json?.user ?? {}).join(','))

// --- superadmin safety -------------------------------------------------
console.log('\nSuperadmin safety')
const delLast = await api(`/api/users/${sa.id}`, { method: 'DELETE', token: sa.token })
check('last superadmin cannot be deleted', delLast.status === 400, `${delLast.status} ${JSON.stringify(delLast.json?.errors?.[0]?.message)}`)
const demoteLast = await api(`/api/users/${sa.id}`, { method: 'PATCH', token: sa.token, body: { role: 'buyer' } })
check('last superadmin cannot be demoted', demoteLast.status === 400, String(demoteLast.status))
const meSa = await api('/api/users/me', { token: sa.token })
check('superadmin still intact', meSa.json?.user?.role === 'superadmin')

// --- brute force + csrf ------------------------------------------------
console.log('\nAuth hardening')
for (let i = 0; i < 5; i++) {
  await api('/api/users/login', { method: 'POST', body: { email: email('buyer1'), password: 'wrong-password' } })
}
const locked = await api('/api/users/login', { method: 'POST', body: { email: email('buyer1'), password: PASSWORD } })
check('account locks after 5 failed logins', locked.status === 401, String(locked.status))

const ow2 = await login('owner')
const cookie = (ow2.res.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0]).join('; ')
const sameOrigin = await api('/api/users/me', { cookie, origin: BASE })
check('cookie session works from our own origin', sameOrigin.json?.user?.role === 'owner', JSON.stringify(sameOrigin.json))
const evil = await api('/api/users/me', { cookie, origin: 'http://evil.example' })
check('cookie session is rejected from a foreign origin (CSRF)', evil.json?.user === null, JSON.stringify(evil.json))

console.log(`\n${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
