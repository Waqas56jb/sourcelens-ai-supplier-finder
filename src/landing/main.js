import Lenis from 'lenis'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { PRODUCTS, ALL, CITIES, money, gauge, ic } from '../shared/data.js'

gsap.registerPlugin(ScrollTrigger)
ScrollTrigger.config({ ignoreMobileResize: true }) // iOS toolbar showing or hiding must not re-measure the page
const $ = (s, r = document) => r.querySelector(s)
const $$ = (s, r = document) => [...r.querySelectorAll(s)]
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
const clamp = gsap.utils.clamp
const on = (el, events, fn) => events.forEach((ev) => el.addEventListener(ev, fn))

$$('[data-ic]').forEach((e) => { e.innerHTML = ic(e.dataset.ic, +e.dataset.s || 21) })

/* ---------- smooth scrolling ---------- */
let lenis
if (!reduced) {
  lenis = new Lenis({ lerp: 0.11 })
  lenis.on('scroll', ScrollTrigger.update)
  gsap.ticker.add((t) => lenis.raf(t * 1000))
  gsap.ticker.lagSmoothing(0)
}
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href^="#"]')
  const target = a && $(a.hash)
  if (!target) return
  e.preventDefault()
  toggleMenu(false)
  const offset = a.hash === '#top' ? -12 : -30
  lenis ? lenis.scrollTo(target, { offset, duration: 1.4 }) : target.scrollIntoView()
  target.setAttribute('tabindex', '-1')
  target.focus({ preventScroll: true })
  history.replaceState(null, '', a.hash)
})

/* ---------- navigation ---------- */
const nav = $('#nav'), menu = $('#menu'), mobile = $('#mobile')
function toggleMenu(open) { menu.setAttribute('aria-expanded', open); mobile.hidden = !open }
menu.onclick = () => toggleMenu(mobile.hidden)
addEventListener('keydown', (e) => { if (e.key === 'Escape' && !mobile.hidden) { toggleMenu(false); menu.focus() } })
let lastY = 0
addEventListener('scroll', () => {
  const y = scrollY
  if (Math.abs(y - lastY) < 6) return
  nav.classList.toggle('up', y > lastY && y > 500 && mobile.hidden)
  lastY = y
}, { passive: true })
nav.addEventListener('focusin', () => nav.classList.remove('up'))

/* ---------- photo upload: hand the picture to the app ---------- */
const file = $('#file'), drop = $('#drop')
let toastTimer
function toast(text) {
  const e = $('#toast')
  e.textContent = text
  e.classList.add('on')
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => e.classList.remove('on'), 2800)
}
async function handOff(f) {
  if (!f) return
  try {
    const bmp = await createImageBitmap(f)
    const k = Math.min(1, 1000 / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas')
    c.width = Math.max(1, Math.round(bmp.width * k))
    c.height = Math.max(1, Math.round(bmp.height * k))
    const x = c.getContext('2d')
    x.fillStyle = '#fff'
    x.fillRect(0, 0, c.width, c.height)
    x.drawImage(bmp, 0, 0, c.width, c.height)
    sessionStorage.setItem('sl-photo', c.toDataURL('image/jpeg', 0.84))
    location.href = 'app.html?photo=1'
  } catch {
    toast("That file isn't an image we can read. Try a JPG or PNG.")
  }
}
$$('[data-pick]').forEach((b) => {
  b.addEventListener('click', () => file.click())
  if (b.tagName !== 'BUTTON') b.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); file.click() } })
})
file.onchange = () => { handOff(file.files[0]); file.value = '' }
addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('ov') })
addEventListener('dragleave', (e) => { if (!e.relatedTarget) drop.classList.remove('ov') })
addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('ov'); handOff(e.dataTransfer.files[0]) })

