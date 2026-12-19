import { json } from '../server/lib/http.js'
import { settings, missingSettings } from '../server/lib/env.js'
import { smtpReady } from '../server/lib/mail.js'
import { activeProviders, unknownProviders } from '../server/providers/index.js'

/** GET /api/health: which parts are set up. Shows setting names only, never their values. */
export const GET = async () => {
  const s = settings(), required = missingSettings(s)
  let database = 'not configured'
  if (!required.length) {
    try {
      const res = await fetch(`${s.supabaseUrl}/auth/v1/health`, { headers: { apikey: s.supabaseAnonKey }, signal: AbortSignal.timeout(5000) })
      database = res.ok ? 'ok' : 'rejected the key'
    } catch { database = 'unreachable' }
  }
  const missing = [...required, ...(s.visionKey ? [] : [s.visionKeyName]), ...(s.apifyToken ? [] : ['APIFY_TOKEN'])]
  const ok = database === 'ok' && Boolean(s.visionKey)
  return json({
    ok, missing, database, vision: { provider: s.visionProvider, model: s.visionModel, configured: Boolean(s.visionKey) },
    apify: s.apifyToken ? 'configured' : 'not configured', smtp: smtpReady(s) ? 'configured' : 'not configured',
    marketplaces: activeProviders().map((p) => p.name), unknown_providers: unknownProviders(),
  }, ok ? 200 : 503)
}
