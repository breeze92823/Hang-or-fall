// Touch controls, shown on touch devices (and whenever a finger touches the screen; a
// mouse click hides them again). Left thumb: floating joystick. Right side: drag to look.
// Buttons: Jump/Grab and Drop in the bottom-right corner, Help above them when it applies.
import './touch.css'
import { COARSE_POINTER, TOUCH } from '../config.js'
import { inputState, setTouchMove } from '../core/input.js'

const el = (tag, cls, html = '') => {
  const e = document.createElement(tag)
  e.className = cls
  e.innerHTML = html
  return e
}
const isFinger = (e) => e.pointerType === 'touch' || e.pointerType === 'pen'
export let touchActive = COARSE_POINTER
const listeners = new Set()
export const onTouchMode = (fn) => { listeners.add(fn); fn(touchActive) }

function button(cls, html, fn) {
  const b = el('button', `touch-btn ${cls}`, html)
  b.type = 'button'
  b.addEventListener('pointerdown', (e) => {
    e.preventDefault()
    e.stopPropagation()
    b.classList.add('down')
    navigator.vibrate?.(8)
    fn()
  })
  for (const t of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(t, () => b.classList.remove('down'))
  return b
}

function capture(zone, id) {
  try {
    zone.setPointerCapture(id)
  } catch {
    // The pointer is already gone; the zone works without capture.
  }
}

function joystick(zone) {
  const base = el('div', 'joy-base', '<div class="joy-knob"></div>')
  const knob = base.firstChild
  zone.append(base)
  let id = null
  let cx = 0
  let cy = 0
  let radius = 1
  const release = () => {
    id = null
    base.classList.remove('active')
    base.style.left = base.style.top = ''
    knob.style.transform = ''
    setTouchMove(0, 0)
  }
  zone.addEventListener('pointerdown', (e) => {
    if (!isFinger(e) || id !== null) return
    e.preventDefault()
    id = e.pointerId
    capture(zone, id)
    const r = zone.getBoundingClientRect()
    radius = base.offsetWidth / 2
    cx = e.clientX
    cy = e.clientY
    base.style.left = `${cx - r.left}px`
    base.style.top = `${cy - r.top}px`
    base.classList.add('active')
  })
  zone.addEventListener('pointermove', (e) => {
    if (e.pointerId !== id) return
    let dx = e.clientX - cx
    let dy = e.clientY - cy
    const len = Math.hypot(dx, dy)
    // The base follows a thumb that slides past its edge, so turning back is instant.
    if (len > radius * 1.35) {
      const k = 1 - (radius * 1.35) / len
      cx += dx * k
      cy += dy * k
      const r = zone.getBoundingClientRect()
      base.style.left = `${cx - r.left}px`
      base.style.top = `${cy - r.top}px`
      dx -= dx * k
      dy -= dy * k
    }
    const l = Math.hypot(dx, dy)
    const c = Math.min(1, radius / (l || 1))
    knob.style.transform = `translate(${dx * c}px, ${dy * c}px)`
    const mag = Math.min(1, l / radius)
    const live = mag < TOUCH.deadZone ? 0 : (mag - TOUCH.deadZone) / (1 - TOUCH.deadZone)
    setTouchMove(l ? (dx / l) * live : 0, l ? (-dy / l) * live : 0)
  })
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) zone.addEventListener(t, (e) => e.pointerId === id && release())
  addEventListener('blur', release)
}

function lookZone(zone) {
  let id = null
  let x = 0
  let y = 0
  zone.addEventListener('pointerdown', (e) => {
    if (!isFinger(e)) return
    e.preventDefault()
    capture(zone, e.pointerId)
    id = e.pointerId // the newest finger looks
    x = e.clientX
    y = e.clientY
  })
  zone.addEventListener('pointermove', (e) => {
    if (e.pointerId !== id) return
    inputState.look.dx += (e.clientX - x) * TOUCH.lookScale
    inputState.look.dy += (e.clientY - y) * TOUCH.lookScale
    x = e.clientX
    y = e.clientY
  })
  for (const t of ['pointerup', 'pointercancel']) zone.addEventListener(t, (e) => { if (e.pointerId === id) id = null })
}

const ICON = {
  jump: '<svg viewBox="0 0 48 48"><path d="M24 7 38 23h-8v9H18v-9h-8z"/><path d="M13 39h22" class="l"/></svg>',
  grab: '<svg viewBox="0 0 48 48"><path d="M6 12h36" class="l"/><path d="M17 12v10M23 10v11M29 10v11M35 13v13c0 9-5 14-12 14-5 0-8-2-11-7l-5-8c2-2 5-2 7 1l3 4" class="l"/></svg>',
  drop: '<svg viewBox="0 0 48 48"><path d="M24 41 12 27h7V8h10v19h7z"/></svg>',
}

export function installTouch(onHelp) {
  const root = el('div', 'touch-root')
  const left = el('div', 'touch-zone touch-left')
  const right = el('div', 'touch-zone touch-right')
  joystick(left)
  lookZone(right)
  const cluster = el('div', 'touch-cluster')
  const jump = button('jump', `<i>${ICON.jump}</i><span>JUMP</span>`, () => { inputState.jump = true })
  const drop = button('drop', `<i>${ICON.drop}</i><span>DROP</span>`, () => { inputState.drop = true })
  const help = button('help', '<b>HELP</b>', onHelp)
  help.hidden = true
  cluster.append(jump, drop, help)
  root.append(left, right, cluster)
  document.body.append(root)

  const show = (on) => {
    if (on === touchActive && document.body.classList.contains('touch-ui') === on) return
    touchActive = on
    document.body.classList.toggle('touch-ui', on)
    if (!on) setTouchMove(0, 0)
    for (const fn of listeners) fn(on)
  }
  document.body.classList.toggle('touch-ui', touchActive)
  addEventListener('pointerdown', (e) => show(isFinger(e) || (e.pointerType !== 'mouse' && touchActive)), { capture: true })

  let mode = ''
  return {
    root,
    setHelp: (on) => { help.hidden = !on },
    // 'ground' | 'air' | 'hang': the big button reads GRAB in the air, DROP only shows while hanging.
    setMode(next) {
      if (next === mode) return
      mode = next
      jump.querySelector('span').textContent = next === 'air' ? 'GRAB' : 'JUMP'
      jump.querySelector('i').innerHTML = next === 'air' ? ICON.grab : ICON.jump
      drop.classList.toggle('off', next !== 'hang')
    },
  }
}