/* ---------- hero and globe ---------- */
const GEO = {
  Guangzhou: [23.13, 113.26], Yiwu: [29.31, 120.07], Shenzhen: [22.54, 114.06], Dongguan: [23.02, 113.75], Quanzhou: [24.87, 118.68],
  Ningbo: [29.87, 121.54], Foshan: [23.02, 113.12], Wenzhou: [27.99, 120.7], Xiamen: [24.48, 118.09],
}
const cities = CITIES.map((c) => { const [name, province] = c.split(', '); return { name, province, lat: GEO[name][0], lon: GEO[name][1] } })
let scene, city = 0, cityTimer
$('#chips').innerHTML = PRODUCTS.map((p, i) => `<button data-id="${p.id}" aria-pressed="${!i}">${p.short}</button>`).join('')
$('#chips').onclick = (e) => {
  const b = e.target.closest('button')
  if (!b) return
  $$('#chips button').forEach((x) => x.setAttribute('aria-pressed', x === b))
  scene?.setProduct(b.dataset.id)
}
$('#cities').innerHTML = cities.map((c, i) => `<li><button data-i="${i}">${c.name}</button></li>`).join('')
function setCity(i) {
  city = i
  $$('#cities button').forEach((b, k) => b.classList.toggle('on', k === i))
  $('#pinlabel span').textContent = `${cities[i].name}, ${cities[i].province}`
  scene?.setCity(i)
}
setCity(0)
function autoCity(run) {
  clearInterval(cityTimer)
  if (run && !reduced) cityTimer = setInterval(() => setCity((city + 1) % cities.length), 2600)
}
on($('#cities'), ['pointerover', 'focusin', 'click'], (e) => {
  const b = e.target.closest('button')
  if (b) { autoCity(false); setCity(+b.dataset.i) }
})
$('#cities').addEventListener('pointerleave', () => autoCity(true))

const narrow = matchMedia('(max-aspect-ratio: 21/20)')
const iris = (r) => () => `circle(${r}% at ${narrow.matches ? '50% 72%' : '73% 55%'})`
const toScene = (p) => clamp(0, 1, p / 0.86)
const stageTl = gsap.timeline({
  defaults: { ease: 'none' },
  scrollTrigger: {
    trigger: '.stage', start: 'top top', end: 'bottom bottom', scrub: reduced ? true : 0.6, invalidateOnRefresh: true,
    onToggle: (s) => autoCity(s.isActive),
  },
  onUpdate: () => scene?.setProgress(toScene(stageTl.progress())),
})
stageTl
  .fromTo('#hero', { autoAlpha: 1, y: 0 }, { autoAlpha: 0, y: -60, duration: 0.12 }, 0.03)
  .fromTo('#sun', { clipPath: iris(150) }, { clipPath: iris(0), duration: 0.3, ease: 'power1.in' }, 0.08)
  .fromTo('#world', { autoAlpha: 0, y: 50 }, { autoAlpha: 1, y: 0, duration: 0.14 }, 0.54)
  .to({}, { duration: 0.32 }, 0.68)

// On portrait screens the 3D scene fills whatever room the text leaves.
function freeSpace() {
  if (!narrow.matches) return null
  const H = $('#panel').clientHeight, chips = $('#chips')
  return {
    hero: [$('.hero-copy').offsetTop + $('.hero-copy').offsetHeight + 8, chips.offsetHeight ? chips.offsetTop - 12 : H - 18],
    world: [$('#cities').offsetTop + $('#cities').offsetHeight + 16, H - 16],
  }
}

import('./scene.js')
  .then(({ createScene }) => createScene({ canvas: $('#gl'), panel: $('#panel'), cities, label: $('#pinlabel'), reduced, freeSpace }))
  .then((s) => {
    scene = s
    s.setProduct($('#chips [aria-pressed=true]').dataset.id)
    s.setCity(city)
    s.setProgress(toScene(stageTl.progress()))
    if (!reduced) gsap.from('#gl', { opacity: 0, y: 50, duration: 1.1, ease: 'power3.out', clearProps: 'transform,opacity' })
  })
  .catch((err) => {
    console.warn('3D scene unavailable, showing the still image.', err)
    $('.fallback').hidden = false
    $('#gl').hidden = true
    $('#chips').hidden = true
  })

if (!reduced) gsap.from('.hero-copy > *', { y: 46, opacity: 0, duration: 1, stagger: 0.09, ease: 'power3.out', delay: 0.1 })

