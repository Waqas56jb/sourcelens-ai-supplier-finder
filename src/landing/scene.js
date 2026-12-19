// One WebGL scene, two states: a clay product on a podium (progress 0)
// that scans away into particles and settles as a globe of factory cities (progress 1).
import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { MeshSurfaceSampler } from 'three/addons/math/MeshSurfaceSampler.js'
import { mats, product, props } from './models.js'

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t) }
const onSphere = (lat, lon, r = 1) => {
  const a = THREE.MathUtils.degToRad(lat), o = THREE.MathUtils.degToRad(lon)
  return new THREE.Vector3(Math.cos(a) * Math.sin(o) * r, Math.sin(a) * r, Math.cos(a) * Math.cos(o) * r)
}

const DEST = [[51.9, 4.5], [34, -118.2], [25.2, 55.3], [-33.9, 151.2], [1.3, 103.8], [19.1, 72.9], [35.4, 139.6]]
const SCAN_END = 0.3 // share of progress in which the scan line passes over the product

const VERT = /* glsl */ `
attribute vec3 aTo; attribute vec3 aColFrom; attribute vec3 aColTo; attribute vec3 aRand;
uniform float uP, uTime, uSize, uScale, uTop, uBottom, uGlobeSize; uniform mat4 uProduct, uGlobe; uniform vec3 uCentre;
varying vec3 vCol; varying float vA;
void main(){
  vec3 a=(uProduct*vec4(position,1.)).xyz;
  vec3 b=(uGlobe*vec4(aTo,1.)).xyz;
  float yn=clamp((a.y-uBottom)/(uTop-uBottom),0.,1.);
  float start=(1.-yn)*${SCAN_END.toFixed(2)};
  float t=clamp((uP-start-aRand.x*.08)/.56,0.,1.);
  float e=t*t*t*(t*(t*6.-15.)+10.);
  float w=sin(3.14159*t);
  vec3 p=mix(a,b,e);
  float ang=w*(1.6+aRand.y*1.4);
  vec3 swirl=vec3(cos(ang+aRand.z*6.28),sin(ang*1.3+aRand.x*6.28),sin(ang+aRand.y*6.28));
  p+=swirl*w*(.35+aRand.z*1.1);
  p+=w*.12*vec3(sin(uTime+aRand.x*20.),cos(uTime*.9+aRand.y*20.),sin(uTime*.7+aRand.z*20.));
  vec3 n=normalize(b-uCentre), v=normalize(cameraPosition-uCentre);
  float face=smoothstep(.0,.42,dot(n,v));
  vA=step(start,uP-.0005)*mix(1.,face,e);
  vCol=mix(aColFrom,aColTo,smoothstep(.35,.95,t));
  vec4 mv=viewMatrix*vec4(p,1.);
  gl_Position=projectionMatrix*mv;
  gl_PointSize=uSize*mix(1.15,uGlobeSize,e)*(.8+.5*aRand.x)*uScale/-mv.z;
}`
const FRAG = /* glsl */ `
varying vec3 vCol; varying float vA;
void main(){
  float d=length(gl_PointCoord-.5);
  float a=(1.-smoothstep(.38,.5,d))*vA;
  if(a<.02) discard;
  gl_FragColor=vec4(vCol,a);
  #include <colorspace_fragment>
}`

