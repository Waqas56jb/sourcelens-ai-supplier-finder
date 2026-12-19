import { settings } from './env.js'
import { AppError } from './http.js'
import { photoStore, must, useBudget, usageToday, withPhotoLinks } from './db.js'
import { readImage } from './image.js'
import { identify } from './vision.js'
import { findEarlier } from './cache.js'
import { normalise } from './normalise.js'
import { rank, highlights, isRelevant } from './rank.js'
import { searchLinks } from './links.js'
import { activeProviders } from '../providers/index.js'

/** With this many good photo matches on 1688, the paid keyword search there is skipped. */
const ENOUGH_PHOTO_MATCHES = 12

const NOTICES = {
  not_configured: 'No marketplace data source is connected yet, so here are direct searches for this product.',
  limit: 'Today’s search limit is reached. Here are direct searches for this product, and full results are back tomorrow.',
  failed: 'The marketplace data service is not answering right now. Here are direct searches for this product.',
  empty: 'No close matches came back for this photo. Try the direct searches below or a clearer photo.',
}

/** Everything the results page needs, for a new search and for one reopened from history. */
async function payload(db, search, suppliers, extra = {}) {
  const [row] = await withPhotoLinks(db, [search])
  const { status, ...rest } = row
  return {
    search: rest, results: suppliers, ...highlights(suppliers), links: searchLinks(search),
    source: status.source, notice: status.notice ? { code: status.notice, message: NOTICES[status.notice] } : null,
    sources: status.sources || [], unrelated: status.unrelated || 0, ...extra,
  }
}

export async function openSearch(db, id) {
  const row = must(await db.from('sourcelens_searches').select('*, sourcelens_results(supplier, position)').eq('id', id).maybeSingle())
  if (!row) throw new AppError(404, 'not_found', 'That search no longer exists.')
  const { sourcelens_results: results, ...search } = row
  return payload(db, search, results.sort((a, b) => a.position - b.position).map((r) => r.supplier))
}

/** Runs one provider call. A failing source never stops the others. */
async function call(db, provider, method, args, product) {
  const report = { marketplace: provider.marketplace, method: method === 'searchByImage' ? 'photo' : 'keywords', ok: true, count: 0 }
  try {
    await useBudget(db, 'provider_calls')
    const raw = await provider[method](...args)
    const found = raw.map((r) => normalise(r, product)).filter(Boolean)
    return { report: { ...report, count: found.length }, found }
  } catch (err) {
    console.error('provider:', provider.name, err.message)
    return { report: { ...report, ok: false, reason: `${provider.marketplace} ${err instanceof AppError ? 'could not be searched' : err.message}` }, found: [] }
  }
}

async function searchMarketplaces(db, providers, imageUrl, product) {
  const keywords = (p) => (p.lang === 'zh' ? product.keywords_zh : product.keywords_en)
  const byKeyword = (p) => call(db, p, 'searchByKeyword', [keywords(p), p.lang], product)
  const outcomes = (await Promise.all(providers.map(async (p) => {
    if (!p.searchByImage) return p.searchByKeyword ? [await byKeyword(p)] : []
    const photo = await call(db, p, 'searchByImage', [imageUrl], product)
    const good = photo.found.filter((s) => isRelevant(s, product)).length
    return p.searchByKeyword && good < ENOUGH_PHOTO_MATCHES ? [photo, await byKeyword(p)] : [photo]
  }))).flat()
  return { found: outcomes.flatMap((o) => o.found), reports: outcomes.map((o) => o.report) }
}

/**
 * The whole search. emit(stage) is called when a stage has really finished:
 * 'read' (photo checked and stored), 'detect', 'search', 'rank'.
 */
export async function runSearch(request, { db, user }, emit) {
  const s = settings()
  const image = await readImage(request)
  const earlier = await findEarlier(db, image.hash)
  if (earlier.full) {
    for (const stage of ['read', 'detect', 'search', 'rank']) emit(stage)
    return { ...(await openSearch(db, earlier.full.id)), cached: true, usage: await usageToday(db) }
  }

  const path = `${user.id}/${image.hash}.${image.ext}`
  const store = await photoStore(db)
  const { error } = await store.upload(path, image.buffer, { contentType: image.mime, upsert: true })
  if (error) {
    console.error('storage:', error.message)
    throw new AppError(502, 'storage_error', 'The photo could not be stored. Check that supabase/schema.sql was run and your account was added as the owner.')
  }
  emit('read')

  let product = earlier.product
  if (!product) {
    if (!(await useBudget(db, 'vision_calls', 1, s.maxVision))) throw new AppError(429, 'vision_limit', 'Today’s limit for reading new photos is reached. Searches in your history still open.')
    try {
      product = await identify(image)
    } catch (err) {
      // A call the AI service never carried out does not count against the day.
      if (['ai_not_configured', 'ai_unknown', 'ai_rejected', 'ai_busy', 'ai_no_credit', 'ai_unreachable', 'ai_error'].includes(err.code)) await useBudget(db, 'vision_calls', -1)
      throw err
    }
  }
  emit('detect', { product_name: product.product_name, category: product.category })

  const providers = activeProviders()
  let notice = null, found = [], reports = []
  if (!providers.length) notice = 'not_configured'
  else if (!(await useBudget(db, 'searches', 1, s.maxSearches))) notice = 'limit'
  else {
    const { data: link } = await store.createSignedUrl(path, 3600)
    if (link?.signedUrl) ({ found, reports } = await searchMarketplaces(db, providers, link.signedUrl, product))
    if (!reports.some((r) => r.ok)) {
      notice = 'failed'
      await useBudget(db, 'searches', -1)
    }
  }
  emit('search')

  const { suppliers, unrelated } = rank(found, product)
  if (!suppliers.length && !notice) notice = 'empty'
  const status = { source: suppliers.length ? 'live' : 'fallback', notice, sources: reports, unrelated }
  const search = must(await db.from('sourcelens_searches').insert({
    ...product, image_url: path, image_hash: image.hash, user_id: user.id, status,
    result_count: suppliers.length, lowest_price: highlights(suppliers).lowest_price,
  }).select().single())
  if (suppliers.length) {
    must(await db.from('sourcelens_results').insert(suppliers.map((supplier, position) => ({
      search_id: search.id, supplier, price_min: supplier.price_usd_min, price_max: supplier.price_usd_max, moq: supplier.moq, position,
    }))))
  }
  emit('rank')
  return payload(db, search, suppliers, { cached: false, usage: await usageToday(db) })
}
