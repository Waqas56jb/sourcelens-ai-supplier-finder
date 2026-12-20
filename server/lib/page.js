import { AppError } from './http.js'

/** Finds the product photo, name and price in the HTML of a shop's product page. Nothing is guessed. */

const ENTITIES = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ' }
const decode = (s) => s.replace(/&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|([a-z]+));/gi, (all, hex, dec, name) => {
  if (name) return ENTITIES[name.toLowerCase()] ?? all
  const code = hex ? parseInt(hex, 16) : Number(dec)
  return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : all
})
const tidy = (v, max = 200) => (typeof v === 'string' ? decode(v.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim().slice(0, max) : '') || null

const attribute = (tag, name) => { const m = tag.match(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i')); return m ? m[1] ?? m[2] : null }

/** All <meta> values by their property or name. The first one wins, as it does for link previews. */
function metas(html) {
  const found = {}
  for (const [tag] of html.matchAll(/<meta\s[^>]{1,4000}>/gi)) {
    const name = (attribute(tag, 'property') || attribute(tag, 'name') || attribute(tag, 'itemprop') || '').toLowerCase()
    const content = attribute(tag, 'content')
    if (name && content && !(name in found)) found[name] = content
  }
  return found
}

/** The first Product in the page's JSON-LD data, also when it is nested in a graph. */
function productData(html) {
  const queue = []
  for (const [, body] of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try { queue.push(JSON.parse(body)) } catch { /* broken data on the page is skipped */ }
  }
  for (let i = 0; i < queue.length && i < 500; i++) {
    const x = queue[i]
    if (Array.isArray(x)) queue.push(...x)
    else if (x && typeof x === 'object') {
      if ([].concat(x['@type']).some((t) => t === 'Product' || t === 'ProductGroup')) return x
      for (const key of ['@graph', 'mainEntity', 'itemListElement', 'item']) if (x[key]) queue.push(x[key])
    }
  }
  return null
}

const firstOf = (v) => { const x = Array.isArray(v) ? v[0] : v; return typeof x === 'string' ? x : x?.url || x?.contentUrl || null }

/** Returns { image, title, price, currency, brand }; image is null when the page shows no product photo. */
export function readPage(html, address) {
  const meta = metas(html), product = productData(html)
  const offer = [].concat(product?.offers || product?.hasVariant?.[0]?.offers || [])[0] || {}
  // Large shops without link previews keep the full-size photo in this attribute.
  const large = html.match(/\sdata-old-hires="(https:[^"]+)"/i)?.[1]
  const links = [firstOf(product?.image), meta['og:image:secure_url'], meta['og:image'], meta['twitter:image'], meta['twitter:image:src'], large]
  const image = links.filter(Boolean).map((l) => { try { return new URL(decode(l).trim(), address) } catch { return null } })
    .find((u) => u && /^https?:$/.test(u.protocol) && !/\.svg$/i.test(u.pathname))
  if (image) {
    image.protocol = 'https:'
    // Some shops put a small preview here; their picture server takes the wanted width in the link.
    if (image.searchParams.has('imwidth')) image.searchParams.set('imwidth', '1200')
  }
  const amount = Number(String(offer.price ?? offer.lowPrice ?? meta['product:price:amount'] ?? meta['og:price:amount'] ?? '').replace(/,/g, ''))
  return {
    image: image?.href || null,
    title: tidy(product?.name) || tidy(meta['og:title']) || tidy(html.match(/<title[^>]*>([\s\S]{1,600}?)<\/title>/i)?.[1]),
    price: amount > 0 ? amount : null,
    currency: amount > 0 ? tidy(offer.priceCurrency || meta['product:price:currency'] || meta['og:price:currency'], 3) : null,
    brand: tidy(typeof product?.brand === 'string' ? product.brand : product?.brand?.name, 60),
  }
}
