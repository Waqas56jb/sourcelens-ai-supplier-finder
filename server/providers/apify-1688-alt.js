import { runActor } from './apify.js'
import { settings } from '../lib/env.js'

/** Second source for 1688 photo search, used when the first one fails or is slow. https://apify.com/blueskyscraper/1688-image-search-scraper */
const ACTOR = 'blueskyscraper/1688-image-search-scraper'

const toRaw = (r) => ({
  marketplace: '1688', id: r.productId, url: r.url, title: r.title, title_en: r.titleEn, image: r.image, images: r.images, via: 'image',
  price_min: r.priceCny, price_max: r.priceCny, currency: r.currency, moq: r.minOrder,
  supplier_name: r.supplierName, location: [r.supplierCity, r.supplierProvince].filter(Boolean).join(', '), years: r.supplierYears,
  verified: Boolean(r.factoryAudited || r.businessAudited || r.superFactory || r.powerMerchant), business_type: r.supplierTypeZh || r.supplierType,
  tags: r.serviceTags, contact: { contact_url: r.supplierUrl },
})

export default {
  name: 'apify-1688-alt', marketplace: '1688', lang: 'zh',
  ready: () => Boolean(settings().apifyToken),
  cost: { photo: (n) => n * 0.0005 },
  async searchByImage(imageUrl) {
    const n = Math.min(40, settings().maxImageResults) // each listing is charged here
    return (await runActor(ACTOR, { imageUrls: [imageUrl], maxResultsPerInput: n, maxItems: n })).map(toRaw)
  },
}
