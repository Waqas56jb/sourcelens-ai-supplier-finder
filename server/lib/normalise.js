import { settings } from './env.js'
import { supplierType, sellingTerms, categoryOf } from './classify.js'

/* Small parsers. Each returns null when the source did not publish a usable value. */
const clean = (v, max = 300) => (typeof v === 'string' || typeof v === 'number' ? String(v).replace(/\s+/g, ' ').trim().slice(0, max) : '') || null
export const amount = (v) => {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? parseFloat(v.replace(/[^\d.]/g, '')) : NaN
  return Number.isFinite(n) && n > 0 ? n : null
}
const whole = (v) => { const n = amount(v); return n === null ? null : Math.max(1, Math.round(n)) }
const yes = (v) => (typeof v === 'boolean' ? v : null)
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
const toUsd = (n, currency, s) => (n === null ? null : currency === 'USD' ? n : currency === 'CNY' ? n * s.cnyUsd : currency === 'EUR' ? n / s.usdEur : null)

/** Everything about price: original currency, USD and EUR, and quantity tiers. */
function priceFields(raw) {
  const s = settings()
  const currency = clean(raw.currency, 3)?.toUpperCase() || null
  const tiers = (Array.isArray(raw.price_tiers) ? raw.price_tiers : [])
    .map((t) => ({ min_quantity: whole(t.minQuantity), price: amount(t.price) })).filter((t) => t.min_quantity && t.price).slice(0, 6)
  const all = [amount(raw.price_min), amount(raw.price_max), ...tiers.map((t) => t.price)].filter((n) => n !== null)
  const min = all.length ? Math.min(...all) : null, max = all.length ? Math.max(...all) : null
  const usdMin = toUsd(min, currency, s), usdMax = toUsd(max, currency, s)
  return {
    price_min: min, price_max: max, currency,
    price_usd_min: round(usdMin), price_usd_max: round(usdMax),
    price_eur_min: round(usdMin === null ? null : usdMin * s.usdEur), price_eur_max: round(usdMax === null ? null : usdMax * s.usdEur),
    price_tiers: tiers,
  }
}
const photos = (...lists) => [...new Set(lists.flat().map(webLink).filter(Boolean))].slice(0, 6)

/**
 * Turns one raw listing into the supplier shape used everywhere in the app.
 * A provider fills in the raw fields it has; whatever is missing stays null.
 *
 * raw: { marketplace, id, url, title, image, images, price_min, price_max, currency, price_tiers, moq, moq_unit,
 *        supplier_name, location, years, verified, business_type, tags, lead_time, response_rate,
 *        ships_direct, dropshipping, private_label, factory_checked, borrowed_photos, contact, via }
 */
export function normalise(raw, { category }) {
  const title = clean(raw.title), listing = webLink(raw.url)
  if (!title || !listing) return null

  const prices = priceFields(raw)
  const tags = (Array.isArray(raw.tags) ? raw.tags : []).map((t) => clean(t, 60)).filter(Boolean)
  const said = [title, ...tags].join(' ')
  const terms = sellingTerms(said)
  // A plain yes or no from the marketplace beats words found in the title.
  if (typeof raw.dropshipping === 'boolean') terms.dropshipping = raw.dropshipping
  if (raw.private_label === true) terms.private_label = true
  const moq = whole(raw.moq) ?? (prices.price_tiers.length ? Math.min(...prices.price_tiers.map((t) => t.min_quantity)) : null)
  const c = raw.contact || {}

  return {
    key: `${raw.marketplace.toLowerCase().replace(/\s+/g, '-')}:${clean(raw.id, 80) || listing}`,
    marketplace: raw.marketplace, listing_url: listing, product_title: title, title_en: clean(raw.title_en), product_image: webLink(raw.image),
    images: photos(raw.image, raw.images || []),
    ...prices, moq, moq_unit: clean(raw.moq_unit, 20),
    supplier_name: clean(raw.supplier_name, 160), location: clean(raw.location, 120), years_in_business: whole(raw.years),
    verified: typeof raw.verified === 'boolean' ? raw.verified : null,
    supplier_type: supplierType(raw.business_type, raw.supplier_name, terms.dropshipping),
    factory_checked: raw.factory_checked === true, borrowed_photos: yes(raw.borrowed_photos),
    dropshipping: terms.dropshipping, private_label: terms.private_label,
    direct_shipping: raw.ships_direct === true ? true : terms.direct_shipping,
    small_orders: moq === null ? null : moq <= 10,
    lead_time_days: whole(raw.lead_time), response_rate: clean(raw.response_rate, 20),
    contact: { person: clean(c.person, 80), phone: phone(c.phone), email: email(c.email), wechat: clean(c.wechat, 60), contact_url: webLink(c.contact_url) },
    category: categoryOf(title, category),
    // Filled in by the visual check, see visual.js.
    match: null, match_score: null, difference: null, other_colour: false,
    // Used while searching only, removed before the result is stored.
    _via: raw.via || 'keyword',
  }
}

/** Adds the details of an opened listing page to a supplier. What the page does not say is left as it was. */
export function addDetails(supplier, raw) {
  const prices = priceFields({ ...raw, currency: raw.currency || supplier.currency })
  const moq = whole(raw.moq) ?? supplier.moq
  // The page has a badge for dropshipping. Without it, a seller who offers it in the title still counts.
  const dropshipping = raw.dropshipping === true ? true : supplier.dropshipping ?? (raw.dropshipping === false ? false : null)
  return {
    ...supplier, ...(prices.price_min !== null && prices), moq, moq_unit: clean(raw.moq_unit, 20) || supplier.moq_unit,
    small_orders: moq === null ? null : moq <= 10, dropshipping, lead_time_days: whole(raw.lead_time) ?? supplier.lead_time_days,
    images: photos(supplier.product_image, raw.images || [], supplier.images || []), stock: whole(raw.stock), detailed: true,
    factory_account: yes(raw.factory_account), borrowed_photos: yes(raw.borrowed_photos) ?? supplier.borrowed_photos ?? null, own_design: raw.own_design === true,
    china_shipping_cny: Number.isFinite(raw.china_shipping) && raw.china_shipping >= 0 ? raw.china_shipping : null, ships_from: clean(raw.ships_from, 40) || null,
  }
}
