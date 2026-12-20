/** Every environment setting is read here, with its default. */
const text = (name, fallback = '') => (process.env[name] || '').trim() || fallback
const number = (name, fallback) => {
  const n = Number(text(name))
  return text(name) && Number.isFinite(n) && n >= 0 ? n : fallback
}

// read: describes the photo and finds the product in it. scan: first look at every listing photo.
// judge: the strict one-to-one comparison of the closest listings.
const MODELS = {
  openai: { read: 'gpt-5.4-mini', scan: 'gpt-6-luna', judge: 'gpt-6.1-terra' },
  gemini: { read: 'gemini-3.1-flash-lite', scan: 'gemini-3.1-flash-lite', judge: 'gemini-3.1-flash-lite' },
}
const emails = (v) => v.toLowerCase().split(/[,;\s]+/).filter(Boolean)

export function settings() {
  const visionProvider = text('VISION_PROVIDER', 'openai').toLowerCase()
  const visionKeyName = visionProvider === 'gemini' ? 'GEMINI_API_KEY' : 'OPENAI_API_KEY'
  const models = MODELS[visionProvider] || MODELS.openai
  const ownerEmails = [...new Set([...emails(text('OWNER_EMAIL')), ...emails(text('OWNER_EMAILS'))])]
  return {
    supabaseUrl: text('SUPABASE_URL').replace(/\/+$/, ''),
    supabaseAnonKey: text('SUPABASE_ANON_KEY'),
    // The first address is the main owner, who also sees what the searches cost.
    ownerEmails,
    visionProvider,
    visionModel: text('VISION_MODEL', models.read),
    scanModel: text('SCAN_MODEL', models.scan),
    judgeModel: text('JUDGE_MODEL', models.judge),
    visionKeyName,
    visionKey: text(visionKeyName),
    apifyToken: text('APIFY_TOKEN'),
    dataProviders: text('DATA_PROVIDERS', 'apify-1688,apify-1688-alt,apify-alibaba,apify-aliexpress,apify-made-in-china,apify-dhgate').split(',').map((s) => s.trim()).filter(Boolean),
    maxImageResults: Math.max(1, Math.min(60, number('MAX_IMAGE_RESULTS', 60))),
    maxKeywordResults: Math.max(1, Math.min(60, number('MAX_KEYWORD_RESULTS', 10))),
    // Country for AliExpress prices and availability, two letters.
    shipTo: text('SHIP_TO', 'FR').toUpperCase(),
    maxRunCostUsd: number('MAX_RUN_COST_USD', 0.03),
    // Estimated delivery to the buyer's country (SHIP_TO): air parcel rate per kg, the smallest weight charged and import VAT.
    // Default: a forwarder's 2026 China-France small-parcel quote of about $9.7 per kg. Set your own agent's rate here.
    shipRateUsdKg: number('SHIP_RATE_USD_PER_KG', 10),
    shipMinKg: number('SHIP_MIN_KG', 0.5),
    importVat: number('IMPORT_VAT', 0.2),
    // Suppliers found on the wider web (company sites, directories, distributors), for the Web tab. 0 switches it off.
    webSearches: Math.min(10, number('WEB_SEARCHES', 6)),
    webModel: text('WEB_MODEL', 'gpt-5.4-mini'),
    // European manufacturers asked from Europages per search, for the Europe tab. 0 switches the tab off.
    europeResults: Math.min(40, number('EUROPE_RESULTS', 15)),
    // Listing photos compared with the buyer's photo, and how many of the closest get the strict check.
    maxScan: Math.min(200, number('MAX_PHOTOS_COMPARED', 150)),
    maxJudge: Math.min(40, number('MAX_STRICT_CHECKS', 10)),
    // Daily limits. 0 means unlimited.
    maxSearches: number('MAX_SEARCHES_PER_DAY', 0),
    maxVision: number('MAX_VISION_CALLS_PER_DAY', 0),
    smtp: { host: text('SMTP_HOST'), port: number('SMTP_PORT', 465), user: text('SMTP_USER'), pass: text('SMTP_PASS'), from: text('SMTP_FROM') || text('SMTP_USER') },
    maxEmails: number('MAX_EMAILS_PER_DAY', 20),
    maxTranslations: number('MAX_TRANSLATIONS_PER_DAY', 0),
    cnyUsd: number('FX_CNY_USD', 0.149),
    usdEur: number('FX_USD_EUR', 0.934),
  }
}

/** Names of the settings the app cannot work without. Used by /api/health and /api/config. */
export function missingSettings(s = settings()) {
  const missing = []
  if (!s.supabaseUrl) missing.push('SUPABASE_URL')
  if (!s.supabaseAnonKey) missing.push('SUPABASE_ANON_KEY')
  if (!s.ownerEmails.length) missing.push('OWNER_EMAIL')
  return missing
}
