import { runActor } from './apify.js'
import { settings } from '../lib/env.js'

/** Made-in-China by English keywords. https://apify.com/automation-lab/made-in-china-scraper */
const ACTOR = 'automation-lab/made-in-china-scraper'

const toRaw = (r) => ({
  marketplace: 'Made-in-China', id: r.productId, url: r.productUrl, title: r.productName, image: r.imageUrl, via: 'keyword',
  price_min: r.priceMin, price_max: r.priceMax, currency: r.priceCurrency, moq: r.minimumOrderQuantity, moq_unit: r.minimumOrderUnit,
  supplier_name: r.supplierName, location: r.supplierLocation, verified: r.isAuditedSupplier, contact: { contact_url: r.inquiryUrl },
})

export default {
  name: 'apify-made-in-china', marketplace: 'Made-in-China', lang: 'en',
  ready: () => Boolean(settings().apifyToken),
  cost: { keywords: (n) => (n ? 0.001 + n * 0.000916 : 0) },
  searchByKeyword: async (keywords) => (await runActor(ACTOR, { searchTerms: [keywords], maxItems: settings().maxKeywordResults, maxPagesPerInput: 1 })).map(toRaw),
}
