import { ownerRoute, json, readJson, AppError } from '../../server/lib/http.js'
import { addCost, must, useBudget } from '../../server/lib/db.js'
import { addDetails } from '../../server/lib/normalise.js'
import { highlights, leads } from '../../server/lib/rank.js'
import { findSamePhotos } from '../../server/lib/visual.js'
import { activeProviders } from '../../server/providers/index.js'

const MOST = 8

/**
 * POST /api/suppliers/details { search_id, keys: [...] }: opens up to 8 listings of one search and adds what the
 * search results leave out (MOQ, price tiers, more photos, dropshipping support, stock). Each listing is opened once.
 * For a product from a shop page it also checks whether the listing has the very same photographs as the shop.
 * Returns the changed suppliers, the new lowest price and the factory leads.
 */
export const POST = ownerRoute(async (request, { db }) => {
  const input = await readJson(request)
  const keys = (Array.isArray(input.keys) ? input.keys : []).filter((k) => typeof k === 'string').slice(0, MOST)
  if (!/^[0-9a-f-]{36}$/i.test(input.search_id || '') || !keys.length) throw new AppError(400, 'bad_request', 'The listings to open are missing.')
  const rows = must(await db.from('sourcelens_results').select('id, supplier').eq('search_id', input.search_id).order('position'))
  const provider = activeProviders().find((p) => p.details)
  const open = rows.filter((r) => keys.includes(r.supplier.key) && r.supplier.marketplace === provider?.marketplace && !r.supplier.detailed)

  const search = must(await db.from('sourcelens_searches').select('attributes, status').eq('id', input.search_id).maybeSingle())
  let changed = [], found = []
  if (open.length) {
    try {
      await useBudget(db, 'provider_calls')
      found = await provider.details(open.map((r) => r.supplier.listing_url))
    } catch (err) {
      throw new AppError(502, err.code || 'details_failed', `${provider.marketplace} ${err.message}.`)
    }
    await addCost(db, { data: provider.cost.details(found.length) })
    changed = open.flatMap((r) => {
      const raw = found.find((f) => r.supplier.key.endsWith(`:${f.id}`))
      if (!raw) return []
      r.supplier = addDetails(r.supplier, raw)
      return [r]
    })
    const { images = [], image } = search?.attributes?.source || {}
    const shop = [...new Set([image, ...images])].filter(Boolean)
    if (shop.length) await findSamePhotos(shop, changed.map((r) => ({ supplier: r.supplier, links: found.find((f) => r.supplier.key.endsWith(`:${f.id}`)).gallery })))
    await Promise.all(changed.map(async ({ id, supplier }) => must(await db.from('sourcelens_results')
      .update({ supplier, price_min: supplier.price_usd_min, price_max: supplier.price_usd_max, moq: supplier.moq }).eq('id', id))))
  }
  const marks = highlights(rows.map((r) => r.supplier))
  const status = search?.status || {}
  // Searches from before the factory leads keep their results as they are.
  if (changed.length && status.leads) status.leads = leads(rows.map((r) => r.supplier), search.attributes, new Map(Object.entries(status.earlier_matches || {})))
  if (changed.length) must(await db.from('sourcelens_searches').update({ lowest_price: marks.lowest_price, status }).eq('id', input.search_id))
  return json({ suppliers: changed.map((r) => r.supplier), ...marks, leads: status.leads || [] })
})
