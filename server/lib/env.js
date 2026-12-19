/** Every environment setting is read here, with its default. */
const text = (name, fallback = '') => (process.env[name] || '').trim() || fallback
const number = (name, fallback) => {
  const n = Number(text(name))
  return text(name) && Number.isFinite(n) && n >= 0 ? n : fallback
}

const VISION_DEFAULTS = { openai: 'gpt-4.1-mini', gemini: 'gemini-3.1-flash-lite' }

export function settings() {
  const visionProvider = text('VISION_PROVIDER', 'openai').toLowerCase()
  const visionKeyName = visionProvider === 'gemini' ? 'GEMINI_API_KEY' : 'OPENAI_API_KEY'
  return {
    supabaseUrl: text('SUPABASE_URL').replace(/\/+$/, ''),
    supabaseAnonKey: text('SUPABASE_ANON_KEY'),
    ownerEmail: text('OWNER_EMAIL').toLowerCase(),
    visionProvider,
    visionModel: text('VISION_MODEL', VISION_DEFAULTS[visionProvider] || ''),
    visionKeyName,
    visionKey: text(visionKeyName),
    apifyToken: text('APIFY_TOKEN'),
    dataProviders: text('DATA_PROVIDERS', 'apify-1688,apify-alibaba,apify-made-in-china').split(',').map((s) => s.trim()).filter(Boolean),
    maxImageResults: Math.max(1, Math.min(60, number('MAX_IMAGE_RESULTS', 40))),
    maxKeywordResults: Math.max(1, Math.min(60, number('MAX_KEYWORD_RESULTS', 10))),
    maxRunCostUsd: number('MAX_RUN_COST_USD', 0.03),
    maxSearches: number('MAX_SEARCHES_PER_DAY', 5),
    maxVision: number('MAX_VISION_CALLS_PER_DAY', 20),
    smtp: { host: text('SMTP_HOST'), port: number('SMTP_PORT', 465), user: text('SMTP_USER'), pass: text('SMTP_PASS'), from: text('SMTP_FROM') || text('SMTP_USER') },
    maxEmails: number('MAX_EMAILS_PER_DAY', 20),
    maxTranslations: number('MAX_TRANSLATIONS_PER_DAY', 50),
    cnyUsd: number('FX_CNY_USD', 0.149),
    usdEur: number('FX_USD_EUR', 0.934),
  }
}

/** Names of the settings the app cannot work without. Used by /api/health and /api/config. */
export function missingSettings(s = settings()) {
  const missing = []
  if (!s.supabaseUrl) missing.push('SUPABASE_URL')
  if (!s.supabaseAnonKey) missing.push('SUPABASE_ANON_KEY')
  if (!s.ownerEmail) missing.push('OWNER_EMAIL')
  return missing
}
