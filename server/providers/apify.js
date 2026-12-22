import { settings } from '../lib/env.js'

const problem = (message, code) => Object.assign(new Error(message), { code })
const sleep = (ms) => new Promise((done) => setTimeout(done, ms))

/**
 * Runs an Apify Actor and returns its rows. Throws with a short reason the app can show;
 * code is 'no_credit' when the Apify account has used up its money.
 */
let credit = null

/**
 * The Apify account's spending this month against its limit: { used, limit, out, renews }, or null when unknown.
 * Read at most once every five minutes, so the account page and each search do not ask Apify every time.
 */
export async function dataCredit() {
  const s = settings()
  if (!s.apifyToken) return null
  if (credit && Date.now() - credit.at < 300000) return credit.value
  try {
    const res = await fetch('https://api.apify.com/v2/users/me/limits', { headers: { authorization: `Bearer ${s.apifyToken}` }, signal: AbortSignal.timeout(5000) })
    if (!res.ok) return null
    const { data } = await res.json()
    const used = Number(data?.current?.monthlyUsageUsd), limit = Number(data?.limits?.maxMonthlyUsageUsd)
    if (!Number.isFinite(used) || !Number.isFinite(limit)) return null
    const value = { used: Math.round(used * 100) / 100, limit, out: used >= limit, renews: data.monthlyUsageCycle?.endAt || null }
    credit = { at: Date.now(), value }
    return value
  } catch {
    return null
  }
}

export async function runActor(actor, input, { timeout = 60, maxCost, memory } = {}) {
  const s = settings()
  // maxCost lifts the usual cap for a source that costs more per run; memory (MB) keeps a light run small.
  const query = new URLSearchParams({ timeout: String(timeout), maxTotalChargeUsd: String(Math.max(s.maxRunCostUsd, maxCost || 0)), clean: 'true' })
  if (memory) query.set('memory', String(memory))
  const deadline = Date.now() + 30000
  let res, detail = ''
  for (;;) {
    try {
      res = await fetch(`https://api.apify.com/v2/acts/${actor.replace('/', '~')}/run-sync-get-dataset-items?${query}`, {
        method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${s.apifyToken}` },
        body: JSON.stringify(input), signal: AbortSignal.timeout((timeout + 10) * 1000),
      })
    } catch {
      throw problem('did not answer in time')
    }
    if (res.ok) break
    detail = (await res.text()).slice(0, 400)
    // A small Apify plan runs only a few Actors at once. That also answers 402, but waiting helps.
    const busy = res.status === 429 || detail.includes('concurrent-runs-limit-exceeded')
    if (!busy || Date.now() > deadline) break
    await sleep(3000)
  }
  if (!res.ok) {
    console.error('apify:', actor, res.status, detail)
    if (detail.includes('concurrent-runs-limit-exceeded')) throw problem('is busy with other searches')
    if (res.status === 401) throw problem('rejected the API token')
    if (res.status === 402 || /usage-hard-limit|hard limit exceeded|not-enough-usage|insufficient/i.test(detail)) throw problem('could not be searched because the data service credit is finished', 'no_credit')
    if (res.status === 403) throw problem('refused the request')
    if (res.status === 408) throw problem('did not answer in time')
    throw problem('is not available right now')
  }
  const rows = await res.json()
  return Array.isArray(rows) ? rows.filter((r) => r && !r.errorCode && !r.error) : []
}
