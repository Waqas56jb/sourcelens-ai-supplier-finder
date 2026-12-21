/**
 * Estimated price of one piece delivered to the buyer's country: the listed price, the seller's shipping inside
 * China when the listing gives it, air parcel shipping by weight and import VAT. Every part says where it comes from,
 * because only the price and the China shipping are published by the seller; the rest is an estimate.
 */

/** Shipping weight of one packed piece by category, for searches made before the AI estimated it. */
const BY_CATEGORY = { Fashion: 0.6, Bags: 0.8, Shoes: 1.2, 'Wigs and hair': 0.4, Beauty: 0.3, Electronics: 0.5, 'Phone accessories': 0.15, Home: 1, Toys: 0.5, Sports: 0.8, Other: 0.6 }

/** Goods that travel as sea or road freight, not as an air parcel, so a parcel estimate would mislead. */
export const BULKY = new Set(['Furniture', 'Vehicles', 'Machines and equipment'])

/** Weight in kg for one piece of this search: the AI estimate, or the usual weight of its category. */
export const weightOf = (search) => search?.attributes?.weight_kg || BY_CATEGORY[search?.category] || 0.6

const cents = (n) => Math.round(n * 100) / 100

/**
 * Returns null when the listing has no usable price or the product ships as freight (BULKY), otherwise
 * { product, china, china_known, freight, kg, vat, total } in USD per piece.
 * rules: { rate_usd_kg, min_kg, vat, cny_usd, country } from the server.
 */
export function landed(s, search, rules) {
  if (!rules || s.price_usd_min == null || s.price_check || BULKY.has(search?.category)) return null
  const kg = Math.max(rules.min_kg || 0, weightOf(search))
  // Only 1688 sellers ship inside China to an agent first; the other marketplaces quote to the buyer directly.
  const china_known = s.marketplace === '1688' ? s.china_shipping_cny != null : true
  const china = s.marketplace === '1688' && s.china_shipping_cny != null ? s.china_shipping_cny * rules.cny_usd : 0
  const freight = kg * rules.rate_usd_kg
  const vat = (s.price_usd_min + china + freight) * rules.vat
  return { product: cents(s.price_usd_min), china: cents(china), china_known, freight: cents(freight), kg: cents(kg), vat: cents(vat), total: cents(s.price_usd_min + china + freight + vat) }
}
