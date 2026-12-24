/** The order of results, shared by the server and the app so both always agree. */
import { roleOf } from './role.js'

const GROUP = { same: 0, similar: 1, different: 2 }
/** Missing values sort last. */
const up = (a, b) => (a === b || (a == null && b == null) ? 0 : a == null ? 1 : b == null ? -1 : a - b)

/**
 * How easy it is to buy one piece for a customer, from 0 (best):
 * MOQ 1, dropshipping, individual orders (MOQ 2), low MOQ (up to 10), MOQ not known yet, larger quantities.
 */
export const orderTier = (s) => (s.moq === 1 ? 0 : s.dropshipping === true ? 1 : s.moq === 2 ? 2 : s.moq == null ? 4 : s.moq <= 10 ? 3 : 5)

/** Who is closest to the source, from 0 (best): a factory the marketplace inspected, a factory account, not stated, a trader or reseller. */
const SOURCE = { checked: 0, listed: 1, reseller: 3 }
export const sourceTier = (s) => SOURCE[roleOf(s)] ?? 2

/** From this score on there is hardly a visible difference. */
const NEAR_EXACT = 90
const exact = (s) => s.match === 'same' && s.match_score >= NEAR_EXACT
/** A token price such as ¥0.10, or one far below what other sellers of the same product ask, is not a price to sort by. */
const price = (s) => (s.price_check || s.price_low ? null : s.price_usd_min)

/**
 * Same product before similar ones, then direct manufacturers before traders and resellers, then MOQ 1 first as above. In the same group the nearest to exact
 * come first and then the cheapest; similar products are sorted by how close they are.
 */
export const byOrder = (a, b) => (GROUP[a.match] ?? 3) - (GROUP[b.match] ?? 3) || sourceTier(a) - sourceTier(b) || orderTier(a) - orderTier(b) || exact(b) - exact(a)
  || (a.match === 'similar' || a.match === 'different' ? (b.match_score ?? 0) - (a.match_score ?? 0) : 0)
  || up(price(a), price(b)) || (b.match_score ?? 0) - (a.match_score ?? 0)
