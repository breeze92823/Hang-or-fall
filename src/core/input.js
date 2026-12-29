// Keyboard, mouse and the values the touch controls write. Everything ends up in
// `inputState`, so game code never cares which device is used. Never bind P: Bloxity uses
// it for its pause menu on CrazyGames.
export const inputState = {
  move: { x: 0, z: 0 }, // x = right, z = forward
  look: { dx: 0, dy: 0 }, // pixels since the camera last read them
  jump: false, // edges: cleared by the player controller
  drop: false,
}

const held = new Set()
const keyActions = new Map() // code -> fn, for one-shot keys
const touch = { x: 0, z: 0 }
let dragging = false // look by dragging where pointer lock is refused
let canvas = null
let lockAllowed = () => true
export const setLockRule = (fn) => { lockAllowed = fn }

export const isLocked = () => !!canvas && document.pointerLockElement === canvas
// Pointer lock can reject (sandboxed frame, cooldown after Escape); that is not a fault.
export function requestLock() {
  if (!canvas || isLocked() || !lockAllowed()) return
  const r = canvas.requestPointerLock?.()
  if (r instanceof Promise) r.catch(() => {})
}
export const releaseLock = () => { if (isLocked()) document.exitPointerLock() }

// Registers a one-shot key (fires on keydown, never on auto-repeat).
export const onKey = (code, fn) => keyActions.set(code, fn)

function recomputeMove() {
  const on = (...codes) => codes.some((c) => held.has(c))
  const x = (on('KeyD', 'ArrowRight') ? 1 : 0) - (on('KeyA', 'ArrowLeft') ? 1 : 0)
  const z = (on('KeyW', 'ArrowUp') ? 1 : 0) - (on('KeyS', 'ArrowDown') ? 1 : 0)
  inputState.move.x = Math.max(-1, Math.min(1, x + touch.x))
  inputState.move.z = Math.max(-1, Math.min(1, z + touch.z))
}

// Joystick vector, each axis -1..1.
export function setTouchMove(x, z) {
  touch.x = x
  touch.z = z
  recomputeMove()
}

export function clearInput() {
  held.clear()
  dragging = false
  inputState.jump = inputState.drop = false
  recomputeMove()
}

export function installInput(canvasEl, onEscape) {
  canvas = canvasEl
  document.addEventListener('pointerlockchange', () => { if (isLocked()) dragging = false })
  addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement || e.ctrlKey || e.metaKey || e.altKey) return
    if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault()
    if (e.repeat) return
    if (e.code === 'Escape') return onEscape()
    held.add(e.code)
    if (e.code === 'Space') inputState.jump = true
    if (e.code === 'KeyC' || e.code === 'KeyX' || e.code === 'ShiftLeft') inputState.drop = true
    keyActions.get(e.code)?.()
    recomputeMove()
  })
  addEventListener('keyup', (e) => {
    held.delete(e.code)
    recomputeMove()
  })
  // A click on the world takes the cursor; Esc gives it back. Until the lock lands (or where
  // it is refused) dragging turns the camera.
  addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse' || e.target !== canvas) return
    if (e.button === 0) requestLock()
    if (!isLocked()) dragging = true
  })
  addEventListener('pointerup', () => { dragging = false })
  addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || (!dragging && !isLocked())) return
    // Chrome sometimes reports one huge jump right after locking.
    if (Math.abs(e.movementX) > 400 || Math.abs(e.movementY) > 400) return
    inputState.look.dx += e.movementX || 0
    inputState.look.dy += e.movementY || 0
  })
  addEventListener('contextmenu', (e) => e.preventDefault())
  addEventListener('blur', clearInput)
}
