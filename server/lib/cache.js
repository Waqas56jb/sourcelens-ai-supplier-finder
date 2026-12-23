import { must } from './db.js'
import { activeProviders } from '../providers/index.js'

const DAYS = 7
/** Goes up when searches start to store something older ones do not have. Since 2 the photos are compared, since 3 there are factory leads, since 4 factories in Europe, since 5 suppliers on the web and the shipping weight, since 6 furniture, vehicles and machines as categories and the main product chosen over things placed on it, since 7 branded-stock wholesalers on the Web tab for known brands and a brand the person can type. */
export const VERSION = 7

/** A search that missed one of today's marketplaces, or could not search it, is worth running again. */
const complete = (sources = []) => activeProviders().every((p) => sources.some((x) => x.ok && x.marketplace === p.marketplace))

/**
 * Looks for earlier searches with the same photo in the last 7 days.
 * full: a search with real marketplace results that were compared with the photo, returned as it is.
 * product: the product description of any earlier search, so the photo is not sent to the AI twice.
 */
export async function findEarlier(db, hash, source = null, brand = null) {
  const since = new Date(Date.now() - DAYS * 864e5).toISOString()
  const rows = must(await db.from('sourcelens_searches').select('*').eq('image_hash', hash).gte('created_at', since).order('created_at', { ascending: false }).limit(10))
    // A shop page says which product in the photo is meant, so a photo from one only reuses a search of that page.
    .filter((r) => !source || r.attributes?.source?.title === source.title)
    // A brand the person typed changes what is searched, so only a search with the same typed brand is reused.
    .filter((r) => (r.attributes?.brand_given || '').toLowerCase() === (brand || '').toLowerCase())
  const full = rows.find((r) => r.status?.source === 'live' && r.status.version === VERSION && !r.status.notice && complete(r.status.sources)) || null
  // A product read before version 6 may be a cushion on a sofa, so only newer readings are reused.
  const known = rows.find((r) => r.status?.version >= 6 && r.product_name && r.attributes?.box && 'brand_known' in r.attributes)
  const product = known && {
    product_name: known.product_name, category: known.category, confidence: known.confidence,
    keywords_en: known.keywords_en, keywords_zh: known.keywords_zh, attributes: known.attributes,
  }
  return { full, product: product || null }
}
