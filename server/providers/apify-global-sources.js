import { runActor } from './apify.js'
import { settings } from '../lib/env.js'

/** Global Sources by English keywords, with published contacts. https://apify.com/lentic_clockss/globalsources-scraper */
const ACTOR = 'lentic_clockss/globalsources-scraper'

const toRaw = (r) => ({
  marketplace: 'Global Sources', id: r.productId, url: r.url, title: r.title, image: r.image, via: 'keyword',
  price_min: r.priceLow, price_max: r.priceHigh, currency: r.priceCurrency, moq: r.minOrderQuantity,
  moq_unit: String(r.minOrderQuantity || '').replace(/[\d,.\s]+/, ''),
  supplier_name: r.supplierName, location: [r.city, r.country].filter(Boolean).join(', '),
  years: r.establishedYear ? new Date().getFullYear() - Number(r.establishedYear) : null,
  verified: typeof r.verifiedSupplierFlag === 'boolean' ? r.verifiedSupplierFlag : null, business_type: r.businessTypes, lead_time: r.leadTime,
  contact: { person: r.contactName, phone: r.phone, email: r.email, contact_url: r.contactUrl },
})

export default {
  name: 'apify-global-sources', marketplace: 'Global Sources', lang: 'en',
  ready: () => Boolean(settings().apifyToken),
  cost: { keywords: (n) => 0.005 + n * 0.003 },
  // Opening contact details is slow, so few rows are requested and the run gets more time.
  searchByKeyword: async (keywords) => (await runActor(ACTOR, { mode: 'product_search', query: keywords, maxResults: Math.min(5, settings().maxKeywordResults), maxPages: 1 }, { timeout: 90 })).map(toRaw),
}
