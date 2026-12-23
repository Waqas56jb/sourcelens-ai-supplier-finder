import { request as httpsRequest } from 'node:https'
import { lookup as dnsLookup } from 'node:dns'
import { BlockList, isIP } from 'node:net'
import { AppError, str } from './http.js'
import { readPage } from './page.js'
import { redraw, sha256 } from './picture.js'
import { COST, readShein, sheinProduct } from '../providers/apify-shein.js'

export const MAX_BYTES = 8 * 1024 * 1024
const tooBig = () => new AppError(413, 'image_too_large', 'The photo is larger than 8 MB. Please choose a smaller one.')
const MAX_PAGE = 4 * 1024 * 1024
const notPicture = () => new AppError(400, 'not_a_picture', 'That link opens a web page, not a picture.')
/** Many shops refuse other apps. The app does not work around that; a screenshot always works. */
const noPhoto = (host) => new AppError(400, 'no_page_photo', `${host} does not give its product photo to other apps. Take a screenshot of the product and upload it here, or right-click the photo, choose “Copy image address” and paste that link.`)
const notImage = () => new AppError(400, 'bad_image', 'That file is not a JPG, PNG or WebP photo.')

/** Works out the type from the file's first bytes; the name and declared type are not trusted. */
export function sniff(buf) {
  if (buf.length > 12) {
    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg'
    if (buf.readUInt32BE(0) === 0x89504e47) return 'png'
    if (buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') return 'webp'
  }
  throw notImage()
}

// Addresses a server must never be tricked into fetching (private networks, cloud metadata).
// Two lists, because the IPv6 rule for mapped addresses would otherwise match every IPv4 address.
const blocked4 = new BlockList(), blocked6 = new BlockList()
for (const [net, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 4], ['240.0.0.0', 4]]) blocked4.addSubnet(net, bits, 'ipv4')
for (const [net, bits] of [['::', 96], ['::ffff:0:0', 96], ['64:ff9b::', 96], ['2002::', 16], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8]]) blocked6.addSubnet(net, bits, 'ipv6')
export const isPublicAddress = (ip) => { const v = isIP(ip); return v === 4 ? !blocked4.check(ip, 'ipv4') : v === 6 && !blocked6.check(ip, 'ipv6') }

/** DNS lookup used for the real connection, so the checked address is the one connected to. */
function publicLookup(host, options, done) {
  dnsLookup(host, { all: true }, (err, list) => {
    if (err) return done(err)
    if (!list.length || list.some((a) => !isPublicAddress(a.address))) return done(new Error('blocked address'))
    options.all ? done(null, list) : done(null, list[0].address, list[0].family)
  })
}

/** page: a web page is accepted too, and returned as html. */
function download(url, timeout, page = false) {
  return new Promise((resolve, reject) => {
    const req = httpsRequest(url, { lookup: publicLookup, headers: { accept: page ? 'text/html,image/webp,image/jpeg,image/png' : 'image/webp,image/jpeg,image/png', 'user-agent': 'Mozilla/5.0 (compatible; SourceLens)' }, signal: AbortSignal.timeout(timeout) }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) { res.destroy(); return resolve({ redirect: res.headers.location }) }
      if (res.statusCode !== 200) { res.destroy(); return reject(new Error('status ' + res.statusCode)) }
      const html = /^(text\/html|application\/xhtml)/i.test(res.headers['content-type'] || '')
      if (html && !page) { res.destroy(); return reject(notPicture()) }
      const parts = []
      let size = 0
      res.on('data', (c) => { size += c.length; if (html && size > MAX_PAGE) { res.destroy(); resolve({ html: Buffer.concat(parts).toString('utf8') }) } else if (size > MAX_BYTES) { res.destroy(); reject(tooBig()) } else parts.push(c) })
      res.on('end', () => resolve(html ? { html: Buffer.concat(parts).toString('utf8') } : { buffer: Buffer.concat(parts) }))
      res.on('error', reject)
    })
    req.on('error', reject)
    req.end()
  })
}

