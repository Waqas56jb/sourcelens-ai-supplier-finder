import { must } from './db.js'

const DAYS = 7

/**
 * Looks for earlier searches with the same photo in the last 7 days.
 * full: a search with real marketplace results, returned as it is.
 * product: the product description of any earlier search, so the photo is not sent to the AI twice.
 */
export async function findEarlier(db, hash) {
  const since = new Date(Date.now() - DAYS * 864e5).toISOString()
  const rows = must(await db.from('sourcelens_searches').select('*').eq('image_hash', hash).gte('created_at', since).order('created_at', { ascending: false }).limit(10))
  const full = rows.find((r) => r.status?.source === 'live' && r.result_count > 0) || null
  const known = rows.find((r) => r.product_name && r.attributes?.nouns_en)
  const product = known && {
    product_name: known.product_name, category: known.category, confidence: known.confidence,
    keywords_en: known.keywords_en, keywords_zh: known.keywords_zh, attributes: known.attributes,
  }
  return { full, product: product || null }
}
