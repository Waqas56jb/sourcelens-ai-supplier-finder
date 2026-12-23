import { runActor } from './apify.js'
import { settings } from '../lib/env.js'

/**
 * Reads one SHEIN product from its public listing, for links pasted into the app. It never signs in, and when SHEIN
 * asks for a human check the source stops instead of answering it. https://apify.com/topapi/shein-product-scraper
 */
const ACTOR = 'topapi/shein-product-scraper'
const SHOPS = ['us', 'de', 'es', 'nl', 'ca', 'au']
export const COST = 0.0026 // USD for one product read in four shops

/** The product number in a SHEIN link, or null for any other link. */
export function sheinProduct(address) {
  let url
  try { url = new URL(address) } catch { return null }
  if (!/(^|\.)shein\.[a-z.]{2,6}$/i.test(url.hostname)) return null
  let full = url.href
  try { full = decodeURIComponent(full) } catch { /* a link with a broken escape is read as it is */ }
  const id = full.match(/-p-(\d{4,12})(?:\D|$)/)?.[1] || full.match(/[?&]goods_id=(\d{4,12})(?:\D|$)/i)?.[1]
  return id ? { id, shop: url.hostname.split('.')[0].toLowerCase() } : null
}

/** Without the size suffix the picture server returns the full photo. */
const full = (link) => String(link).replace(/_thumbnail_\d+x\d*(?=\.\w+$)/, '')

/** SHEIN titles start with the label in capitals, such as "STYNVO Men's hoodie". Its own name is not a label. */
const labelOf = (title) => { const word = String(title || '').match(/^([A-Z][A-Z0-9&'-]{2,})\s/)?.[1]; return word && word !== 'SHEIN' ? word : null }

/** Returns { image, title, price, currency, brand, url }, or null when SHEIN did not show this product. */
export async function readShein({ id, shop }) {
  if (!settings().apifyToken) return null
  // SHEIN shows a product in one country and not, this time, in another, so four shops are asked at once and the
  // first answer counts. In testing that read links that a single shop missed, and answered in about 30 seconds.
  const shops = [...new Set([SHOPS.includes(shop) ? shop : 'us', 'us', 'de', 'es', 'nl'])].slice(0, 4)
  const read = async (country) => {
    const rows = await runActor(ACTOR, { searchTerms: [id], country, widerSearch: false, maxResults: 5 }, { timeout: 120 })
    const row = rows.find((r) => String(r.goodsId) === id)
    if (!row?.image) throw new Error('not found')
    return {
      image: full(row.image), images: (Array.isArray(row.images) ? row.images : []).map(full).slice(0, 6), title: row.title || null, url: row.url || null,
      price: row.price > 0 ? row.price : null, currency: row.price > 0 ? row.currency || null : null, brand: labelOf(row.title),
    }
  }
  try { return await Promise.any(shops.map(read)) } catch { return null }
}
