/** Photo helpers: redraw a file, let the person drag a frame over it, and cut out that frame. */

/** Draws part of a picture (fractions 0 to 1) as a JPEG of 1600px or less. Location data from phones is lost on purpose. */
export async function redraw(blob, area = { x: 0, y: 0, w: 1, h: 1 }) {
  const url = URL.createObjectURL(blob)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    const w = img.naturalWidth * area.w, h = img.naturalHeight * area.h, k = Math.min(1, 1600 / Math.max(w, h))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(w * k))
    canvas.height = Math.max(1, Math.round(h * k))
    const x = canvas.getContext('2d')
    x.fillStyle = '#fff'
    x.fillRect(0, 0, canvas.width, canvas.height)
    x.drawImage(img, img.naturalWidth * area.x, img.naturalHeight * area.y, w, h, 0, 0, canvas.width, canvas.height)
    return await new Promise((done) => canvas.toBlob(done, 'image/jpeg', 0.86))
  } catch {
    return null
  } finally {
    URL.revokeObjectURL(url)
  }
}

const SMALLEST = 0.08
const within = (v, low, high) => Math.max(low, Math.min(high, v))

/** Puts a crop frame on box, which holds exactly the picture. Returns a function that gives the chosen area. */
export function cropFrame(box) {
  const area = { x: 0.12, y: 0.12, w: 0.76, h: 0.76 }
  const frame = document.createElement('div')
  frame.className = 'frame'
  frame.tabIndex = 0
  frame.setAttribute('role', 'group')
  frame.setAttribute('aria-label', 'Crop frame. Arrow keys move it. Shift and arrow keys change its size.')
  frame.innerHTML = ['nw', 'ne', 'sw', 'se'].map((corner) => `<i data-corner="${corner}"></i>`).join('')

  const draw = () => Object.assign(frame.style, { left: area.x * 100 + '%', top: area.y * 100 + '%', width: area.w * 100 + '%', height: area.h * 100 + '%' })
  /** Moves the whole frame, or one corner of it, by a distance from where it started. */
  const change = (from, corner, dx, dy) => {
    if (!corner) {
      area.x = within(from.x + dx, 0, 1 - from.w)
      area.y = within(from.y + dy, 0, 1 - from.h)
    } else {
      const right = from.x + from.w, bottom = from.y + from.h
      if (corner[1] === 'w') { area.x = within(from.x + dx, 0, right - SMALLEST); area.w = right - area.x } else area.w = within(from.w + dx, SMALLEST, 1 - from.x)
      if (corner[0] === 'n') { area.y = within(from.y + dy, 0, bottom - SMALLEST); area.h = bottom - area.y } else area.h = within(from.h + dy, SMALLEST, 1 - from.y)
    }
    draw()
  }

  let drag = null
  frame.onpointerdown = (e) => {
    e.preventDefault()
    frame.focus({ preventScroll: true })
    frame.setPointerCapture(e.pointerId)
    drag = { corner: e.target.dataset.corner, from: { ...area }, x: e.clientX, y: e.clientY, size: box.getBoundingClientRect() }
  }
  frame.onpointermove = (e) => { if (drag) change(drag.from, drag.corner, (e.clientX - drag.x) / drag.size.width, (e.clientY - drag.y) / drag.size.height) }
  frame.onpointerup = frame.onpointercancel = () => { drag = null }
  frame.onkeydown = (e) => {
    const step = { ArrowLeft: [-0.02, 0], ArrowRight: [0.02, 0], ArrowUp: [0, -0.02], ArrowDown: [0, 0.02] }[e.key]
    if (!step) return
    e.preventDefault()
    change({ ...area }, e.shiftKey ? 'se' : null, ...step)
  }

  draw()
  box.append(frame)
  return () => ({ ...area })
}
