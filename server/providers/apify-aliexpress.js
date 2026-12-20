import { runActor } from './apify.js'
import { settings } from '../lib/env.js'

/** AliExpress by photo. Sells single pieces, so it covers small and dropshipping orders. https://apify.com/piotrv1001/aliexpress-image-search-scraper */
const ACTOR = 'piotrv1001/aliexpress-image-search-scraper'

// The source gives no shop name, so supplier_name stays empty. The price is for one piece.
const toRaw = (r) => ({
  marketplace: 'AliExpress', id: r.productId, url: r.url, title: r.title, image: r.image, via: 'image',
  price_min: r.price, price_max: r.price, currency: r.currency, moq: 1, moq_unit: 'piece',
})

export default {
  name: 'apify-aliexpress', marketplace: 'AliExpress', lang: 'en',
  ready: () => Boolean(settings().apifyToken),
  cost: { photo: (n) => (n ? 0.02 : 0) },
  searchByImage: async (imageUrl) => (await runActor(ACTOR, { imageUrls: [imageUrl], maxResultsPerImage: settings().maxImageResults, shipTo: settings().shipTo, currency: 'USD' })).filter((r) => r.productId).map(toRaw),
}