/* ---------- how it works ---------- */
$('#hits').innerHTML = ALL.mug.slice(0, 3).map((s) => `<div class="gd">${s.city.split(',')[0]} · ${s.plat}<span class="pill o">${s.match}% match</span></div>`).join('')
if (!reduced) {
  const steps = $$('.step')
  steps.slice(0, -1).forEach((el, i) => gsap.to(el, { scale: 0.94 + i * 0.02, ease: 'none', scrollTrigger: { trigger: steps[i + 1], start: 'top bottom', end: 'top 15%', scrub: true } }))
  gsap.from('#hits > *', { y: 60, opacity: 0, stagger: 0.12, duration: 0.8, ease: 'power3.out', scrollTrigger: { trigger: steps[1], start: 'top 45%' } })
  gsap.from('.bubs > *', { y: 40, opacity: 0, scale: 0.9, stagger: 0.4, duration: 0.7, ease: 'power3.out', scrollTrigger: { trigger: steps[2], start: 'top 45%' } })
}

/* ---------- magnifier ---------- */
const SPOTS = [['Textured leather', 'Scale-embossed front', 0.5, 0.45], ['Rolled handles', 'Twin, natural cream', 0.5, 0.22], ['Contrast thread', 'Red and yellow', 0.72, 0.7]]
{
  const box = $('#lenspic'), glass = $('#glass'), img = $('img', box), ZOOM = 2
  const pane = glass.appendChild(document.createElement('i'))
  $('#spots').innerHTML = SPOTS.map((s, i) => `<li><button data-i="${i}">${s[0]}<span>${s[1]}</span></button></li>`).join('')
  const at = { x: 0.5, y: 0.5 }
  let w = 1, h = 1, g = 1
  const draw = () => {
    const x = at.x * w, y = at.y * h
    glass.style.transform = `translate(${x - g / 2}px,${y - g / 2}px)`
    // Repeat the photo's object-fit: cover at ZOOM so the point under the lens stays centred.
    const ratio = (img.naturalWidth || 3) / (img.naturalHeight || 2), iw = Math.max(w, h * ratio), ih = iw / ratio
    const mid = pane.clientWidth / 2
    pane.style.backgroundSize = `${iw * ZOOM}px ${ih * ZOOM}px`
    pane.style.backgroundPosition = `${mid - (x + (iw - w) / 2) * ZOOM}px ${mid - (y + (ih - h) / 2) * ZOOM}px`
  }
  const move = (x, y, d) => gsap.to(at, { x, y, duration: reduced ? 0 : d, ease: 'power3.out', overwrite: true, onUpdate: draw, onComplete: draw })
  const mark = (i) => $$('#spots button').forEach((b, k) => b.classList.toggle('on', k === i))
  const pick = (i) => { mark(i); move(SPOTS[i][2], SPOTS[i][3], 1) }
  const measure = () => { w = box.clientWidth; h = box.clientHeight; g = glass.offsetWidth; draw() }
  pane.style.backgroundImage = `url("${img.src}")`
  new ResizeObserver(measure).observe(box)
  img.addEventListener('load', measure)
  box.addEventListener('pointermove', (e) => {
    const r = box.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height
    move(x, y, 0.5)
    mark(SPOTS.findIndex((s) => Math.hypot(s[2] - x, s[3] - y) < 0.15))
  })
  on($('#spots'), ['click', 'pointerover', 'focusin'], (e) => { const b = e.target.closest('button'); if (b) pick(+b.dataset.i) })
  ScrollTrigger.create({ trigger: box, start: 'top 55%', once: true, onEnter: () => pick(0) })
}

