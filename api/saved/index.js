import { ownerRoute, json, readJson, str, AppError } from '../../server/lib/http.js'
import { must } from '../../server/lib/db.js'
import { checkSupplier } from '../../server/lib/suppliers.js'

/** GET /api/saved: every saved supplier, newest first. */
export const GET = ownerRoute(async (_request, { db }) =>
  json({ saved: must(await db.from('sourcelens_saved').select('id, supplier_key, supplier, note, created_at').order('created_at', { ascending: false }).limit(500)) }))

/** POST /api/saved { supplier, note? }: saving the same supplier twice keeps one row. */
export const POST = ownerRoute(async (request, { db, user }) => {
  const body = await readJson(request)
  const supplier = checkSupplier(body.supplier)
  const row = { user_id: user.id, supplier_key: supplier.key, supplier }
  if (typeof body.note === 'string') row.note = str(body.note, 1000) || null
  return json({ saved: must(await db.from('sourcelens_saved').upsert(row, { onConflict: 'user_id,supplier_key' }).select('id, supplier_key, supplier, note, created_at').single()) }, 201)
})

/** DELETE /api/saved?key=<supplier_key> */
export const DELETE = ownerRoute(async (request, { db }) => {
  const key = new URL(request.url, 'http://localhost').searchParams.get('key')
  if (!key) throw new AppError(400, 'bad_request', 'The supplier key is missing.')
  must(await db.from('sourcelens_saved').delete().eq('supplier_key', key))
  return json({ ok: true })
})
