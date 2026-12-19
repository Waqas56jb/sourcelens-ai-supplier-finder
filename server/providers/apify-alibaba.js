import { runActor } from './apify.js'
import { settings } from '../lib/env.js'

/** Alibaba by English keywords. https://apify.com/blueskyscraper/alibaba-products-scraper */
const ACTOR = 'blueskyscraper/alibaba-products-scraper'

const toRaw = (r) => ({
  marketplace: 'Alibaba', id: r.productId, url: r.url, title: r.title, image: r.image, via: 'keyword',
  price_min: r.promotionPriceMin ?? r.priceMin, price_max: r.priceMax, currency: r.currency, price_tiers: r.priceTiers,
  moq: r.minOrder, moq_unit: r.unit, supplier_name: r.supplierName, location: r.supplierCountry, years: r.supplierYears,
  verified: Boolean(r.verifiedSupplier || r.verifiedPro), business_type: r.supplierType, tags: r.promotions,
  lead_time: r.leadTimeDays, response_rate: r.supplierResponseRate, contact: { contact_url: r.contactSupplierUrl },
})

export default {
  name: 'apify-alibaba', marketplace: 'Alibaba', lang: 'en',
  ready: () => Boolean(settings().apifyToken),
  async searchByKeyword(keywords) {
    const n = settings().maxKeywordResults
    return (await runActor(ACTOR, { keywords: [keywords], maxResultsPerInput: n, maxItems: n })).map(toRaw)
  },
}
