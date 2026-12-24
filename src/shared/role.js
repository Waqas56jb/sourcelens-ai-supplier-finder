/** Who is behind a listing? Shared by the server and the app. */

// Words in a company name that stand for trade, not production.
const TRADE_NAME = /贸易|商贸|电子商务|商行|供应链|服饰店|服装店|经营部|网店|进出口|\btrad(?:e|ing)\b|import|export|e-?commerce|supply chain/i
// Shops on these marketplaces sell finished goods. They are not searched unless DATA_PROVIDERS switches them on.
export const RETAIL = ['AliExpress', 'DHgate']

/**
 * 'checked': the marketplace inspected the factory. 'listed': the company is registered there as a factory, which
 * nobody checked. 'reseller': a trader or shop, or a seller who uses photos uploaded by another seller.
 * null: the listing does not say.
 */
export function roleOf(s) {
  if (s.factory_checked === true) return 'checked'
  if (s.borrowed_photos === true || RETAIL.includes(s.marketplace)) return 'reseller'
  if (s.factory_account === true) return 'listed'
  if (TRADE_NAME.test(s.supplier_name || '') || ['trading_company', 'dropshipper'].includes(s.supplier_type)) return 'reseller'
  return s.supplier_type === 'manufacturer' && s.factory_account !== false ? 'listed' : null
}
export const isMaker = (s) => ['checked', 'listed'].includes(roleOf(s))