/** Opens a public https link and follows redirects. on(url) may stop early by returning something. */
async function open(address, { timeout = 15000, page = false, on } = {}) {
  const fail = () => new AppError(400, 'bad_image_url', 'That link could not be opened. Please use a public https link or upload the photo.')
  let url
  try { url = new URL(address) } catch { throw fail() }
  try {
    for (let hop = 0; hop < 4; hop++) {
      const host = url.hostname.replace(/^\[|\]$/g, '')
      if (url.protocol !== 'https:' || url.username || (isIP(host) && !isPublicAddress(host))) throw fail()
      const early = on?.(url.href)
      if (early) return { early }
      const out = await download(url, timeout, page)
      if (!out.redirect) return { ...out, url: url.href }
      url = new URL(out.redirect, url)
    }
  } catch (err) {
    if (err instanceof AppError) throw err
    // The shop is there but did not let the app in: some refuse, others never answer.
    if (page && (/^status (401|403|405|429|5\d\d)$/.test(err.message) || /^(TimeoutError|AbortError)$/.test(err.name) || err.code === 'ECONNRESET')) throw noPhoto(url.hostname.replace(/^www\./, ''))
  }
  throw fail()
}

/** Downloads a picture from a public https link. */
export const fetchImage = async (address, timeout = 15000) => (await open(address, { timeout })).buffer

/**
 * The photo behind a link: a picture, or the product photo of a shop page.
 * source says where a page's photo came from: { url, site, image, title, price, currency, brand }.
 */
async function fromLink(address, spent) {
  const out = await open(address, { page: true, on: sheinProduct })
  if (out.buffer) return { buffer: out.buffer, source: null }
  const site = out.early ? 'SHEIN' : new URL(out.url).hostname.replace(/^www\./, '')
  let page
  if (out.early) {
    spent.data += COST
    page = await readShein(out.early)
    if (!page) throw new AppError(502, 'shein_unavailable', 'SHEIN did not show this product to the app this time. Try again in a minute, or take a screenshot of the product and upload it here.')
  } else page = readPage(out.html, out.url)
  if (!page.image) throw noPhoto(site)
  const buffer = await fetchImage(page.image).catch(() => { throw noPhoto(site) })
  return { buffer, source: { ...page, site, url: page.url || out.url || address } }
}

/**
 * Reads the photo from a multipart field called "image", or from image_url in a form or JSON body.
 * It is redrawn at 1600 pixels or less, which also removes location data.
 * image_url may also be a product page; source then says which one.
 * cropped is true when the person already cut the photo down to the product.
 * brand is the brand the person typed, when they look for genuine stock of a brand the photo may not show.
 */
export async function readImage(request, spent) {
  if (Number(request.headers.get('content-length')) > MAX_BYTES + 100000) throw tooBig()
  const type = request.headers.get('content-type') || ''
  let file = null, link = '', cropped = false, brand = ''
  try {
    if (type.includes('multipart/form-data')) {
      const form = await request.formData()
      file = form.get('image')
      link = form.get('image_url') || ''
      cropped = form.get('cropped') === '1'
      brand = str(form.get('brand'), 60)
    } else ({ image_url: link = '', brand = '' } = (await request.json()) || {})
  } catch {
    throw new AppError(400, 'bad_request', 'The photo did not arrive complete. Please try again.')
  }
  let buffer, source = null
  if (file && typeof file === 'object') {
    if (file.size > MAX_BYTES) throw tooBig()
    buffer = Buffer.from(await file.arrayBuffer())
  } else if (typeof link === 'string' && link) ({ buffer, source } = await fromLink(link.trim().replace(/^http:/i, 'https:'), spent))
  else throw new AppError(400, 'no_image', 'Please add a photo.')
  sniff(buffer)
  try {
    return { ...(await redraw(buffer, 1600)), hash: sha256(buffer), cropped, source, brand: str(brand, 60) || null }
  } catch {
    throw notImage()
  }
}
