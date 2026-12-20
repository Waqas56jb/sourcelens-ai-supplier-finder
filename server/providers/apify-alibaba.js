import { runActor } from './apify.js'
import { settings } from '../lib/env.js'

/**
 * Alibaba by photo, https://apify.com/piotrv1001/alibaba-image-search-scraper
 * and by English keywords, https://apify.com/blueskyscraper/alibaba-products-scraper (used when the photo search fails).
 */
const PHOTO_ACTOR = 'piotrv1001/alibaba-image-search-scraper'
const KEYWORD_ACTOR = 'blueskyscraper/alibaba-products-scraper'

const fromPhoto = (r) => ({
  marketplace: 'Alibaba', id: r.productId, url: r.url, title: r.title, image: r.imageUrl, images: r.images, via: 'image',
  price_min: r.promotionPriceMin ?? r.priceMin, price_max: r.priceMax, currency: r.currency, moq: r.minOrderQuantity, moq_unit: r.minOrderUnit,
  supplier_name: r.supplierName, location: r.supplierCountry === 'CN' ? 'China' : r.supplierCountry, years: r.supplierYears,
  verified: Boolean(r.verifiedBy), private_label: r.customizable === true, contact: { contact_url: r.contactSupplierUrl },
})

const fromKeywords = (r) => ({
  marketplace: 'Alibaba', id: r.productId, url: r.url, title: r.title, image: r.image, via: 'keyword',
  price_min: r.promotionPriceMin ?? r.priceMin, price_max: r.priceMax, currency: r.currency, price_tiers: r.priceTiers,
  moq: r.minOrder, moq_unit: r.unit, supplier_name: r.supplierName, location: r.supplierCountry, years: r.supplierYears,
  verified: Boolean(r.verifiedSupplier || r.verifiedPro), business_type: r.supplierType, tags: r.promotions,
  lead_time: r.leadTimeDays, response_rate: r.supplierResponseRate, contact: { contact_url: r.contactSupplierUrl },
})

export default {
  name: 'apify-alibaba', marketplace: 'Alibaba', lang: 'en',
  ready: () => Boolean(settings().apifyToken),
  cost: { photo: (n) => (n ? 0.02005 : 0), keywords: (n) => n * 0.0012 },
  searchByImage: async (imageUrl) => (await runActor(PHOTO_ACTOR, { imageUrls: [imageUrl], maxResultsPerImage: settings().maxImageResults })).filter((r) => r.productId).map(fromPhoto),
  async searchByKeyword(keywords) {
    const n = settings().maxKeywordResults
    return (await runActor(KEYWORD_ACTOR, { keywords: [keywords], maxResultsPerInput: n, maxItems: n })).map(fromKeywords)
  },
}
