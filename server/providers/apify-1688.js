import { runActor } from './apify.js'
import { settings } from '../lib/env.js'

/** 1688 puts the uploader's account number in every photo link: "...!!2223293108962-0-cib.jpg". */
const uploader = (link) => String(link || '').match(/!!(\d{6,})-/)?.[1]
const borrowed = (links, account) => { const ids = links.map(uploader).filter(Boolean); return ids.length && account ? ids.some((id) => !account.includes(id)) : undefined }

/** 1688 by photo and by Chinese keywords. https://apify.com/scrapewise/alibaba-1688-scraper */
const ACTOR = 'scrapewise/alibaba-1688-scraper'

const toRaw = (via) => (r) => {
  const v = r.supplier || {}
  const tags = [...(r.serviceTags || []), ...(r.promotionTags || [])]
  return {
    marketplace: '1688', id: r.offerId, url: r.url, title: r.title, image: r.imageUrl, images: r.images, via,
    price_min: r.price, price_max: r.price, currency: r.currency, price_tiers: r.priceTiers, moq: r.minOrderQuantity, moq_unit: r.unit,
    supplier_name: v.companyName, location: [r.city, r.province].filter(Boolean).join(', '), years: v.trustPassYears,
    verified: v.factoryInspected || v.businessInspected || v.superFactory || Boolean(v.badge), business_type: v.businessType, tags,
    factory_checked: Boolean(v.factoryInspected || v.superFactory), borrowed_photos: borrowed([r.imageUrl], v.memberId),
    contact: { contact_url: v.shopUrl },
  }
}

/** What a full listing page adds to a search result. Fields the page leaves out stay undefined. */
const toDetails = (r) => ({
  id: String(r.offerId), price_min: r.priceMin ?? r.price, price_max: r.priceMax ?? r.price, currency: r.currency, price_tiers: r.priceTiers,
  moq: r.minOrderQuantity, moq_unit: r.unit, images: r.images, stock: r.stockAvailable, lead_time: r.deliveryDays,
  dropshipping: r.dropshippingSupported,
  // What the seller charges to send it inside China, in yuan, and where it ships from.
  china_shipping: r.shippingFeeCny, ships_from: r.shipsFrom,
  // Every photo of the listing, with the ones of its colours, to compare with the shop's own photos.
  gallery: [...(r.images || []), ...(r.variants || []).map((v) => v.imageUrl)].filter(Boolean),
  factory_account: r.supplier?.isFactory, borrowed_photos: borrowed([...(r.images || []), ...(r.variants || []).map((v) => v.imageUrl)], r.supplier?.memberId),
  own_design: r.attributes?.find((a) => a.name === '原创设计货源')?.value === '是',
})

export default {
  name: 'apify-1688', marketplace: '1688', lang: 'zh',
  ready: () => Boolean(settings().apifyToken),
  // Published prices in USD: one photo search covers 60 listings.
  cost: { photo: (n) => (n ? 0.004 + Math.max(0, n - 60) * 0.001 : 0), keywords: (n) => n * 0.001, details: (n) => n * 0.002 },
  searchByImage: async (imageUrl) => (await runActor(ACTOR, { imageUrls: [imageUrl], maxResultsPerImage: settings().maxImageResults })).map(toRaw('image')),
  searchByKeyword: async (keywords) => (await runActor(ACTOR, { keywords: [keywords], maxItems: settings().maxKeywordResults })).map(toRaw('keyword')),
  /** Opens up to 8 listings for MOQ, price tiers, photos and dropshipping support. */
  details: async (urls) => (await runActor(ACTOR, { offerUrls: urls }, { timeout: 90 })).map(toDetails),
}