export async function createScene({ canvas, panel, cities, label, reduced, freeSpace }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' })
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  renderer.toneMapping = THREE.NoToneMapping
  renderer.localClippingEnabled = true

  const scene = new THREE.Scene()
  const pm = new THREE.PMREMGenerator(renderer)
  scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture
  scene.environmentIntensity = 0.5
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 60)

  const sun = new THREE.DirectionalLight('#fff3e6', 2.1)
  sun.position.set(4.5, 7.5, 5.5)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.radius = 6
  Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 1, far: 24 })
  scene.add(sun, new THREE.HemisphereLight('#fff', '#ff9a68', 0.6))

  /* ---------- product state ---------- */
  const stage = new THREE.Group()
  scene.add(stage)
  sun.target = stage
  const P = props(mats())
  stage.add(P.group)
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShadowMaterial({ color: '#7a2400', opacity: 0.3 }))
  floor.rotation.x = -Math.PI / 2
  floor.receiveShadow = true
  stage.add(floor)

  const archShape = new THREE.Shape()
  archShape.moveTo(-2, 0); archShape.lineTo(-2, 3.1); archShape.absarc(0, 3.1, 2, Math.PI, 0, true); archShape.lineTo(2, 0)
  const arch = new THREE.Mesh(new THREE.ShapeGeometry(archShape, 48), new THREE.MeshBasicMaterial({ color: '#ffd9c2', transparent: true, opacity: 0.3 }))
  arch.position.set(0.2, 0, -2.6)
  stage.add(arch)

  const clip = new THREE.Plane(new THREE.Vector3(0, -1, 0), 100)
  const productMats = mats()
  Object.values(productMats).forEach((m) => { m.clippingPlanes = [clip]; m.clipShadows = true })
  const holder = new THREE.Group()
  holder.position.y = 0.54
  holder.scale.setScalar(1.18)
  stage.add(holder)

  // The scan bar that rides the clipping plane.
  const bar = new THREE.Mesh(
    new THREE.TorusGeometry(1.5, 0.018, 8, 96),
    new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0 }),
  )
  bar.rotation.x = Math.PI / 2
  scene.add(bar)

  /* ---------- globe state ---------- */
  const raw = new Int16Array(await (await fetch('globe.bin')).arrayBuffer())
  const N = raw.length / 2
  const to = new Float32Array(N * 3), colTo = new Float32Array(N * 3), rand = new Float32Array(N * 3)
  const hub = onSphere(28, 115)
  const cLand = new THREE.Color('#a59b8e'), cHot = new THREE.Color('#ff6a26'), tmp = new THREE.Color()
  const order = [...Array(N).keys()].sort(() => Math.random() - 0.5)
  order.forEach((src, i) => {
    const v = onSphere(raw[src * 2] / 100, raw[src * 2 + 1] / 100)
    v.toArray(to, i * 3)
    tmp.copy(cLand).lerp(cHot, 1 - smooth(0.16, 0.3, v.distanceTo(hub)))
    tmp.toArray(colTo, i * 3)
    rand.set([Math.random(), Math.random(), Math.random()], i * 3)
  })
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3))
  geo.setAttribute('aColFrom', new THREE.BufferAttribute(new Float32Array(N * 3), 3))
  geo.setAttribute('aTo', new THREE.BufferAttribute(to, 3))
  geo.setAttribute('aColTo', new THREE.BufferAttribute(colTo, 3))
  geo.setAttribute('aRand', new THREE.BufferAttribute(rand, 3))
  const U = {
    uP: { value: 0 }, uTime: { value: 0 }, uSize: { value: 0.034 }, uScale: { value: 1 }, uTop: { value: 1 }, uBottom: { value: 0 },
    uGlobeSize: { value: 1 }, uProduct: { value: new THREE.Matrix4() }, uGlobe: { value: new THREE.Matrix4() }, uCentre: { value: new THREE.Vector3() },
  }
  const points = new THREE.Points(geo, new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: U, transparent: true, depthWrite: false }))
  points.frustumCulled = false
  scene.add(points)

  const globe = new THREE.Group()
  scene.add(globe)
  const rim = new THREE.Mesh(
    new THREE.SphereGeometry(1, 64, 48),
    new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { uA: { value: 0 } },
      vertexShader: 'varying float f; void main(){ vec3 n=normalize(normalMatrix*normal); vec4 mv=modelViewMatrix*vec4(position,1.); f=1.-abs(dot(n,normalize(-mv.xyz))); gl_Position=projectionMatrix*mv; }',
      fragmentShader: 'varying float f; uniform float uA; void main(){ vec3 c=mix(vec3(.17,.16,.17),vec3(1.,.42,.15),pow(f,4.)); gl_FragColor=vec4(c,(.35+pow(f,3.)*.5)*uA); }',
    }),
  )
  rim.scale.setScalar(0.992)
  rim.renderOrder = -1
  globe.add(rim)

  const pinMat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0 })
  const pins = cities.map((c) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.0075, 16, 12), pinMat)
    m.position.copy(onSphere(c.lat, c.lon, 1.006))
    globe.add(m)
    return m
  })
  const pulse = new THREE.Mesh(
    new THREE.RingGeometry(0.8, 1, 48),
    new THREE.MeshBasicMaterial({ color: '#ff6a26', transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }),
  )
  globe.add(pulse)

  const arcMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uT: { value: 0 }, uA: { value: 0 } },
    vertexShader: 'attribute float aSeed; varying vec2 vUv; varying float vS; varying float vF; void main(){ vUv=uv; vS=aSeed; vec4 w=modelMatrix*vec4(position,1.); vec3 c=(modelMatrix*vec4(0.,0.,0.,1.)).xyz; vF=smoothstep(-.15,.2,dot(normalize(w.xyz-c),normalize(cameraPosition-c))); gl_Position=projectionMatrix*viewMatrix*w; }',
    fragmentShader: 'varying vec2 vUv; varying float vS; varying float vF; uniform float uT; uniform float uA; void main(){ float h=fract(uT*.16+vS); float d=h-vUv.x; float tail=smoothstep(.34,0.,d)*step(0.,d); gl_FragColor=vec4(mix(vec3(1.,.42,.15),vec3(1.,.8,.65),tail),(.2+tail*.8)*uA*vF); }',
  })
  DEST.forEach(([la, lo], i) => {
    const from = onSphere(cities[i % cities.length].lat, cities[i % cities.length].lon), dest = onSphere(la, lo)
    const ang = from.angleTo(dest)
    const pts = Array.from({ length: 41 }, (_, k) => {
      const t = k / 40
      const v = from.clone().multiplyScalar(Math.sin((1 - t) * ang)).addScaledVector(dest, Math.sin(t * ang)).normalize()
      return v.multiplyScalar(1 + Math.sin(Math.PI * t) * (0.05 + ang * 0.055))
    })
    const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 80, 0.0028, 6)
    g.setAttribute('aSeed', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill((i * 0.37) % 1), 1))
    globe.add(new THREE.Mesh(g, arcMat))
  })

  /* ---------- swapping the product ---------- */
  const cache = {}
  let current = null, spin = 0
  function sample(model) {
    model.updateMatrixWorld(true)
    const inv = new THREE.Matrix4().copy(model.matrixWorld).invert()
    const meshes = []
    model.traverse((o) => { if (o.isMesh) meshes.push(o) })
    const tri = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
    const areas = meshes.map((m) => {
      const p = m.geometry.attributes.position, ix = m.geometry.index
      let a = 0
      for (let i = 0; i < (ix ? ix.count : p.count); i += 3) {
        tri.forEach((v, k) => v.fromBufferAttribute(p, ix ? ix.getX(i + k) : i + k).applyMatrix4(m.matrixWorld))
        a += tri[1].sub(tri[0]).cross(tri[2].sub(tri[0])).length()
      }
      return a
    })
    const total = areas.reduce((a, b) => a + b)
    const pos = new Float32Array(N * 3), col = new Float32Array(N * 3), v = new THREE.Vector3(), bb = new THREE.Box3()
    let n = 0
    meshes.forEach((m, mi) => {
      const s = new MeshSurfaceSampler(m).build()
      const end = mi === meshes.length - 1 ? N : Math.min(N, n + Math.round((areas[mi] / total) * N))
      const mx = inv.clone().multiply(m.matrixWorld)
      const c = m.material.color.clone()
      if (c.getHSL({}).l < 0.05) c.set('#5b5349') // black clay would vanish on the dark panel
      for (; n < end; n++) { s.sample(v); v.applyMatrix4(mx); bb.expandByPoint(v); v.toArray(pos, n * 3); c.toArray(col, n * 3) }
    })
    return { pos, col, top: bb.max.y, bottom: bb.min.y }
  }
  function setProduct(id) {
    if (current?.id === id) return
    if (!cache[id]) { const model = product(id, productMats); cache[id] = { id, model, data: sample(model) } }
    if (current) holder.remove(current.model)
    current = cache[id]
    holder.add(current.model)
    geo.attributes.position.copyArray(current.data.pos).needsUpdate = true
    geo.attributes.aColFrom.copyArray(current.data.col).needsUpdate = true
    spin = reduced ? 0 : 1
    wake()
  }

  /* ---------- layout ---------- */
  let wide = true, W = 1, Hh = 1
  const globeAt = new THREE.Vector3()
  let globeR = 2
  function resize() {
    W = panel.clientWidth; Hh = panel.clientHeight
    const dpr = Math.min(devicePixelRatio, 1.75)
    renderer.setPixelRatio(dpr)
    renderer.setSize(W, Hh, false)
    camera.aspect = W / Hh
    const room = freeSpace() // null on landscape screens, else the px left free by the text
    wide = !room
    camera.position.set(0, 2.5, 13.5)
    camera.lookAt(0, 1.9, 0)
    camera.updateProjectionMatrix()
    const vh = 2 * 13.5 * Math.tan(Math.PI / 12), vw = vh * camera.aspect
    if (wide) {
      stage.scale.setScalar(clamp(vw / 11.6, 0.72, 1.12))
      stage.position.set(vw * 0.235, -0.95, 0)
      globeR = Math.min(vh * 0.47, vw * 0.29)
      globeAt.set(vw * 0.21, 1.85, 0)
    } else {
      const unit = vh / Hh, y = (px) => 1.9 + vh / 2 - px * unit
      const [ht, hb] = room.hero, [wt, wb] = room.world
      const s = clamp(Math.min(vw / 5.9, ((hb - ht) * unit) / 4.75), 0.3, 1.1)
      stage.scale.setScalar(s)
      stage.position.set(0, y(hb) + 0.35 * s + Math.max(0, (hb - ht) * unit - 4.75 * s) * 0.4, 0)
      globeR = Math.min(vw * 0.47, ((wb - wt) * unit) / 2)
      globeAt.set(0, y((wt + wb) / 2), 0)
    }
    U.uScale.value = (Hh * dpr) / (2 * Math.tan(Math.PI / 12))
    U.uGlobeSize.value = clamp(globeR / 2.6, 0.5, 1.1)
    wake()
  }

  /* ---------- frame ---------- */
  let progress = 0, active = 0, visible = true, raf = 0, last = performance.now(), time = 0
  const mouse = new THREE.Vector2(), ease = new THREE.Vector2(), proj = new THREE.Vector3()
  const worldTop = new THREE.Vector3()
  if (!reduced) addEventListener('pointermove', (e) => mouse.set((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1), { passive: true })

  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now
    if (!reduced) time += dt
    const p = progress, out = smooth(0.02, 0.34, p), g = smooth(0.5, 0.92, p)
    ease.lerp(mouse, 1 - Math.exp(-dt * 4))

    // podium and props
    spin *= Math.exp(-dt * 3.2)
    const sway = (reduced ? 0 : Math.sin(time * 0.5) * 0.14 + ease.x * 0.35) * (1 - smooth(0, 0.08, p))
    holder.rotation.y = -0.38 + sway - spin * 2.6
    holder.scale.setScalar(1.18 * (1 - spin * 0.35))
    stage.rotation.y = ease.x * 0.05 * (1 - out)
    const showProps = p < 0.36
    P.group.visible = arch.visible = floor.visible = holder.visible = showProps
    P.podium.position.y = P.parcel.position.y = P.ball.position.y = -out * 3.2
    P.podium.scale.setScalar(1 - out * 0.6)
    P.parcel.scale.setScalar(1 - out)
    P.ball.scale.setScalar(Math.max(0.001, 1 - out))
    floor.material.opacity = 0.3 * (1 - smooth(0, 0.1, p))
    arch.material.opacity = 0.3 * (1 - smooth(0.02, 0.18, p))
    const bob = (s, o = 0) => Math.sin(time * s + o)
    P.lens.position.set(1.75 + ease.x * 0.3, 3.35 + bob(0.9) * 0.1 - ease.y * 0.2 + out * 5, 0.5)
    P.lens.rotation.y = -0.3 + bob(0.6) * 0.14 + ease.x * 0.25
    P.ring.position.set(-1.95, 3.5 + bob(0.8, 1) * 0.13 + out * 5, -0.2)
    P.ring.rotation.set(0.35 + bob(0.5) * 0.35, -0.5 + bob(0.4, 1) * 0.45, 0)
    P.star.position.set(-2.55, 2.25 + bob(1, 2) * 0.1 + out * 5, 0.3)
    P.star.rotation.set(0.1, bob(0.7) * 0.6, 0.2)

    // scan line: clips the solid model while the particles above it take off
    current.model.updateWorldMatrix(true, false)
    U.uProduct.value.copy(current.model.matrixWorld)
    const top = worldTop.set(0, current.data.top, 0).applyMatrix4(current.model.matrixWorld).y
    const bottom = worldTop.set(0, current.data.bottom, 0).applyMatrix4(current.model.matrixWorld).y
    U.uTop.value = top; U.uBottom.value = bottom
    const yn = 1 - p / SCAN_END
    clip.constant = p < 0.001 ? 100 : bottom + (top - bottom) * yn
    bar.position.set(stage.position.x, clip.constant, 0)
    bar.scale.setScalar(stage.scale.x)
    bar.material.opacity = p > 0.002 && yn > 0 ? 0.9 * smooth(0, 0.02, p) * smooth(0, 0.12, yn) : 0
    bar.visible = bar.material.opacity > 0

    // globe
    globe.position.copy(globeAt)
    globe.scale.setScalar(globeR)
    globe.rotation.order = 'XYZ'
    globe.rotation.x = 0.36 + ease.y * 0.06
    globe.rotation.y = THREE.MathUtils.degToRad(-126) + (1 - g) * -1.5 + ease.x * 0.12 + (reduced ? 0 : Math.sin(time * 0.18) * 0.09)
    globe.updateMatrixWorld(true)
    globe.visible = g > 0.001
    U.uGlobe.value.copy(globe.matrixWorld)
    U.uCentre.value.copy(globeAt)
    U.uP.value = p; U.uTime.value = time
    points.visible = p > 0.001
    const late = smooth(0.8, 0.97, p)
    rim.material.uniforms.uA.value = g
    pinMat.opacity = late
    arcMat.uniforms.uA.value = late
    arcMat.uniforms.uT.value = reduced ? 1 : time
    const pin = pins[active]
    pulse.position.copy(pin.position).multiplyScalar(1.002)
    pulse.lookAt(globe.localToWorld(pin.position.clone().multiplyScalar(2)))
    const k = reduced ? 0.6 : (time * 0.7) % 1
    pulse.scale.setScalar(0.012 + k * 0.05)
    pulse.material.opacity = late * (1 - k)
    pins.forEach((m, i) => m.scale.setScalar(i === active ? 2 : 1))
    pin.getWorldPosition(proj).project(camera)
    label.style.opacity = late > 0.6 ? 1 : 0
    label.style.transform = `translate(${((proj.x + 1) / 2) * W}px,${((1 - proj.y) / 2) * Hh}px)`

    renderer.render(scene, camera)
    raf = visible && !reduced ? requestAnimationFrame(frame) : 0
  }
  function wake() { if (!raf && visible && current) { last = performance.now(); raf = requestAnimationFrame(frame) } }

  new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) wake(); else { cancelAnimationFrame(raf); raf = 0 } }).observe(panel)
  new ResizeObserver(resize).observe(panel)
  resize()
  setProduct('bag')
  spin = 0

  return {
    setProduct,
    setProgress(p) { progress = p; wake() },
    setCity(i) { active = i; wake() },
  }
}
