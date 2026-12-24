import { settings } from './env.js'
import { AppError } from './http.js'
import { addCost, photoStore, must, useBudget, usageToday, withPhotoLinks } from './db.js'
import { readImage } from './image.js'
import { cropTo } from './picture.js'
import { identify } from './vision.js'
import { compare } from './visual.js'
import { findEarlier, VERSION } from './cache.js'
import { normalise } from './normalise.js'
import { arrange, candidates, companyOf, highlights, leads, markPrices } from './rank.js'
import { searchLinks } from './links.js'
import { activeProviders } from '../providers/index.js'
import { europeCost, europeFactories, europeReady } from '../providers/apify-europages.js'
import { findOnWeb, WEB_VERSION } from './websearch.js'
import { RETAIL } from '../../src/shared/role.js'
import { BULKY } from '../../src/shared/landed.js'

/** A photo source that has not answered after this time gets help from the next one for that marketplace. */
const SLOW = 25000
const STAGES = ['read', 'detect', 'search', 'compare']

const NOTICES = {
  not_configured: 'No marketplace data source is connected yet, so here are direct searches for this product.',
  limit: 'The daily search limit set for this app is reached. Here are direct searches for this product.',
  data_credit: 'The credit of the marketplace data service (Apify) is finished, so listings could not be loaded. Add credit to the Apify account and search again. Until then, here are direct searches for this product.',
  ai_credit: 'The credit of the AI service (OpenAI) is finished, so these listings were not compared with your photo. Add credit and search again.',
  unchecked: 'The listings could not be compared with your photo this time. Please search again in a few minutes.',
  failed: 'The marketplace data service is not answering right now. Here are direct searches for this product.',
  empty: 'No close matches came back for this photo. Try a tighter crop, a clearer photo or the direct searches below.',
}

/** How the results page estimates the price delivered to the buyer's country (see src/shared/landed.js). */
const shippingRules = () => { const s = settings(); return { country: s.shipTo, rate_usd_kg: s.shipRateUsdKg, min_kg: s.shipMinKg, vat: s.importVat, cny_usd: s.cnyUsd, usd_eur: s.usdEur } }

/** Reseller marketplaces (AliExpress, DHgate) that are switched off. Searches stored before that are shown without them. */
const offMarketplaces = () => new Set(RETAIL.filter((m) => !activeProviders().some((p) => p.marketplace === m)))

/** Everything the results page needs, for a new search and for one reopened from history. */
async function payload(db, search, stored, extra = {}) {
  const [row] = await withPhotoLinks(db, [search])
  const { status, ...rest } = row
  const off = offMarketplaces()
  const suppliers = markPrices(stored.filter((s) => !off.has(s.marketplace)))
  return {
    search: rest, results: suppliers, ...highlights(suppliers), links: searchLinks(search).filter((l) => !off.has(l.marketplace)),
    source: status.source, notice: status.notice ? { code: status.notice, message: NOTICES[status.notice] } : null,
    sources: (status.sources || []).filter((x) => !off.has(x.marketplace)), leads: status.leads || [], europe: status.europe || null, web: status.web || null, shipping: shippingRules(), unrelated: status.unrelated || 0, compared: status.version >= 2 && !['ai_credit', 'unchecked'].includes(status.notice), ...extra,
  }
}

export async function openSearch(db, id) {
  const row = must(await db.from('sourcelens_searches').select('*, sourcelens_results(supplier, position)').eq('id', id).maybeSingle())
  if (!row) throw new AppError(404, 'not_found', 'That search no longer exists.')
  const { sourcelens_results: results, ...search } = row
  return payload(db, search, results.sort((a, b) => a.position - b.position).map((r) => r.supplier))
}

