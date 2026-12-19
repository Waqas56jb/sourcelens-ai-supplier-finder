import { runActor } from './apify.js'
import { settings } from '../lib/env.js'

/** Second source for 1688 photo search. https://apify.com/blueskyscraper/1688-image-search-scraper */
const ACTOR = 'blueskyscraper/1688-image-search-scraper'

const toRaw = (r) => ({
  marketplace: '1688', id: r.productId, url: r.url, title: r.title, image: r.image, via: 'image',
  price_min: r.priceCny, price_max: r.priceCny, currency: r.currency, moq: r.minOrder,
  supplier_name: r.supplierName, location: [r.supplierCity, r.supplierProvince].filter(Boolean).join(', '), years: r.supplierYears,
  verified: Boolean(r.factoryAudited || r.businessAudited || r.superFactory || r.powerMerchant), business_type: r.supplierTypeZh || r.supplierType,
  tags: r.serviceTags, contact: { contact_url: r.supplierUrl },
})

export default {
  name: 'apify-1688-alt', marketplace: '1688', lang: 'zh',
  ready: () => Boolean(settings().apifyToken),
  async searchByImage(imageUrl) {
    const n = settings().maxImageResults
    return (await runActor(ACTOR, { imageUrls: [imageUrl], maxResultsPerInput: n, maxItems: n })).map(toRaw)
  },
}
