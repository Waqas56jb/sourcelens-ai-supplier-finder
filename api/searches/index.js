import { ownerRoute, json } from '../../server/lib/http.js'
import { must, withPhotoLinks } from '../../server/lib/db.js'

/** GET /api/searches: the latest 60 searches, each with its three cheapest matches (token prices left out). */
export const GET = ownerRoute(async (_request, { db }) => {
  const rows = must(await db.from('sourcelens_searches')
    .select('id, image_url, product_name, category, confidence, result_count, lowest_price, created_at, sourcelens_results(supplier, position)')
    .order('created_at', { ascending: false }).limit(60)
    .order('position', { referencedTable: 'sourcelens_results' }).limit(8, { referencedTable: 'sourcelens_results' }))
  const searches = rows.map(({ sourcelens_results: top, ...row }) => ({ ...row, top: top.map((r) => r.supplier).filter((s) => !s.price_check && s.match !== 'different').slice(0, 3) }))
  return json({ searches: await withPhotoLinks(db, searches) })
})
