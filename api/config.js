import { json } from '../server/lib/http.js'
import { settings, missingSettings } from '../server/lib/env.js'

/** GET /api/config: the two public values the login screen needs. The anon key is meant for browsers. */
export const GET = () => {
  const s = settings()
  return json(missingSettings(s).length ? { ready: false } : { ready: true, supabaseUrl: s.supabaseUrl, supabaseAnonKey: s.supabaseAnonKey })
}
