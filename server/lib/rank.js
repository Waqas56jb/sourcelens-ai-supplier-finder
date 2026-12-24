import { byOrder } from '../../src/shared/order.js'
import { isMaker, roleOf } from '../../src/shared/role.js'
import { BULKY } from '../../src/shared/landed.js'

/** Accessory filter, duplicate removal, groups, default order and factory leads. */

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

/** Is this label part of the listing title? */
const usesLabel = (supplier, label) => Boolean(label) && squash(label).length > 2 && squash(supplier.product_title).includes(squash(label))

/**
 * Can this listing be the product at all? Titles only rule things out here: accessories, children's
 * versions and, for keyword hits, other kinds of product. What is the same item is decided by the photo.
 */
export function isCandidate(supplier, search) {
  const a = search.attributes
  const title = tidy(supplier.product_title)
  const nouns = [...(a.nouns_en || []), ...(a.nouns_zh || [])]
  // A search for the label on the product also finds sellers who only have the word somewhere else.
  if (supplier._via === 'label') return usesLabel(supplier, a.brand)
  const byWords = supplier._via !== 'image'
  if (byWords && nouns.length && !any(title, nouns)) return false
  // An accessory word that is also part of a product word ("phone case") is not an accessory here. A photo of a car,
  // a sofa or a machine brings back mostly its parts, so for those the AI's accessory words also apply to photo hits.
  const accessories = [...AROUND, ...(byWords || BULKY.has(search.category) ? [...(a.accessory_en || []), ...(a.accessory_zh || [])] : [])].filter((w) => !nouns.some((n) => n.toLowerCase().includes(w.toLowerCase())))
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

// Things that sit on, in or next to large goods and come back from their photo search: cushions and rugs around a sofa, mats in a car.
const PROPS = ['throw pillow', 'pillow', 'pillowcase', 'pillow cover', 'cushion cover', 'slipcover', 'sofa cover', 'sofa pad', 'seat cover', 'protector', 'floor mat', 'car mat',
  'blanket', 'rug', 'carpet', 'lamp', 'curtain',
  '抱枕', '靠垫', '靠枕', '枕套', '沙发垫', '沙发套', '沙发巾', '座套', '脚垫', '地毯', '毯', '地垫', '灯', '窗帘']

/**
 * For furniture, vehicles and machines the less similar listings are only worth showing when they are the same kind
 * of product: the title names it and is not about something placed on it. Listings the photo check found to be the same
 * or very similar always stay, whatever their title says.
 */
const sameKind = (supplier, search) => {
  if (!BULKY.has(search?.category) || ['same', 'similar'].includes(supplier.match)) return true
  const title = tidy(supplier.product_title || ''), nouns = [...(search.attributes?.nouns_en || []), ...(search.attributes?.nouns_zh || [])]
  return (!nouns.length || any(title, nouns)) && !any(title, PROPS.filter((w) => !nouns.some((n) => n.toLowerCase().includes(w))))
}

/** Final list: same product first, then very similar, then the rest; MOQ 1 first inside each group (see order.js). */
export function arrange(list, search = null) {
  // A keyword hit has to pass the visual check. Photo hits, listings with the product's label and same-type hits for
  // large goods (see searchMarketplaces) that fail it are kept, but shown as less similar.
  const suppliers = list.filter((s) => (['image', 'label', 'type'].includes(s._via) || s.match === 'same' || s.match === 'similar') && sameKind(s, search))
    .map(({ _via, ...s }) => s)
  // Some sellers list a token price such as ¥0.10 and quote the real one in chat. Those stay in the
  // list but are marked, and never count as the lowest price.
  const prices = suppliers.map((s) => s.price_usd_min).filter((p) => p !== null).sort((a, b) => a - b)
  const median = prices[Math.floor(prices.length / 2)]
  for (const s of suppliers) s.price_check = prices.length >= 8 && s.price_usd_min !== null && s.price_usd_min < median * 0.05
  return markPrices(suppliers).sort(byOrder)
}

const real = (s) => s.price_usd_min !== null && !s.price_check
const middle = (sorted, at) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * at))]

/**
 * What sellers of the same product usually ask, per marketplace: 1688 sells inside China and is cheaper than Alibaba,
 * so each is measured against itself. A listing far below its own group (under 40% of the middle price of at least
 * four sellers of the same product, or of the very similar ones, on that marketplace) is marked price_low: such a
 * price is often a starting price for the cheapest option or a huge quantity, and the quote comes out much higher.
 * It stays in the list but never counts as the lowest price. Runs again when an older search is opened.
 */
