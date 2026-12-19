import { runActor } from './apify.js'
import { settings } from '../lib/env.js'

/** 1688 by photo and by Chinese keywords. https://apify.com/scrapewise/alibaba-1688-scraper */
const ACTOR = 'scrapewise/alibaba-1688-scraper'

const toRaw = (via) => (r) => {
  const v = r.supplier || {}
  const tags = [...(r.serviceTags || []), ...(r.promotionTags || [])]
  return {
    marketplace: '1688', id: r.offerId, url: r.url, title: r.title, image: r.imageUrl, via, similarity: r.similarityScore,
    price_min: r.price, price_max: r.price, currency: r.currency, price_tiers: r.priceTiers, moq: r.minOrderQuantity, moq_unit: r.unit,
    supplier_name: v.companyName, location: [r.city, r.province].filter(Boolean).join(', '), years: v.trustPassYears,
    verified: v.factoryInspected || v.businessInspected || v.superFactory || Boolean(v.badge), business_type: v.businessType, tags,
    contact: { contact_url: v.shopUrl },
  }
}

export default {
  name: 'apify-1688', marketplace: '1688', lang: 'zh',
  ready: () => Boolean(settings().apifyToken),
  searchByImage: async (imageUrl) => (await runActor(ACTOR, { imageUrls: [imageUrl], maxResultsPerImage: settings().maxImageResults })).map(toRaw('image')),
  searchByKeyword: async (keywords) => (await runActor(ACTOR, { keywords: [keywords], maxItems: settings().maxKeywordResults })).map(toRaw('keyword')),
}
