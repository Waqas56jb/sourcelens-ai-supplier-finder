import { AppError, str } from './http.js'
import { webLink } from './normalise.js'

/** Checks a supplier sent back by the app before it is stored, and returns a trimmed copy. */
export function checkSupplier(v) {
  const bad = () => new AppError(400, 'bad_supplier', 'That supplier could not be read.')
  if (!v || typeof v !== 'object' || Array.isArray(v) || JSON.stringify(v).length > 20000) throw bad()
  const key = str(v.key, 2100), listing = webLink(v.listing_url)
  if (!key || !listing || !str(v.product_title, 300)) throw bad()
  return { ...v, key, listing_url: listing, product_image: webLink(v.product_image), contact: { ...v.contact, contact_url: webLink(v.contact?.contact_url) } }
}
