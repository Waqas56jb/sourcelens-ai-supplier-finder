import { settings } from './env.js'
import { supplierType, sellingTerms, categoryOf } from './classify.js'

/* Small parsers. Each returns null when the source did not publish a usable value. */
const clean = (v, max = 300) => (typeof v === 'string' || typeof v === 'number' ? String(v).replace(/\s+/g, ' ').trim().slice(0, max) : '') || null
export const amount = (v) => {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? parseFloat(v.replace(/[^\d.]/g, '')) : NaN
  return Number.isFinite(n) && n > 0 ? n : null
}
const whole = (v) => { const n = amount(v); return n === null ? null : Math.max(1, Math.round(n)) }
const round = (n) => (n === null ? null : Math.round(n * 1000) / 1000)

/** Only http(s) links get through; "//host/..." becomes https. */
export function webLink(v) {
  const s = clean(v, 2000)
  if (!s) return null
  try {
    const u = new URL(s.startsWith('//') ? 'https:' + s : s)
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null
    u.protocol = 'https:'
    return u.href
  } catch { return null }
}
const email = (v) => { const s = clean(v, 200); return s && /^[^\s@<>"',;?&]+@[^\s@<>"',;?&]+\.[a-z]{2,}$/i.test(s) ? s : null }
const phone = (v) => { const s = clean(v, 40); return s && /^[+()\d\s./-]{6,}$/.test(s) ? s : null }

/** USD value of a price, or null for a currency without a configured rate. */
const toUsd = (n, currency, s) => (n === null ? null : currency === 'USD' ? n : currency === 'CNY' ? n * s.cnyUsd : null)

/**
 * Turns one raw listing into the supplier shape used everywhere in the app.
 * A provider fills in the raw fields it has; whatever is missing stays null.
 *
 * raw: { marketplace, id, url, title, image, price_min, price_max, currency, price_tiers, moq, moq_unit,
 *        supplier_name, location, years, verified, business_type, tags, lead_time, response_rate,
 *        ships_direct, contact, similarity, via }
 */
export function normalise(raw, { category }) {
  const s = settings()
  const title = clean(raw.title), listing = webLink(raw.url)
  if (!title || !listing) return null

  const currency = clean(raw.currency, 3)?.toUpperCase() || null
  const tiers = (Array.isArray(raw.price_tiers) ? raw.price_tiers : [])
    .map((t) => ({ min_quantity: whole(t.minQuantity), price: amount(t.price) })).filter((t) => t.min_quantity && t.price).slice(0, 6)
  const all = [amount(raw.price_min), amount(raw.price_max), ...tiers.map((t) => t.price)].filter((n) => n !== null)
  const min = all.length ? Math.min(...all) : null, max = all.length ? Math.max(...all) : null
  const usdMin = toUsd(min, currency, s), usdMax = toUsd(max, currency, s)

  const tags = (Array.isArray(raw.tags) ? raw.tags : []).map((t) => clean(t, 60)).filter(Boolean)
  const said = [title, ...tags].join(' ')
  const terms = sellingTerms(said)
  const moq = whole(raw.moq) ?? (tiers.length ? Math.min(...tiers.map((t) => t.min_quantity)) : null)
  const c = raw.contact || {}

  return {
    key: `${raw.marketplace.toLowerCase().replace(/\s+/g, '-')}:${clean(raw.id, 80) || listing}`,
    marketplace: raw.marketplace, listing_url: listing, product_title: title, product_image: webLink(raw.image),
    price_min: min, price_max: max, currency,
    price_usd_min: round(usdMin), price_usd_max: round(usdMax),
    price_eur_min: round(usdMin === null ? null : usdMin * s.usdEur), price_eur_max: round(usdMax === null ? null : usdMax * s.usdEur),
    price_tiers: tiers, moq, moq_unit: clean(raw.moq_unit, 20),
    supplier_name: clean(raw.supplier_name, 160), location: clean(raw.location, 120), years_in_business: whole(raw.years),
    verified: typeof raw.verified === 'boolean' ? raw.verified : null,
    supplier_type: supplierType(raw.business_type, raw.supplier_name, terms.dropshipping),
    dropshipping: terms.dropshipping, private_label: terms.private_label,
    direct_shipping: raw.ships_direct === true ? true : terms.direct_shipping,
    small_orders: moq === null ? null : moq <= 10,
    lead_time_days: whole(raw.lead_time), response_rate: clean(raw.response_rate, 20),
    contact: { person: clean(c.person, 80), phone: phone(c.phone), email: email(c.email), wechat: clean(c.wechat, 60), contact_url: webLink(c.contact_url) },
    category: categoryOf(title, category), match_score: null,
    // Used for ranking only, removed before the result is stored.
    _similarity: typeof raw.similarity === 'number' ? raw.similarity : null, _via: raw.via || 'keyword',
  }
}