/** Runs one provider call. A failing source never stops the others. */
async function call(db, provider, method, input, product, spent) {
  const report = { marketplace: provider.marketplace, name: provider.name, method, ok: true, count: 0 }
  try {
    await useBudget(db, 'provider_calls')
    const raw = await (method === 'photo' ? provider.searchByImage(input) : provider.searchByKeyword(input, provider.lang))
    spent.data += provider.cost[method](raw.length)
    const found = raw.map((r) => normalise(r, product)).filter(Boolean)
    return { report: { ...report, count: found.length }, found }
  } catch (err) {
    console.error('provider:', provider.name, err.message)
    return { report: { ...report, ok: false, code: err.code || 'failed', reason: `${provider.marketplace} ${err instanceof AppError ? 'could not be searched' : err.message}` }, found: [] }
  }
}

/** Photo search on one marketplace: the next source starts when one fails, finds nothing or is slow. The first with results wins. */
function photoSearch(sources, run) {
  if (!sources.length) return { found: [], reports: [] }
  return new Promise((done) => {
    const reports = []
    let next = 0, running = 0, over = false, timer
    const finish = (found) => { over = true; clearTimeout(timer); done({ found, reports }) }
    const start = () => {
      if (over || next >= sources.length) return
      const source = sources[next++]
      running++
      clearTimeout(timer)
      timer = setTimeout(start, SLOW)
      run(source).then(({ report, found }) => {
        running--
        if (over) return
        reports.push(report)
        if (found.length) finish(found)
        else if (next < sources.length) start()
        else if (!running) finish([])
      })
    }
    start()
  })
}

/**
 * Photo search is the core. Keywords only add candidates on marketplaces without a photo search,
 * or stand in when every photo source of a marketplace failed. For furniture, vehicles and machines a photo search
 * mostly finds parts and other goods, and buyers look for makers of the same type, so keywords always run for them
 * and their hits are kept as "same type" (_via 'type') even when the design differs.
 */
async function searchMarketplaces(db, providers, imageUrl, product, spent) {
  const run = (method, input) => (p) => call(db, p, method, input(p), product, spent)
  const byPhoto = run('photo', () => imageUrl), byKeyword = run('keywords', (p) => (p.lang === 'zh' ? product.keywords_zh : product.keywords_en))
  const outcomes = await Promise.all([...new Set(providers.map((p) => p.marketplace))].map(async (marketplace) => {
    const sources = providers.filter((p) => p.marketplace === marketplace), words = sources.find((p) => p.searchByKeyword)
    const photo = await photoSearch(sources.filter((p) => p.searchByImage), byPhoto)
    const out_of_credit = photo.reports.some((r) => r.code === 'no_credit')
    const bulky = BULKY.has(product.category)
    if ((photo.found.length && !bulky) || !words || out_of_credit) return photo
    const { report, found } = await byKeyword(words)
    return { found: [...photo.found, ...(bulky ? found.map((x) => ({ ...x, _via: 'type' })) : found)], reports: [...photo.reports, report] }
  }))
  return { found: outcomes.flatMap((o) => o.found), reports: outcomes.flatMap((o) => o.reports) }
}

/**
 * Who uses the label on this product in their own 1688 listings? That is a good lead to its maker. Only for small
 * shop labels: a search for a famous brand would mostly return copies. A failure here changes nothing else.
 */
async function searchLabel(db, providers, product, spent) {
  const { brand, brand_known } = product.attributes
  const provider = providers.find((p) => p.lang === 'zh' && p.searchByKeyword)
  if (!brand || brand_known !== false || !provider) return []
  const { found } = await call(db, { ...provider, searchByKeyword: () => provider.searchByKeyword(`${brand} ${product.attributes.nouns_zh[0] || ''}`.trim()) }, 'keywords', null, product, spent)
  return found.map((x) => ({ ...x, _via: 'label' }))
}

/**
 * Manufacturers in Europe for the Europe tab. They come from a company directory, not from the photo, so they are
 * kept apart from the marketplace results. A failure only leaves the tab with its reason.
 */
