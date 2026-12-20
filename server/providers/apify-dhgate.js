import { runActor } from './apify.js'
import { settings } from '../lib/env.js'

/** DHgate by English keywords. Mostly wholesalers with an MOQ of a few pieces. https://apify.com/automation-lab/dhgate-product-supplier-scraper */
const ACTOR = 'automation-lab/dhgate-product-supplier-scraper'

/** Some rows only have the price as text, such as "￡13.50 - 14.60". */
const prices = (r) => (r.priceMin ? [r.priceMin, r.priceMax] : (String(r.price || '').match(/\d[\d,]*(\.\d+)?/g) || []).map((p) => p.replace(/,/g, '')))

const toRaw = (r) => {
  const [min, max] = prices(r)
  return {
    marketplace: 'DHgate', id: r.itemCode, url: r.productUrl, title: r.title, image: r.imageUrl, via: 'keyword',
    price_min: min, price_max: max ?? min, currency: r.currency, moq: r.minOrderQuantity, moq_unit: r.unit,
    supplier_name: r.sellerName, contact: { contact_url: r.sellerStoreUrl },
  }
}

export default {
  name: 'apify-dhgate', marketplace: 'DHgate', lang: 'en',
  ready: () => Boolean(settings().apifyToken),
  cost: { keywords: (n) => 0.005 + n * 0.000163 },
  // Rows are cheap here, so twice the usual number is requested.
  searchByKeyword: async (keywords) => (await runActor(ACTOR, {
    searchQueries: [keywords], maxItems: Math.min(60, settings().maxKeywordResults * 2), maxPagesPerSource: 2,
    proxyConfiguration: { useApifyProxy: true, apifyProxyCountry: 'US' },
  })).map(toRaw),
}