/* ---------- live sample ---------- */
const picker = $('#picker')
picker.innerHTML = PRODUCTS.map((p) => `<button data-id="${p.id}"><img src="products/${p.id}_cr.webp" alt="" width="58" height="58">${p.short}</button>`).join('')
function showSample(id, animate = true) {
  const p = PRODUCTS.find((x) => x.id === id), list = ALL[id], shot = $('#shot')
  $$('button', picker).forEach((b) => b.setAttribute('aria-pressed', b.dataset.id === id))
  $('img', shot).src = `products/${id}_pe.webp`
  $('img', shot).alt = `Sample photo: ${p.name}`
  $('h3', shot).textContent = p.name
  $('.pill', shot).textContent = p.cat
  $('#conf').innerHTML = gauge(Math.round(p.conf / 10), 10, 104, `<span style="font-size:25px">${p.conf}%</span>`, 10, '#E0D8CB')
  $('#fcount').textContent = `${list.length} factories`
  $('#ffrom').textContent = `from ${money(list[0].lo)}`
  $('#attrs').innerHTML = p.attrs.map((a) => `<span class="pill">${a}</span>`).join('')
  $('#rows').innerHTML = list.slice(0, 3).map((s) => `<a class="row" href="app.html?sample=${id}&factory=${s.id}"><img src="products/${s.img}.webp" alt="" width="74" height="74"><div><b>${s.name}</b><small>${s.plat} · MOQ ${s.moq} · ${s.lead} days</small></div>${gauge(Math.round(s.match / 10), 10, 62, `<span style="font-size:15px">${s.match}</span>`, 6, '#E9E2D7')}<div class="pr">${money(s.lo)}<small>per piece</small></div></a>`).join('')
  $('#openall').href = `app.html?sample=${id}`
  if (animate && !reduced) {
    gsap.fromTo('.beam', { y: -140 }, { y: shot.clientHeight + 10, duration: 1.1, ease: 'power1.inOut', overwrite: true })
    gsap.from('#rows > *', { y: 26, opacity: 0, duration: 0.6, stagger: 0.09, delay: 0.35, ease: 'power3.out', clearProps: 'all' })
    gsap.from('#conf path', { opacity: 0, duration: 0.2, stagger: 0.05, delay: 0.3 })
  }
}
picker.onclick = (e) => { const b = e.target.closest('button'); if (b) showSample(b.dataset.id) }
showSample('headphones', false)
ScrollTrigger.create({ trigger: '.bench', start: 'top 60%', once: true, onEnter: () => showSample($('[aria-pressed=true]', picker).dataset.id) })

/* ---------- price at quantity (the same three tiers the app shows) ---------- */
{
  const s = ALL.mug[0], tiers = [[s.moq, s.hi], [s.moq * 5, (s.lo + s.hi) / 2], [s.moq * 20, s.lo]], input = $('#qty')
  const calc = () => {
    const v = +input.value, raw = s.moq * Math.pow(50, v / 100), step = raw < 1000 ? 10 : 50, q = Math.round(raw / step) * step
    const t = tiers.filter((x) => q >= x[0]).pop()
    input.style.setProperty('--v', v)
    input.setAttribute('aria-valuetext', `${q} pieces`)
    $('#unit').textContent = money(t[1])
    $('#q').textContent = q.toLocaleString('en')
    $('#total').textContent = '$' + Math.round(q * +t[1].toFixed(2)).toLocaleString('en')
    $('#tier').textContent = `${t[0].toLocaleString('en')}+`
  }
  input.oninput = calc
  calc()
  $('#contact').innerHTML = [['user', `${s.person}, sales`], ['phone', s.phone], ['mail', s.email], ['message-circle', s.wechat]].map(([i, t]) => `<div><i>${ic(i, 20)}</i><span>${t}</span></div>`).join('')
}

/* ---------- bilingual messages ---------- */
{
  const MSG = {
    en: ['Hello, can you send a sample? What is the sample cost and shipping time?', 'Hello! Yes, a sample is available. I will send you the cost today.'],
    zh: ['您好，可以寄样品吗？样品费用和运输时间是多少？', '您好！可以寄样品，我今天把费用发给您。'],
  }
  let l = 'en'
  const show = (animate) => {
    $('#lang').innerHTML = ic('languages', 15) + (l === 'en' ? 'Switch to 中文' : 'Switch to English')
    $('#talk').innerHTML = `<div class="bub me" lang="${l}">${MSG[l][0]}</div><div class="bub it" lang="${l}">${MSG[l][1]}</div>`
    if (animate && !reduced) gsap.from('#talk > *', { y: 24, opacity: 0, scale: 0.95, duration: 0.5, stagger: 0.28, ease: 'power3.out' })
  }
  $('#lang').onclick = () => { l = l === 'en' ? 'zh' : 'en'; show(true) }
  show()
}

