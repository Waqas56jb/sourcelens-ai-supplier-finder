/** Relevance, duplicate removal, match score and default order. */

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

/** Is this listing the product itself, not an accessory or an unrelated look-alike? */
export function isRelevant(supplier, search) {
  const a = search.attributes
  const title = tidy(supplier.product_title)
  const nouns = [...(a.nouns_en || []), ...(a.nouns_zh || [])]
  if (nouns.length && !any(title, nouns)) return false
  // An accessory word that is also part of a product word ("phone case") is not an accessory here.
  const accessories = [...AROUND, ...(a.accessory_en || []), ...(a.accessory_zh || [])].filter((w) => !nouns.some((n) => n.toLowerCase().includes(w.toLowerCase())))
  if (any(title, accessories)) return false
  if (!['Fashion', 'Shoes'].includes(search.category)) return true
  const described = [search.product_name, search.keywords_en, search.keywords_zh, ...nouns, ...(a.features || []), ...(a.terms_zh || [])].join(' ').toLowerCase()
  return any(described, CHILD) || !any(title, CHILD)
}

/** Share of the product's described features that the title mentions, 0 to 1. */
function textOverlap(supplier, search) {
  const a = search.attributes, title = tidy(supplier.product_title)
  const chinese = /[\u4e00-\u9fff]/.test(title)
  const terms = chinese ? a.terms_zh || [] : [a.material, a.colour, ...(a.features || [])].filter(Boolean).flatMap((t) => t.split(/[\s,/-]+/)).filter((w) => w.length > 2)
  const unique = [...new Set(terms.map((t) => t.toLowerCase()))]
  if (!unique.length) return 0.5
  return Math.min(1, unique.filter((t) => has(title, t)).length / Math.min(4, unique.length))
}

export function rank(list, search) {
  // Photo matches come first, so a listing found both ways keeps its similarity.
  const seen = new Set(), merged = []
  for (const s of [...list].sort((a, b) => (b._via === 'image') - (a._via === 'image'))) {
    const same = squash(`${s.marketplace} ${s.supplier_name || ''} ${s.product_title}`)
    if (seen.has(s.key) || seen.has(same)) continue
    seen.add(s.key).add(same)
    merged.push(s)
  }
  const relevant = merged.filter((s) => isRelevant(s, search))

  // Similarity values are only comparable inside one photo search, so they are scaled to its best hit.
  const top = Math.max(0, ...relevant.map((s) => s._similarity || 0))
  // A listing that looks like the photo always scores above one that only shares words with it.
  for (const s of relevant) {
    const text = textOverlap(s, search)
    const score = s._similarity !== null && top > 0 ? 50 + 25 * (s._similarity / top) + 20 * text
      : s._via === 'image' ? 66 + 20 * text
        : 40 + 25 * text
    s.match_score = Math.round(Math.min(95, score))
  }

  const price = (s) => s.price_usd_min ?? Infinity
  relevant.sort((a, b) => (price(a) === price(b) ? b.match_score - a.match_score : price(a) - price(b)))
  // Some sellers list a token price such as ¥0.10 and quote the real one in chat. Those stay in the
  // list but are marked, and never count as the lowest price.
  const prices = relevant.map((s) => s.price_usd_min).filter((p) => p !== null)
  const median = prices[Math.floor(prices.length / 2)]
  for (const s of relevant) s.price_check = prices.length >= 8 && s.price_usd_min !== null && s.price_usd_min < median * 0.05
  const suppliers = relevant.map(({ _similarity, _via, ...s }) => s)
  return { suppliers, duplicates: list.length - merged.length, unrelated: merged.length - relevant.length }
}

/** Keys of the cheapest and the closest result. */
export function highlights(suppliers) {
  const priced = suppliers.filter((s) => s.price_usd_min !== null && !s.price_check)
  const cheapest = priced.reduce((m, s) => (!m || s.price_usd_min < m.price_usd_min ? s : m), null)
  const best = suppliers.reduce((m, s) => (!m || s.match_score > m.match_score ? s : m), null)
  return { cheapest_key: cheapest?.key || null, best_key: best?.key || null, lowest_price: cheapest?.price_usd_min ?? null }
}
