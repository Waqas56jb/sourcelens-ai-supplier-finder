import { ownerRoute, json, readJson, str, idFromPath, AppError } from '../../server/lib/http.js'
import { must } from '../../server/lib/db.js'

/** PATCH /api/saved/:id { note }: an empty note removes it. */
export const PATCH = ownerRoute(async (request, { db }) => {
  const id = idFromPath(request), { note } = await readJson(request)
  const row = must(await db.from('sourcelens_saved').update({ note: str(note, 1000) || null }).eq('id', id).select('id, supplier_key, supplier, note, created_at').maybeSingle())
  if (!row) throw new AppError(404, 'not_found', 'That supplier is no longer saved.')
  return json({ saved: row })
})

/** DELETE /api/saved/:id */
export const DELETE = ownerRoute(async (request, { db }) => {
  must(await db.from('sourcelens_saved').delete().eq('id', idFromPath(request)))
  return json({ ok: true })
})