/* ---------- categories ---------- */
const CATS = [
  ['headphones', 'Electronics', 'White headphones on an orange background'], ['tools', 'Leather goods', 'Leatherworking tools around a brown wallet'],
  ['perfume', 'Beauty', 'Amber perfume bottles in warm light'], ['mugs', 'Ceramics', 'A stack of handmade white cups'],
  ['lamp', 'Lighting', 'An orange table lamp glowing in a dark room'], ['spools', 'Textiles', 'Large spools of cream thread'],
  ['speaker', 'Audio', 'A wooden bookshelf speaker'], ['racks', 'Packaging', 'Cartons stacked on tall warehouse racks'],
]
$('#rail').innerHTML = CATS.map(([f, t, a]) => `<figure class="cat"><img src="photos/${f}.webp" alt="${a}" loading="lazy"><figcaption class="pill">${t}</figcaption></figure>`).join('')

/* ---------- who it's for ---------- */
const WHO = [
  ['maker', 'Online sellers', 'Spot a product that sells, photograph it, and see who makes it and what it costs at 100 or 2,000 pieces.', 'A seller folding a large shipping box'],
  ['designer', 'Product designers', 'Search with a reference photo to find factories already working in the right material.', 'A designer sketching on paper'],
  ['boutique', 'Boutiques', 'Compare minimum orders side by side and start with one that fits your shelf.', 'A clothing boutique with full rails'],
  ['studio', 'Small brands', 'Outgrowing your studio? Compare lead times and ask for samples before you scale.', 'A maker working at a desk in a craft studio'],
]
$('#acc').innerHTML = WHO.map(([f, t, d, a], i) => `<button aria-expanded="${!i}"><img src="photos/${f}.webp" alt="${a}" loading="lazy"><div><h3>${t}</h3><p>${d}</p></div></button>`).join('')
on($('#acc'), ['click', 'pointerover', 'focusin'], (e) => {
  const b = e.target.closest('button')
  if (b) $$('#acc button').forEach((x) => x.setAttribute('aria-expanded', x === b))
})

$('#parade').innerHTML = ['mug_dk', 'bag_cr', 'lamp_dk', 'headphones_pe', 'speaker_cr', 'perfume_dk', 'mug_pe'].map((n) => `<img src="products/${n}.webp" alt="">`).join('')

/* ---------- scroll motion, created in page order so pinning offsets add up ---------- */
if (!reduced) {
  gsap.fromTo('.floor-pic', { clipPath: 'inset(12% 16% 12% 16% round 60px)' }, { clipPath: 'inset(0% 0% 0% 0% round 48px)', ease: 'none', scrollTrigger: { trigger: '.floor-pic', start: 'top 95%', end: 'top 12%', scrub: true } })
  gsap.fromTo('.floor-pic img', { yPercent: -7 }, { yPercent: 7, ease: 'none', scrollTrigger: { trigger: '.floor-pic', start: 'top bottom', end: 'bottom top', scrub: true } })
}
gsap.matchMedia().add('(min-width: 941px) and (min-height: 600px) and (prefers-reduced-motion: no-preference)', () => {
  const sec = $('#cats'), rail = $('#rail'), dist = () => rail.scrollWidth - innerWidth
  sec.classList.add('pinned')
  gsap.to(rail, { x: () => -dist(), ease: 'none', scrollTrigger: { trigger: '.cats-in', pin: true, start: 'top top', end: () => '+=' + dist(), scrub: 0.5, invalidateOnRefresh: true, refreshPriority: 1 } })
  return () => sec.classList.remove('pinned')
})
if (!reduced) {
  $$('.head, .cell, .lens-copy, .cta h2').forEach((el) => gsap.from(el, { y: 50, opacity: 0, duration: 0.9, ease: 'power3.out', scrollTrigger: { trigger: el, start: 'top 90%' } }))
  gsap.fromTo('#parade img', { y: (i) => 60 + Math.abs(i - 3) * 46 }, { y: (i) => Math.abs(i - 3) * 14, ease: 'none', scrollTrigger: { trigger: '#parade', start: 'top bottom', end: 'bottom bottom', scrub: true } })
}
document.fonts.ready.then(() => ScrollTrigger.refresh())
