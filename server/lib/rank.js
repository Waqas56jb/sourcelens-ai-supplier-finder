/** Accessory filter, duplicate removal, groups and default order. */

// "包邮" (free postage) and "包装" (packaging) contain 包 (bag) but say nothing about the product.
const tidy = (s) => s.toLowerCase().replace(/包邮|包装|包运费/g, ' ')
const squash = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** Chinese words match anywhere; English words match whole words, singular or plural. */
const has = (title, word) => /[\u4e00-\u9fff]/.test(word)
  ? title.includes(word.toLowerCase())
  : new RegExp(`(^|[^a-z])${escapeRe(word.toLowerCase()).replace(/s$/, 's?')}(s|es)?([^a-z]|$)`).test(title)
const any = (title, list) => list.some((w) => has(title, w))

// Goods that are sold around almost any product. The AI's own accessory words add to these.
const AROUND = ['防尘罩', '收纳袋', '收纳盒', '收纳架', '展示柜', '展示架', '展柜', '陈列架', '货架', '模具', '贴纸', '海报',
  'dust cover', 'storage bag', 'storage box', 'display stand', 'display rack', 'display cabinet', 'mold', 'mould', 'sticker', 'poster']

// Children's clothes look like adult ones in a photo search, so they only count when the photo shows them.
const CHILD = ['女童', '男童', '童装', '儿童', '婴儿', '宝宝', 'kid', 'child', 'children', 'baby', 'toddler']

/**
 * Can this listing be the product at all? Titles only rule things out here: accessories, children's
 * versions and, for keyword hits, other kinds of product. What is the same item is decided by the photo.
 */
export function isCandidate(supplier, search) {
  const a = search.attributes
  const title = tidy(supplier.product_title)
  const nouns = [...(a.nouns_en || []), ...(a.nouns_zh || [])]
  const byWords = supplier._via !== 'image'
  if (byWords && nouns.length && !any(title, nouns)) return false
  // An accessory word that is also part of a product word ("phone case") is not an accessory here.
  const accessories = [...AROUND, ...(byWords ? [...(a.accessory_en || []), ...(a.accessory_zh || [])] : [])].filter((w) => !nouns.some((n) => n.toLowerCase().includes(w.toLowerCase())))
  if (any(title, accessories)) return false
  if (!['Fashion', 'Shoes'].includes(search.category)) return true
  const described = [search.product_name, search.keywords_en, search.keywords_zh, ...nouns, ...(a.features || []), ...(a.terms_zh || [])].join(' ').toLowerCase()
  return any(described, CHILD) || !any(title, CHILD)
}

/**
 * Removes double listings and everything that cannot be the product. The marketplaces take turns, each in its own
 * order, so the visual check starts with the likeliest ones and no marketplace is left out of it.
 */
export function candidates(list, search) {
  const place = new Map(), seen = new Set(), merged = []
  const ordered = list.map((s) => { const k = `${s._via} ${s.marketplace}`, i = place.get(k) || 0; place.set(k, i + 1); return { s, i } })
    .sort((a, b) => a.i - b.i || (b.s._via === 'image') - (a.s._via === 'image')).map((x) => x.s)
  for (const s of ordered) {
    const same = squash(`${s.marketplace} ${s.supplier_name || ''} ${s.product_title} ${s.price_min}`)
    if (seen.has(s.key) || seen.has(same)) continue
    seen.add(s.key).add(same)
    merged.push(s)
  }
  const kept = merged.filter((s) => isCandidate(s, search))
  return { kept, unrelated: merged.length - kept.length }
}

const GROUP = { same: 0, similar: 1, different: 2 }
const price = (s) => s.price_usd_min ?? Infinity

/** Final list: same product first, then very similar, then the rest; lowest price first inside each group. */
export function arrange(list) {
  // A keyword hit has to pass the visual check. A photo hit that fails it is kept, but hidden by the app.
  const suppliers = list.filter((s) => s._via === 'image' || s.match === 'same' || s.match === 'similar')
    .map(({ _via, ...s }) => s)
  suppliers.sort((a, b) => (GROUP[a.match] ?? 3) - (GROUP[b.match] ?? 3) || (price(a) === price(b) ? (b.match_score ?? 0) - (a.match_score ?? 0) : price(a) - price(b)))
  // Some sellers list a token price such as ¥0.10 and quote the real one in chat. Those stay in the
  // list but are marked, and never count as the lowest price.
  const prices = suppliers.map((s) => s.price_usd_min).filter((p) => p !== null).sort((a, b) => a - b)
  const median = prices[Math.floor(prices.length / 2)]
  for (const s of suppliers) s.price_check = prices.length >= 8 && s.price_usd_min !== null && s.price_usd_min < median * 0.05
  return suppliers
}

/** The same company on the same marketplace. A listing without a company name stands for itself. */
export const companyOf = (s) => (s.supplier_name ? squash(`${s.marketplace} ${s.supplier_name}`) : s.key)
const companies = (list) => new Set(list.map(companyOf)).size

/** Numbers for the page: how many of each kind, and the cheapest and closest listing of the best group there is. */
export function highlights(suppliers) {
  const of = (match) => suppliers.filter((s) => s.match === match)
  const same = of('same'), similar = of('similar')
  const pool = same.length ? same : similar.length ? similar : suppliers
  const priced = pool.filter((s) => s.price_usd_min !== null && !s.price_check)
  const cheapest = priced.reduce((m, s) => (!m || s.price_usd_min < m.price_usd_min ? s : m), null)
  const best = pool.reduce((m, s) => (!m || (s.match_score ?? 0) > (m.match_score ?? 0) ? s : m), null)
  return {
    cheapest_key: cheapest?.key || null, best_key: best?.match_score != null ? best.key : null, lowest_price: cheapest?.price_usd_min ?? null,
    counts: { same: same.length, similar: similar.length, different: of('different').length, same_suppliers: companies(same), shown_suppliers: companies([...same, ...similar]) },
  }
}