export function markPrices(suppliers) {
  const bands = new Map()
  for (const match of ['same', 'similar']) for (const b of bandsOf(suppliers, match)) bands.set(`${b.marketplace} ${match}`, b)
  for (const s of suppliers) {
    const b = bands.get(`${s.marketplace} ${s.match}`)
    s.price_low = Boolean(b && b.sellers >= 4 && real(s) && s.price_usd_min < b.median * 0.4)
  }
  return suppliers
}

/** One band per marketplace with at least three sellers of this match group: the middle half of their lowest listed prices. */
function bandsOf(suppliers, match) {
  const by = new Map()
  for (const s of suppliers) {
    if (s.match !== match || !real(s)) continue
    const m = by.get(s.marketplace) || new Map()
    if (!m.has(companyOf(s))) m.set(companyOf(s), s.price_usd_min)
    by.set(s.marketplace, m)
  }
  return [...by].map(([marketplace, m]) => {
    const p = [...m.values()].sort((a, b) => a - b)
    return { marketplace, low: middle(p, 0.25), median: middle(p, 0.5), high: middle(p, 0.75), sellers: p.length }
  }).filter((b) => b.sellers >= 3).sort((a, b) => b.sellers - a.sellers)
}

/** The usual listed prices for the results page: of the same product when three sellers on one marketplace list it, else of the very similar ones. */
export function priceBand(suppliers) {
  const same = bandsOf(suppliers, 'same'), list = same.length ? same : bandsOf(suppliers, 'similar')
  return list.length ? { of: same.length ? 'same' : 'similar', markets: list } : null
}

/** The same company on the same marketplace. A listing without a company name stands for itself. */
export const companyOf = (s) => (s.supplier_name ? squash(`${s.marketplace} ${s.supplier_name}`) : s.key)
const companies = (list) => new Set(list.map(companyOf)).size

/** Numbers for the page: how many of each kind, and the cheapest and closest listing of the best group there is. */
export function highlights(suppliers) {
  const of = (match) => suppliers.filter((s) => s.match === match)
  const same = of('same'), similar = of('similar')
  const pool = same.length ? same : similar.length ? similar : suppliers
  const priced = pool.filter((s) => real(s) && !s.price_low)
  const cheapest = priced.reduce((m, s) => (!m || s.price_usd_min < m.price_usd_min ? s : m), null)
  const best = pool.reduce((m, s) => (!m || (s.match_score ?? 0) > (m.match_score ?? 0) ? s : m), null)
  return {
    price_band: priceBand(suppliers), cheapest_key: cheapest?.key || null, best_key: best?.match_score != null ? best.key : null, lowest_price: cheapest?.price_usd_min ?? null,
    counts: { same: same.length, similar: similar.length, different: of('different').length, same_suppliers: companies(same), shown_suppliers: companies([...same, ...similar]) },
  }
}

/**
 * The companies that are most likely to make the product, with the reasons, at most three. A lead needs evidence:
 * its listing has the very same photographs as the shop, it uses the product's own label in its listings, or it
 * sells the same product and is either a factory account or already had the same match for other products of this
 * owner. Resellers only count with the shop's photographs. It is never proof.
 * For a famous brand there are no leads: whoever offers its design on these marketplaces is not its factory.
 * earlier: company -> number of other products. Returns [{ key, photo, label, same, maker, checked, design, earlier }].
 */
export function leads(suppliers, { brand, brand_known }, earlier = new Map()) {
  if (brand && brand_known !== false) return []
  const groups = new Map()
  for (const s of suppliers) if (s.supplier_name) groups.set(companyOf(s), [...(groups.get(companyOf(s)) || []), s])
  return [...groups].map(([company, list]) => {
    const has = (test) => list.some(test)
    const label = list.find((s) => usesLabel(s, brand)), same = list.find((s) => s.match === 'same')
    const photo = list.find((s) => s.same_photo === true)
    const lead = { key: (photo || same || label || list[0]).key, photo: Boolean(photo), label: Boolean(label), same: Boolean(same), maker: has(isMaker), checked: has((s) => s.factory_checked === true), design: has((s) => s.own_design === true), earlier: earlier.get(company) || 0 }
    return { lead, score: (lead.photo ? 8 : 0) + (lead.same ? 4 : 0) + (lead.label ? 5 : 0) + Math.min(lead.earlier, 3) + (lead.maker ? 2 : 0) + (lead.checked ? 2 : 0) + (lead.design ? 2 : 0), reseller: !lead.maker && has((s) => roleOf(s) === 'reseller'), best: same?.match_score ?? 0 }
  }).filter(({ lead, reseller }) => lead.photo || (!reseller && (lead.label || (lead.same && (lead.maker || lead.earlier)))))
    .sort((a, b) => b.score - a.score || b.best - a.best).slice(0, 3).map((x) => x.lead)
}
