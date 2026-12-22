import { createClient } from '@supabase/supabase-js'
import { AppError } from './http.js'
import { settings } from './env.js'
import { smtpReady } from './mail.js'
import { dataCredit } from '../providers/apify.js'

const BUCKET = 'sourcelens_uploads'
const SIGNED_FOR = 60 * 60 * 6 // photo links last six hours

/** Unwraps a Supabase reply or throws a readable error. */
export function must({ data, error }) {
  if (!error) return data
  console.error('database:', error.code, error.message)
  if (error.code === '42501' || error.code === 'PGRST301') throw new AppError(403, 'db_denied', 'The database refused access. Check that your account was added to sourcelens_owner.')
  if (error.code === '42P01' || error.code === 'PGRST205' || error.code === 'PGRST202') throw new AppError(503, 'db_missing', 'The database tables are missing. Run supabase/schema.sql first.')
  throw new AppError(502, 'db_error', 'The database could not complete the request. Please try again.')
}

/** Adds to today's counter. Returns false when the limit would be passed. A limit of 0 means no limit. */
export const useBudget = async (db, counter, amount = 1, limit = null) =>
  must(await db.rpc('sourcelens_use', { p_counter: counter, p_amount: amount, p_limit: limit || null }))

/** Adds the estimated cost of finished calls, in USD, to today's row. */
export const addCost = async (db, { ai = 0, data = 0 }) => {
  if (ai > 0 || data > 0) must(await db.rpc('sourcelens_spend', { p_ai: ai, p_data: data }))
}

/**
 * Today's counters (UTC day), and the Apify credit of this month so the app can warn before a search fails.
 * The main owner also gets the estimated cost of today and this month.
 */
export async function usageToday(db, main = false) {
  const s = settings()
  const date = new Date().toISOString().slice(0, 10)
  const credit = dataCredit()
  const rows = must(await db.from('sourcelens_usage').select('*').gte('date', date.slice(0, 8) + '01'))
  const row = rows.find((r) => r.date === date) || {}
  const cost = (list) => {
    const sum = (k) => Math.round(list.reduce((n, r) => n + Number(r[k] || 0), 0) * 1e4) / 1e4
    return { ai: sum('ai_cost'), data: sum('data_cost'), searches: list.reduce((n, r) => n + r.searches, 0) }
  }
  return {
    date, used: row.searches || 0, limit: s.maxSearches || null,
    vision_calls: row.vision_calls || 0, provider_calls: row.provider_calls || 0, text_calls: row.text_calls || 0,
    emails: { used: row.emails || 0, limit: s.maxEmails || null, ready: smtpReady(s) }, data_credit: await credit,
    ...(main && { costs: { today: cost(row.date ? [row] : []), month: cost(rows) } }),
  }
}

/** The private photo bucket, opened with a ten-minute pass that only the owner can get. See schema.sql, part 5. */
export async function photoStore(db) {
  const s = settings(), pass = must(await db.rpc('sourcelens_photo_pass'))
  return createClient(s.supabaseUrl, s.supabaseAnonKey, {
    global: { headers: { 'x-sourcelens-pass': pass } },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  }).storage.from(BUCKET)
}

/** Replaces the stored photo path of each search with a temporary link. */
export async function withPhotoLinks(db, searches) {
  const paths = [...new Set(searches.map((x) => x.image_url).filter(Boolean))]
  if (!paths.length) return searches
  const { data, error } = await (await photoStore(db)).createSignedUrls(paths, SIGNED_FOR)
  if (error) console.error('storage:', error.message)
  const links = new Map((data || []).map((x) => [x.path, x.signedUrl || null]))
  return searches.map((x) => ({ ...x, image_url: links.get(x.image_url) || null }))
}
