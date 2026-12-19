// Clay product models, built from primitives to match the app's product renders.
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

const clay = (color, roughness = 0.5, extra = {}) =>
  new THREE.MeshPhysicalMaterial({ color, roughness, clearcoat: 0.25, clearcoatRoughness: 0.5, ...extra })

export const mats = () => ({
  orange: clay('#e25c00'),
  black: clay('#1b1b1d', 0.45),
  cream: clay('#dccfbd', 0.6),
  gold: clay('#c08a3e', 0.35, { metalness: 0.55 }),
  kraft: clay('#c09a6b', 0.8, { clearcoat: 0 }),
  amber: clay('#e8871e', 0.18, { clearcoat: 1 }),
  white: clay('#ffffff', 0.5),
  coffee: clay('#2b1a12', 0.3),
})

function part(group, geo, mat, pos = [0, 0, 0], rot = [0, 0, 0], scale) {
  const m = new THREE.Mesh(geo, mat)
  m.position.set(...pos)
  m.rotation.set(...rot)
  if (scale) m.scale.set(...scale)
  m.castShadow = m.receiveShadow = true
  group.add(m)
  return m
}
const box = (w, h, d, r = 0.08) => new RoundedBoxGeometry(w, h, d, 5, r)
const cyl = (a, b, h, open = false) => new THREE.CylinderGeometry(a, b, h, 64, 1, open)
const torus = (r, t, arc = Math.PI * 2) => new THREE.TorusGeometry(r, t, 20, 72, arc)
const H = Math.PI / 2

// Every model stands on y = 0 and is roughly two units tall.
const BUILD = {
  bag(g, m) {
    part(g, box(1.9, 1.05, 0.82, 0.13), m.orange, [0, 0.54, 0])
    part(g, box(1.96, 0.66, 0.9, 0.15), m.black, [0, 1.02, 0])
    part(g, torus(0.44, 0.06, Math.PI), m.black, [0, 1.33, 0], [0, 0, 0], [1, 1.15, 1])
    part(g, cyl(0.1, 0.1, 0.09), m.gold, [0, 0.74, 0.46], [H, 0, 0])
    part(g, new THREE.SphereGeometry(0.07, 24, 16), m.gold, [-0.44, 1.33, 0])
    part(g, new THREE.SphereGeometry(0.07, 24, 16), m.gold, [0.44, 1.33, 0])
  },
  headphones(g, m) {
    part(g, torus(0.84, 0.085, Math.PI), m.black, [0, 0.98, 0])
    part(g, torus(0.82, 0.07, Math.PI * 0.5), m.cream, [0, 0.93, 0], [0, 0, Math.PI * 0.25])
    for (const s of [-1, 1]) {
      part(g, cyl(0.46, 0.46, 0.24), m.orange, [s * 0.88, 0.56, 0], [0, 0, H])
      part(g, torus(0.35, 0.13), m.cream, [s * 0.7, 0.56, 0], [0, H, 0])
      part(g, cyl(0.27, 0.27, 0.06), m.black, [s * 1.02, 0.56, 0], [0, 0, H])
      part(g, box(0.1, 0.34, 0.16, 0.04), m.black, [s * 0.85, 0.96, 0])
    }
  },
  perfume(g, m) {
    part(g, box(1.16, 1.28, 0.54, 0.16), m.amber, [0, 0.65, 0])
    part(g, box(0.62, 0.46, 0.04, 0.02), m.cream, [0, 0.6, 0.275])
    part(g, cyl(0.19, 0.19, 0.18), m.gold, [0, 1.36, 0])
    part(g, box(0.5, 0.48, 0.42, 0.06), m.black, [0, 1.68, 0])
  },
  lamp(g, m) {
    part(g, cyl(0.46, 0.5, 0.13), m.black, [0, 0.065, 0])
    part(g, cyl(0.04, 0.04, 1.3), m.gold, [0, 0.75, 0])
    const shade = m.orange.clone()
    shade.side = THREE.DoubleSide
    part(g, cyl(0.42, 0.88, 0.84, true), shade, [0, 1.6, 0])
    part(g, new THREE.SphereGeometry(0.17, 24, 16), m.white, [0, 1.42, 0])
  },
  mug(g, m) {
    const p = [[0, 0], [0.6, 0], [0.68, 0.06], [0.72, 0.2], [0.74, 1.4], [0.7, 1.45], [0.65, 1.4], [0.63, 0.2], [0, 0.16]]
    part(g, new THREE.LatheGeometry(p.map((a) => new THREE.Vector2(...a)), 72), m.cream)
    part(g, cyl(0.752, 0.742, 0.42, true), m.orange, [0, 0.6, 0])
    part(g, torus(0.36, 0.095, Math.PI * 1.16), m.cream, [0.74, 0.75, 0], [0, 0, -H - 0.25])
    part(g, cyl(0.65, 0.65, 0.02), m.coffee, [0, 1.24, 0])
  },
  speaker(g, m) {
    part(g, box(1.22, 1.96, 0.98, 0.14), m.black, [0, 0.98, 0])
    for (const [y, r] of [[0.66, 0.36], [1.42, 0.22]]) {
      part(g, torus(r, 0.07), m.orange, [0, y, 0.5])
      part(g, cyl(r, r * 0.5, 0.08), m.cream, [0, y, 0.48], [H, 0, 0])
      part(g, new THREE.SphereGeometry(r * 0.42, 24, 16), m.black, [0, y, 0.5])
    }
  },
}

export function product(id, m) {
  const g = new THREE.Group()
  BUILD[id](g, m)
  return g
}

export function props(m) {
  const g = new THREE.Group()
  const podium = new THREE.Group()
  part(podium, cyl(1.95, 1.95, 0.3), m.black, [0, 0.15, 0])
  part(podium, cyl(1.5, 1.5, 0.24), m.cream, [0, 0.42, 0])

  const parcel = new THREE.Group()
  part(parcel, box(1.5, 1.2, 1.3, 0.04), m.kraft, [0, 0.6, 0])
  part(parcel, box(0.2, 1.215, 1.315, 0.02), m.black, [0, 0.6, 0])
  parcel.position.set(-2.35, 0, -1.15)
  parcel.rotation.y = 0.45

  const ball = new THREE.Group()
  part(ball, new THREE.SphereGeometry(0.42, 48, 32), m.cream, [-2.5, 0.42, 1.0])
  part(ball, new THREE.SphereGeometry(0.22, 48, 32), m.black, [2.3, 0.22, 1.2])

  const lens = new THREE.Group()
  part(lens, torus(0.74, 0.12), m.black)
  part(lens, cyl(0.1, 0.1, 0.2), m.orange, [0, -0.94, 0])
  part(lens, cyl(0.115, 0.135, 1.05), m.cream, [0, -1.54, 0])
  const glass = new THREE.Mesh(
    new THREE.SphereGeometry(0.66, 48, 24),
    new THREE.MeshPhysicalMaterial({ color: '#fff', transparent: true, opacity: 0.16, roughness: 0.02, clearcoat: 1, depthWrite: false }),
  )
  glass.scale.z = 0.16
  lens.add(glass)
  lens.rotation.z = -0.62

  const ring = new THREE.Group()
  part(ring, torus(0.34, 0.13), m.cream)

  const star = new THREE.Group()
  const s = new THREE.Shape()
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI) / 5 + H
    const r = i % 2 ? 0.17 : 0.36
    s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r)
  }
  part(star, new THREE.ExtrudeGeometry(s, { depth: 0.1, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 5 }), m.gold)

  g.add(podium, parcel, ball, lens, ring, star)
  return { group: g, podium, parcel, ball, lens, ring, star }
}
