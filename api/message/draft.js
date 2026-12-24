import { ownerRoute, json, readJson, str, AppError } from '../../server/lib/http.js'
import { settings } from '../../server/lib/env.js'
import { addCost, useBudget } from '../../server/lib/db.js'
import { toChinese } from '../../server/lib/vision.js'
import { TEMPLATES } from '../../server/lib/templates.js'

/** The listed price as the supplier shows it, e.g. "USD 10–30 per piece", or '' when the listing has none. */
const listedPrice = (s) => {
  const lo = Number(s?.price_min), hi = Number(s?.price_max), cur = str(s?.currency, 3)
  if (!(lo > 0) || !cur) return ''
  return `${cur} ${lo}${hi > lo ? `–${hi}` : ''} per ${str(s.moq_unit, 20) || 'piece'}`
}

/**
 * POST /api/message/draft { supplier, type: price|moq|sample|custom, language: en|zh, text?, product?, quantity? }
 * Returns { text }. Nothing is sent to the supplier.
 */
export const POST = ownerRoute(async (request, { db }) => {
  const body = await readJson(request)
  const language = body.language === 'zh' ? 'zh' : 'en'
  let text
  if (body.type === 'custom') {
    text = str(body.text, 2000)
    if (!text) throw new AppError(400, 'empty_message', 'Write your message first.')
  } else {
    const template = Object.hasOwn(TEMPLATES, body.type) ? TEMPLATES[body.type] : null
    if (!template) throw new AppError(400, 'bad_template', 'That message template does not exist.')
    const moq = Number(body.supplier?.moq) || 0
    const asked = Math.round(Number(body.quantity)) || 0
    text = template({
      product: str(body.product, 160) || str(body.supplier?.product_title, 160) || 'the product in your listing',
      quantity: asked > 0 ? asked : Math.max(100, moq),
      link: /^https:\/\//.test(body.supplier?.listing_url || '') ? str(body.supplier.listing_url, 300) : '',
      listed: listedPrice(body.supplier),
    })
  }
  // A message the owner already wrote in Chinese is left alone. Templates can contain a Chinese product title and still need translating.
  const count = (re) => (text.match(re) || []).length
  const alreadyChinese = body.type === 'custom' && count(/[\u4e00-\u9fff]/g) > count(/[a-z]/gi)
  if (language === 'zh' && !alreadyChinese) {
    if (!(await useBudget(db, 'text_calls', 1, settings().maxTranslations))) throw new AppError(429, 'translation_limit', 'Today’s translation limit is reached. You can still write in English.')
    const spent = { ai: 0 }
    text = await toChinese(text, spent)
    await addCost(db, spent)
  }
  return json({ text, language })
})
