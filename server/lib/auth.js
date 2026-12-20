import { createClient } from '@supabase/supabase-js'
import { settings, missingSettings } from './env.js'
import { AppError } from './http.js'

/**
 * Verifies the Supabase access token and that the account may use SourceLens: its address is in
 * OWNER_EMAIL or OWNER_EMAILS, or it was added to the sourcelens_owner table. Either way row level
 * security shows data only to accounts in that table, and to each account only its own.
 * The returned client acts as that user, so row level security applies to every query.
 */
export async function requireOwner(request) {
  const s = settings()
  if (missingSettings(s).length) throw new AppError(503, 'not_configured', 'The backend is not set up yet. See the README for the environment variables.')
  const token = /^Bearer (\S+)$/i.exec(request.headers.get('authorization') || '')?.[1]
  if (!token) throw new AppError(401, 'not_logged_in', 'Please log in.')

  const db = createClient(s.supabaseUrl, s.supabaseAnonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  const { data, error } = await db.auth.getUser(token)
  if (error && !(error.status >= 400 && error.status < 500)) throw new AppError(503, 'auth_unavailable', 'The login service cannot be reached. Please try again.')
  if (error || !data?.user) throw new AppError(401, 'not_logged_in', 'Your session has ended. Please log in again.')
  const email = (data.user.email || '').toLowerCase()
  const allowed = s.ownerEmails.includes(email) || (await db.rpc('sourcelens_is_owner')).data === true
  if (!allowed) throw new AppError(403, 'not_owner', 'This account cannot use SourceLens.')
  return { db, user: data.user, main: email === s.ownerEmails[0] }
}