async function searchEurope(db, product, spent) {
  if (!europeReady()) return null
  try {
    await useBudget(db, 'provider_calls')
    const { factories, query, collected } = await europeFactories(product)
    spent.data += europeCost(collected)
    return { ok: true, query, factories }
  } catch (err) {
    console.error('provider: europages', err.message)
    return { ok: false, factories: [], code: err.code || 'failed', reason: `Europages ${err.message}` }
  }
}

/** Suppliers beyond the marketplaces, found on the web. A failure only leaves the Web tab with its reason. */
async function searchWeb(db, product, spent) {
  if (!settings().webSearches) return null
  try {
    await useBudget(db, 'provider_calls')
    const { companies, query, stock, luxury } = await findOnWeb(product, spent)
    return { ok: true, query, companies, stock, luxury }
  } catch (err) {
    console.error('web search:', err.message)
    return { ok: false, companies: [], code: err.code || 'failed', reason: `The web search ${err.message}` }
  }
}

/**
 * A stored search whose Web tab comes from an older version of the web search gets a new one, so the same photo
 * does not have to be searched on the marketplaces again. Only the Web tab changes.
 */
async function refreshWeb(db, row, spent) {
  if (!settings().webSearches || (row.status?.web_version || 1) >= WEB_VERSION) return
  const web = await searchWeb(db, row, spent)
  if (!web?.ok) return
  must(await db.from('sourcelens_searches').update({ status: { ...row.status, web, web_version: WEB_VERSION } }).eq('id', row.id).select('id'))
}

/** How many other products of this owner each of these suppliers was already the same match for. */
async function earlierMatches(db, hash, name, suppliers) {
  const names = [...new Set(suppliers.filter((s) => s.match === 'same' && s.supplier_name).map((s) => s.supplier_name))].slice(0, 40)
  if (!names.length) return new Map()
  const { data, error } = await db.from('sourcelens_results').select('supplier, sourcelens_searches!inner(product_name, image_hash)')
    .eq('supplier->>match', 'same').in('supplier->>supplier_name', names).neq('sourcelens_searches.image_hash', hash).limit(500)
  if (error) { console.error('earlier matches:', error.message); return new Map() }
  const products = new Map()
  for (const { supplier, sourcelens_searches: search } of data) {
    if (search.product_name === name) continue
    const company = companyOf(supplier)
    products.set(company, (products.get(company) || new Set()).add(search.product_name))
  }
  return new Map([...products].map(([company, set]) => [company, set.size]))
}

/**
 * The whole search. emit(stage) is called when a stage has really finished:
 * 'read' (photo checked and stored), 'detect', 'search', 'compare'.
 */
