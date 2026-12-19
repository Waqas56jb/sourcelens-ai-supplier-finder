// Samples an even dot grid over the world's land and writes public/globe.bin
// as Int16 pairs: latitude * 100, longitude * 100.
import fs from 'node:fs'
import { createRequire } from 'node:module'
import { feature } from 'topojson-client'
import { geoContains } from 'd3-geo'

const world = createRequire(import.meta.url)('world-atlas/land-110m.json')
const land = feature(world, world.objects.land)
const TOTAL = 46000
const golden = Math.PI * (3 - Math.sqrt(5))
const out = []
for (let i = 0; i < TOTAL; i++) {
  const lat = (Math.asin(1 - (2 * (i + 0.5)) / TOTAL) * 180) / Math.PI
  if (lat < -58) continue
  const lon = ((((i * golden * 180) / Math.PI) % 360) + 360) % 360 - 180
  if (geoContains(land, [lon, lat])) out.push(Math.round(lat * 100), Math.round(lon * 100))
}
fs.writeFileSync('public/globe.bin', Buffer.from(new Int16Array(out).buffer))
console.log(out.length / 2, 'land points')
