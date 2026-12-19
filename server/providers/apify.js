import { settings } from '../lib/env.js'

/** Runs an Apify Actor and returns its rows. Throws with a short reason the app can show. */
export async function runActor(actor, input, { timeout = 60 } = {}) {
  const s = settings()
  const query = new URLSearchParams({ timeout: String(timeout), maxTotalChargeUsd: String(s.maxRunCostUsd), clean: 'true' })
  let res
  try {
    res = await fetch(`https://api.apify.com/v2/acts/${actor.replace('/', '~')}/run-sync-get-dataset-items?${query}`, {
      method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${s.apifyToken}` },
      body: JSON.stringify(input), signal: AbortSignal.timeout((timeout + 10) * 1000),
    })
  } catch {
    throw new Error('did not answer in time')
  }
  if (!res.ok) {
    console.error('apify:', actor, res.status, (await res.text()).slice(0, 400))
    if (res.status === 401) throw new Error('rejected the API token')
    if (res.status === 402 || res.status === 403) throw new Error('has no credit left or refused the request')
    if (res.status === 408) throw new Error('did not answer in time')
    throw new Error('is not available right now')
  }
  const rows = await res.json()
  return Array.isArray(rows) ? rows.filter((r) => r && !r.errorCode && !r.error) : []
}