export async function runSearch(request, { db, user, main }, emit) {
  const s = settings(), started = Date.now(), spent = { ai: 0, data: 0 }
  const image = await readImage(request, spent)
  const earlier = await findEarlier(db, image.hash, image.source, image.brand)
  if (earlier.full) {
    emit('read', { image: image.source?.image })
    emit('detect', { product_name: earlier.full.product_name, category: earlier.full.category })
    await refreshWeb(db, earlier.full, spent)
    await addCost(db, spent)
    for (const stage of STAGES.slice(2)) emit(stage)
    return { ...(await openSearch(db, earlier.full.id)), cached: true, usage: await usageToday(db, main) }
  }

  const path = `${user.id}/${image.hash}.jpg`
  const store = await photoStore(db)
  const keep = async (name, buffer) => {
    const { error } = await store.upload(name, buffer, { contentType: 'image/jpeg', upsert: true })
    if (!error) return
    console.error('storage:', error.message)
    throw new AppError(502, 'storage_error', 'The photo could not be stored. Check that supabase/schema.sql was run and your account was added as the owner.')
  }
  await keep(path, image.buffer)
  emit('read', { image: image.source?.image })

  try {
    let product = earlier.product
    if (!product) {
      if (!(await useBudget(db, 'vision_calls', 1, s.maxVision))) throw new AppError(429, 'vision_limit', 'The daily limit for reading new photos set for this app is reached. Searches in your history still open.')
      try {
        product = await identify(image, spent, image.source)
      } catch (err) {
        // A call the AI service never carried out is not counted.
        if (['ai_not_configured', 'ai_unknown', 'ai_rejected', 'ai_busy', 'ai_no_credit', 'ai_unreachable', 'ai_error'].includes(err.code)) await useBudget(db, 'vision_calls', -1)
        throw err
      }
    }
    product.attributes.source = image.source
    // A brand the person typed counts as seen: the Web tab then looks for that brand's channels and branded stock.
    if (image.brand) Object.assign(product.attributes, { is_branded: true, brand: image.brand, brand_known: true, brand_given: image.brand })
    emit('detect', { product_name: product.product_name, category: product.category })

    // Marketplaces get only the product, unless the person already cropped the photo.
    const cut = image.cropped ? null : await cropTo(image, product.attributes.box)
    const photo = cut || image, photoPath = cut ? path.replace('.jpg', '-product.jpg') : path
    const providers = activeProviders()
    let notice = null, found = [], reports = [], europe = null, web = null
    if (!providers.length) notice = 'not_configured'
    else if (!(await useBudget(db, 'searches', 1, s.maxSearches))) notice = 'limit'
    else {
      if (cut) await keep(photoPath, cut.buffer)
      const { data: link } = await store.createSignedUrl(photoPath, 3600)
      if (link?.signedUrl) {
        const label = searchLabel(db, providers, product, spent), abroad = searchEurope(db, product, spent), online = searchWeb(db, product, spent)
        ;({ found, reports } = await searchMarketplaces(db, providers, link.signedUrl, product, spent))
        found.push(...await label)
        europe = await abroad
        web = await online
      }
      if (!reports.some((r) => r.ok)) {
        notice = reports.some((r) => r.code === 'no_credit') ? 'data_credit' : 'failed'
        await useBudget(db, 'searches', -1)
      }
    }
    emit('search', { count: found.length })

    const { kept, unrelated } = candidates(found, product)
    const check = kept.length ? await compare(db, { photo, hash: image.hash, product, suppliers: kept, spent }) : { checked: 0, calls: 0 }
    if (check.calls) await useBudget(db, 'vision_calls', check.calls)
    if (kept.length && !check.checked) notice = check.no_credit ? 'ai_credit' : 'unchecked'
    // Without any comparison the listings are shown as they came, marked as not compared.
    const suppliers = arrange(check.checked ? kept : kept.map((x) => ({ ...x, _via: 'image' })), product)
    const marks = highlights(suppliers)
    if (!suppliers.length && !notice) notice = 'empty'

    const earlier_matches = check.checked ? await earlierMatches(db, image.hash, product.product_name, suppliers) : new Map()
    const status = {
      version: VERSION, source: suppliers.length ? 'live' : 'fallback', notice, sources: reports, unrelated,
      collected: found.length, compared: check.checked, counts: marks.counts, cropped: Boolean(cut || image.cropped),
      leads: check.checked ? leads(suppliers, product.attributes, earlier_matches) : [], earlier_matches: Object.fromEntries(earlier_matches), europe, web, web_version: WEB_VERSION,
      cost: spent, seconds: Math.round((Date.now() - started) / 100) / 10,
    }
    const search = must(await db.from('sourcelens_searches').insert({
      ...product, image_url: path, image_hash: image.hash, user_id: user.id, status,
      result_count: check.checked ? marks.counts.shown_suppliers : suppliers.length, lowest_price: marks.lowest_price,
    }).select().single())
    if (suppliers.length) {
      must(await db.from('sourcelens_results').insert(suppliers.map((supplier, position) => ({
        search_id: search.id, supplier, price_min: supplier.price_usd_min, price_max: supplier.price_usd_max, moq: supplier.moq, position,
      }))))
    }
    emit('compare')
    await addCost(db, spent)
    spent.ai = spent.data = 0
    return await payload(db, search, suppliers, { cached: false, usage: await usageToday(db, main) })
  } catch (err) {
    await addCost(db, spent).catch(() => {}) // money spent before a failure still counts
    throw err
  }
}
