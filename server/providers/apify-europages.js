import { runActor } from './apify.js'
import { settings } from '../lib/env.js'

/**
 * European manufacturers from Europages, the B2B directory, for the Europe tab. Europages lists companies and the
 * products they show, not stock listings: there is no price or MOQ, and no photo search, so companies are found
 * by the product's name and kept only when what they show is that kind of product. https://apify.com/memo23/europages-scraper
 */
const ACTOR = 'memo23/europages-scraper'

/** Europe, with the UK, Switzerland, Norway and Turkey, which ship to the EU in days. */
const EUROPE = new Set('AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE GB CH NO IS LI TR RS BA ME MK AL MD UA'.split(' '))

/** Europages list prices for one run of n companies, in USD. */
export const europeCost = (n) => (n ? 0.005 + n * 0.006 : 0)

/** Words that turn a product name into a part, an accessory or packaging for it. */
const PARTS = ['part', 'spare', 'bearing', 'case', 'box', 'pouch', 'bag', 'strap', 'band', 'holder', 'stand', 'display', 'tool', 'packaging', 'label', 'cover', 'hanger', 'liquidation', 'pallet']

/** What each Europages supplier type is called in the app. */
const TYPES = { production: 'Manufacturer', customer_specific_manufacturing: 'Makes to order', wholesaler: 'Wholesaler', distribution: 'Distributor' }

/** Lower-case words of at least three letters, plurals reduced to the singular, so "Hoodies" finds "hoodie". */
const singular = (w) => w.length < 4 ? w : w.endsWith('ies') ? w.slice(0, -3) + 'y' : /(s|x|ch|sh)es$/.test(w) ? w.slice(0, -2) : /[^s]s$/.test(w) ? w.slice(0, -1) : w
const words = (text) => String(text || '').toLowerCase().match(/\p{L}{3,}/gu)?.map(singular) || []

/**
 * Turns one Europages company into a card, or null when it is outside Europe or shows nothing like the product.
 * names: the product's own nouns ("hoodie", "watch"), one of which must appear. extra: features that lift the score.
 * parts: words for parts and accessories ("strap", "case"): "watch strap" or "case for watches" is not the product.
 */
function toFactory(row, names, extra, parts) {
  if (!EUROPE.has(row.countryCode) || !row.companyName) return null
  const products = (Array.isArray(row.portfolioProducts) ? row.portfolioProducts : []).filter((p) => p?.name)
  const hits = (text) => { const w = new Set(words(text)); return { name: names.filter((n) => w.has(n)).length, extra: extra.filter((n) => w.has(n)).length } }
  const isPart = (text) => {
    const w = words(text)
    return w.some((x, i) => names.includes(x) && (parts.includes(w[i + 1]) || w.slice(Math.max(0, i - 6), i).some((y) => y === 'for' || parts.includes(y) && !names.includes(y))))
  }
  const scored = products.filter((p) => !isPart(p.name)).map((p) => ({ p, ...hits(p.name) })).sort((a, b) => b.name - a.name || b.extra - a.extra)
  const best = scored[0]
  const shown = best?.name ? best.p : null
  // A company counts only if one of its products, its main categories or its description names the product.
  const about = hits(`${Object.keys(row.topCategories || {}).join(' ')} ${row.description || ''}`)
  if (!shown && !about.name) return null
  return {
    key: `europages:${row.companyId || row.slug}`,
    name: row.companyName, country: row.countryCode, city: row.city || null,
    types: [...new Set((row.supplierTypes || []).map((t) => TYPES[t]).filter(Boolean))],
    founded: row.foundingYear > 1800 ? row.foundingYear : null, staff: row.employeeCount || null,
    quick: row.isQuickResponder === true, products: row.productCount || null,
    product: shown ? { name: shown.name, image: shown.imageUrl || null } : null,
    image: shown?.imageUrl || products.find((p) => p.imageUrl)?.imageUrl || row.logoUrl || null,
    profile_url: row.profileUrl || null, website: row.website || null,
    score: (shown ? 10 : 0) + (best?.extra || 0) + about.name + (row.supplierTypes || []).includes('production') * 2,
  }
}

export const europeReady = () => Boolean(settings().apifyToken) && settings().europeResults > 0

/**
 * Manufacturers in Europe for this product, best first: { factories, query, collected }.
 * Throws like every other source, so the search can show why the tab is empty.
 */
export async function europeFactories(product) {
  const a = product.attributes || {}
  const names = [...new Set((a.nouns_en || []).flatMap(words))]
  const query = (a.nouns_en || [])[0] || product.product_name
  if (!query) return { factories: [], query: null, collected: 0 }
  const n = settings().europeResults
  const rows = await runActor(ACTOR, {
    searchQueries: [query], supplierTypes: ['Production', 'CustomerSpecificManufacturing'],
    enrichCompanyDetails: false, maxItems: n, descriptionMaxLength: 400, excludeEmptyFields: true,
  }, { timeout: 90, maxCost: europeCost(n) + 0.01, memory: 1024 })
  const extra = [...new Set([...words(product.keywords_en), ...words(a.material), ...words(a.colour)])].filter((w) => !names.includes(w))
  const parts = [...new Set([...(a.accessory_en || []).flatMap(words), ...PARTS])].filter((w) => !names.includes(w))
  const factories = rows.map((r) => toFactory(r, names.length ? names : words(query), extra, parts)).filter(Boolean)
    .filter((f, i, all) => all.findIndex((x) => x.key === f.key) === i).sort((x, y) => y.score - x.score)
  return { factories, query, collected: rows.length }
}
