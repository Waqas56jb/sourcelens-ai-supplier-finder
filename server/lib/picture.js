import { createHash } from 'node:crypto'
import sharp from 'sharp'

/** Everything that changes or measures a picture. */
const JPEG = { quality: 84 }
const flat = (buffer) => sharp(buffer, { failOn: 'none', limitInputPixels: 60e6 }).rotate().flatten({ background: '#fff' })

/** Redraws a picture as a JPEG no larger than size on its longest side. */
export async function redraw(buffer, size) {
  const { data, info } = await flat(buffer).resize(size, size, { fit: 'inside', withoutEnlargement: true }).jpeg(JPEG).toBuffer({ resolveWithObject: true })
  return { buffer: data, mime: 'image/jpeg', width: info.width, height: info.height }
}

/**
 * Cuts the picture down to the product. box holds x1, y1, x2, y2 in thousandths of the picture.
 * Returns null when the box is unusable or already covers nearly everything.
 */
export async function cropTo(image, box) {
  const edge = (v) => Math.max(0, Math.min(1000, Number(v) || 0))
  let [x1, y1, x2, y2] = [box?.x1, box?.y1, box?.x2, box?.y2].map(edge)
  if (x2 - x1 < 60 || y2 - y1 < 60) return null
  // A margin, because a box that is slightly too small would cut off handles, hems or straps.
  const mx = (x2 - x1) * 0.1, my = (y2 - y1) * 0.1
  x1 = edge(x1 - mx); x2 = edge(x2 + mx); y1 = edge(y1 - my); y2 = edge(y2 + my)
  if ((x2 - x1) * (y2 - y1) > 0.85e6) return null
  const left = Math.floor((x1 / 1000) * image.width), top = Math.floor((y1 / 1000) * image.height)
  const width = Math.min(image.width - left, Math.ceil(((x2 - x1) / 1000) * image.width)), height = Math.min(image.height - top, Math.ceil(((y2 - y1) / 1000) * image.height))
  if (width < 100 || height < 100) return null
  const { data, info } = await sharp(image.buffer).extract({ left, top, width, height }).jpeg(JPEG).toBuffer({ resolveWithObject: true })
  return { buffer: data, mime: 'image/jpeg', width: info.width, height: info.height }
}

// Digits drawn as bars, because a server has no fonts to write them with.
const BARS = { a: [6, 4, 14, 4], b: [17, 6, 4, 11], c: [17, 19, 4, 11], d: [6, 28, 14, 4], e: [5, 19, 4, 11], f: [5, 6, 4, 11], g: [6, 16, 14, 4] }
const DIGITS = ['abcdef', 'bc', 'abged', 'abgcd', 'fgbc', 'afgcd', 'afgedc', 'abc', 'abcdefg', 'abcdfg']
const badge = (n) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="26" height="36"><rect width="26" height="36"/>${[...DIGITS[n]].map((k) => { const [x, y, w, h] = BARS[k]; return `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#fff"/>` }).join('')}</svg>`)

/** A square picture with its number (1 to 9) in the top left corner. */
export const numbered = (buffer, n, size) => sharp(buffer).resize(size, size, { fit: 'contain', background: '#fff' })
  .composite([{ input: badge(n), left: 0, top: 0 }]).jpeg({ quality: 80 }).toBuffer()

/** A tiny copy of the picture's colours. Two listings that use the same photo have nearly equal prints. */
export const fingerprint = (buffer) => sharp(buffer).resize(12, 12, { fit: 'fill' }).raw().toBuffer()
export function samePicture(a, b) {
  let sum = 0
  for (let i = 0; i < a.length; i++) sum += Math.abs(a[i] - b[i])
  return sum / a.length < 4
}

const FINE = [64, 80]
/** A larger, grey fingerprint, for telling whether two files are the very same photograph. */
export const photoPrint = (buffer) => sharp(buffer, { failOn: 'none', limitInputPixels: 60e6 }).resize(...FINE, { fit: 'fill' }).flatten({ background: '#fff' }).greyscale().raw().toBuffer()
/** True for the same photograph in another size or compression; another photo of the same product stays below. */
export function samePhotograph(a, b) {
  const mean = (v) => v.reduce((sum, x) => sum + x, 0) / v.length
  const ma = mean(a), mb = mean(b)
  let ab = 0, aa = 0, bb = 0
  for (let i = 0; i < a.length; i++) { const x = a[i] - ma, y = b[i] - mb; ab += x * y; aa += x * x; bb += y * y }
  return aa > 0 && bb > 0 && ab / Math.sqrt(aa * bb) > 0.99
}

export const sha256 = (buffer) => createHash('sha256').update(buffer).digest('hex')
