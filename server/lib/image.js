import { createHash } from 'node:crypto'
import { request as httpsRequest } from 'node:https'
import { lookup as dnsLookup } from 'node:dns'
import { BlockList, isIP } from 'node:net'
import { AppError } from './http.js'

export const MAX_BYTES = 8 * 1024 * 1024
const tooBig = () => new AppError(413, 'image_too_large', 'The photo is larger than 8 MB. Please choose a smaller one.')
const notImage = () => new AppError(400, 'bad_image', 'That file is not a JPG, PNG or WebP photo.')

/** Works out the type from the file's first bytes; the name and declared type are not trusted. */
export function sniff(buf) {
  if (buf.length > 12) {
    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { mime: 'image/jpeg', ext: 'jpg' }
    if (buf.readUInt32BE(0) === 0x89504e47) return { mime: 'image/png', ext: 'png' }
    if (buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') return { mime: 'image/webp', ext: 'webp' }
  }
  throw notImage()
}

// Addresses a server must never be tricked into fetching (private networks, cloud metadata).
const blocked = new BlockList()
for (const [net, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 4], ['240.0.0.0', 4]]) blocked.addSubnet(net, bits, 'ipv4')
for (const [net, bits] of [['::', 96], ['::ffff:0:0', 96], ['64:ff9b::', 96], ['2002::', 16], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8]]) blocked.addSubnet(net, bits, 'ipv6')
export const isPublicAddress = (ip) => { const v = isIP(ip); return v !== 0 && !blocked.check(ip, v === 6 ? 'ipv6' : 'ipv4') }

/** DNS lookup used for the real connection, so the checked address is the one connected to. */
function publicLookup(host, options, done) {
  dnsLookup(host, { all: true }, (err, list) => {
    if (err) return done(err)
    if (!list.length || list.some((a) => !isPublicAddress(a.address))) return done(new Error('blocked address'))
    options.all ? done(null, list) : done(null, list[0].address, list[0].family)
  })
}

function download(url) {
  return new Promise((resolve, reject) => {
    const req = httpsRequest(url, { lookup: publicLookup, headers: { accept: 'image/*' }, signal: AbortSignal.timeout(15000) }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) { res.destroy(); return resolve({ redirect: res.headers.location }) }
      if (res.statusCode !== 200) { res.destroy(); return reject(new Error('status ' + res.statusCode)) }
      const parts = []
      let size = 0
      res.on('data', (c) => { size += c.length; if (size > MAX_BYTES) { res.destroy(); reject(tooBig()) } else parts.push(c) })
      res.on('end', () => resolve({ buffer: Buffer.concat(parts) }))
      res.on('error', reject)
    })
    req.on('error', reject)
    req.end()
  })
}

async function fetchImage(address) {
  const fail = () => new AppError(400, 'bad_image_url', 'That image link could not be opened. Please use a public https link or upload the photo.')
  let url
  try { url = new URL(address) } catch { throw fail() }
  try {
    for (let hop = 0; hop < 4; hop++) {
      const host = url.hostname.replace(/^\[|\]$/g, '')
      if (url.protocol !== 'https:' || url.username || (isIP(host) && !isPublicAddress(host))) throw fail()
      const out = await download(url)
      if (out.buffer) return out.buffer
      url = new URL(out.redirect, url)
    }
  } catch (err) {
    if (err instanceof AppError) throw err
  }
  throw fail()
}

/** Reads the photo from a multipart field called "image", or from image_url in a form or JSON body. */
export async function readImage(request) {
  if (Number(request.headers.get('content-length')) > MAX_BYTES + 100000) throw tooBig()
  const type = request.headers.get('content-type') || ''
  let file = null, link = ''
  try {
    if (type.includes('multipart/form-data')) {
      const form = await request.formData()
      file = form.get('image')
      link = form.get('image_url') || ''
    } else link = (await request.json())?.image_url || ''
  } catch {
    throw new AppError(400, 'bad_request', 'The photo did not arrive complete. Please try again.')
  }
  let buffer
  if (file && typeof file === 'object') {
    if (file.size > MAX_BYTES) throw tooBig()
    buffer = Buffer.from(await file.arrayBuffer())
  } else if (typeof link === 'string' && link) buffer = await fetchImage(link)
  else throw new AppError(400, 'no_image', 'Please add a photo.')
  return { buffer, ...sniff(buffer), hash: createHash('sha256').update(buffer).digest('hex') }
}
