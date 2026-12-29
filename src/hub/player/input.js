// Keyboard, mouse and touch for the hub. A click takes the cursor and the mouse turns the camera,
// Esc gives it back (as in a run); until then, and where the lock is refused, drag to look. the left thumb gets a floating
// joystick, short taps are reported (the boards use them). release() lets go of everything held,
// so nobody keeps running when a window opens. P is never bound (Bloxity's menu on CrazyGames).
export function createInput(canvas, ui, { onTap, onEscape, onWheel, onAny }) {
  const stop = new AbortController()
  const on = (el, type, fn, opt = {}) => el.addEventListener(type, fn, { signal: stop.signal, ...opt })
  const state = { x: 0, z: 0, run: false, jump: false, dx: 0, dy: 0, enabled: true, touch: matchMedia('(pointer: coarse)').matches }
  const held = new Set()
  const stick = { id: null, x: 0, z: 0, cx: 0, cy: 0 }
  const looks = new Map() // pointer id -> { x, y, x0, y0, t }

  const base = document.createElement('div')
  base.className = 'joy'
  base.innerHTML = '<i></i>'
  const jump = document.createElement('button')
  jump.className = 'jump'
  jump.type = 'button'
  jump.setAttribute('aria-label', 'Jump')
  jump.innerHTML = '<svg viewBox="0 0 48 48"><path d="M24 6 40 24h-9v10H17V24H8z" fill="#fff" stroke="#10242b" stroke-width="4" stroke-linejoin="round"/></svg>'
  ui.append(base, jump)
  const knob = base.firstChild
  const showTouch = (v) => { if (state.touch !== v || document.documentElement.classList.contains('hub-touch') !== v) { state.touch = v; document.documentElement.classList.toggle('hub-touch', v) } }
  showTouch(state.touch)

  const keys = () => {
    const h = (...c) => c.some((k) => held.has(k))
    const x = (h('KeyD', 'ArrowRight') ? 1 : 0) - (h('KeyA', 'ArrowLeft') ? 1 : 0)
    const z = (h('KeyW', 'ArrowUp') ? 1 : 0) - (h('KeyS', 'ArrowDown') ? 1 : 0)
    const l = Math.hypot(x, z) || 1
    state.x = stick.x || x / Math.max(1, l)
    state.z = stick.z || z / Math.max(1, l)
    state.run = h('ShiftLeft', 'ShiftRight') || Math.hypot(stick.x, stick.z) > 0.93
  }
  function dropStick() {
    stick.id = null
    stick.x = stick.z = 0
    base.classList.remove('on')
    base.style.left = base.style.top = ''
    knob.style.transform = ''
    keys()
  }
  // Pointer lock can be refused (sandboxed frame, cooldown after Esc): dragging still works.
  const locked = () => document.pointerLockElement === canvas
  const lock = () => {
    const r = canvas.requestPointerLock?.()
    if (r instanceof Promise) r.catch(() => {})
  }
  const unlock = () => { if (locked()) document.exitPointerLock() }
  const release = () => {
    held.clear()
    looks.clear()
    state.jump = false
    state.dx = state.dy = 0
    dropStick()
  }

  on(window, 'keydown', (e) => {
    onAny?.()
    if (e.code === 'Escape') { if (!e.repeat) locked() ? unlock() : onEscape(); return }
    if (!state.enabled || e.ctrlKey || e.metaKey || e.altKey || /INPUT|TEXTAREA|SELECT/.test(e.target?.tagName ?? '')) return
    if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault()
    if (e.repeat) return
    held.add(e.code)
    if (e.code === 'Space') state.jump = true
    keys()
  })
  on(window, 'keyup', (e) => { held.delete(e.code); keys() })
  on(window, 'blur', release)
  on(document, 'visibilitychange', () => document.hidden && release())
  on(window, 'pointerdown', (e) => { onAny?.(); showTouch(e.pointerType !== 'mouse') }, { capture: true })

  on(canvas, 'pointerdown', (e) => {
    if (!state.enabled) return
    e.preventDefault()
    try { canvas.setPointerCapture(e.pointerId) } catch { /* already lifted */ }
    const finger = e.pointerType !== 'mouse'
    if (!finger && e.button === 0 && !locked()) lock()
    if (finger && stick.id === null && e.clientX < innerWidth * 0.44 && e.clientY > innerHeight * 0.38) {
      stick.id = e.pointerId
      stick.cx = stick.sx = e.clientX
      stick.cy = stick.sy = e.clientY
      stick.t = performance.now()
      base.classList.add('on')
      base.style.left = `${stick.cx}px`
      base.style.top = `${stick.cy}px`
      return
    }
    looks.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: performance.now(), far: 0 })
  })
  on(document, 'mousemove', (e) => {
    // Chrome sometimes reports one huge jump right after locking.
    if (!locked() || !state.enabled || Math.abs(e.movementX) > 400 || Math.abs(e.movementY) > 400) return
    state.dx += e.movementX
    state.dy += e.movementY
  })
  on(canvas, 'pointermove', (e) => {
    if (e.pointerId === stick.id) {
      const r = base.offsetWidth / 2 || 60
      let dx = e.clientX - stick.cx
      let dy = e.clientY - stick.cy
      const len = Math.hypot(dx, dy)
      if (len > r * 1.3) {
        // The base follows a thumb that slides off it.
        const k = 1 - (r * 1.3) / len
        stick.cx += dx * k
        stick.cy += dy * k
        base.style.left = `${stick.cx}px`
        base.style.top = `${stick.cy}px`
        dx *= 1 - k
        dy *= 1 - k
      }
      const l = Math.hypot(dx, dy)
      const c = Math.min(1, r / (l || 1))
      knob.style.transform = `translate(${dx * c}px, ${dy * c}px)`
      const m = Math.min(1, l / r)
      const live = m < 0.14 ? 0 : (m - 0.14) / 0.86
      stick.x = l ? (dx / l) * live : 0
      stick.z = l ? (-dy / l) * live : 0
      keys()
      return
    }
    const p = looks.get(e.pointerId)
    if (!p || locked()) return
    const k = e.pointerType === 'mouse' ? 1 : 1.35
    state.dx += (e.clientX - p.x) * k
    state.dy += (e.clientY - p.y) * k
    p.far = Math.max(p.far, Math.hypot(e.clientX - p.x0, e.clientY - p.y0))
    p.x = e.clientX
    p.y = e.clientY
  })
  const up = (e) => {
    if (e.pointerId === stick.id) {
      if (e.type === 'pointerup' && performance.now() - stick.t < 260 && Math.hypot(e.clientX - stick.sx, e.clientY - stick.sy) < 9) onTap(e.clientX, e.clientY)
      return dropStick()
    }
    const p = looks.get(e.pointerId)
    looks.delete(e.pointerId)
    if (p && e.type === 'pointerup' && p.far < 9 && performance.now() - p.t < 350) {
      if (locked()) onTap(innerWidth / 2, innerHeight / 2)
      else onTap(e.clientX, e.clientY)
    }
  }
  for (const t of ['pointerup', 'pointercancel']) on(canvas, t, up)
  on(canvas, 'wheel', (e) => { e.preventDefault(); if (state.enabled) onWheel(Math.sign(e.deltaY)) }, { passive: false })
  on(canvas, 'contextmenu', (e) => e.preventDefault())
  const dot = document.createElement('div')
  dot.className = 'aim'
  dot.hidden = !locked()
  ui.append(dot)
  on(document, 'pointerlockchange', () => { dot.hidden = !locked() })
  on(jump, 'pointerdown', (e) => { e.preventDefault(); if (state.enabled) { state.jump = true; jump.classList.add('down') } })
  for (const t of ['pointerup', 'pointercancel', 'pointerleave']) on(jump, t, () => jump.classList.remove('down'))
  for (const el of [jump, base]) on(el, 'contextmenu', (e) => e.preventDefault())

  return {
    state, release,
    enable(v) { state.enabled = v; if (!v) { release(); unlock() } }, // a window needs the cursor
    dispose() { stop.abort(); base.remove(); jump.remove(); dot.remove(); document.documentElement.classList.remove('hub-touch') },
  }
}
