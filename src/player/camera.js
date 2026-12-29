// First-person eyes and a close third-person camera, plus everything that moves the view:
// walk bob, hanging sway, landing dip, shake, FOV kick. Reduced motion turns those off.
import { inputState } from '../core/input.js'
import { segmentClear } from '../core/physics.js'
import { CAMERA } from '../config.js'
import { HANG, MOVE, ST } from '../shared/rules.js'

const CAUGHT_DROP = 1.05 // caught: the eyes sink this far ...
export const CAUGHT_EYE = CAMERA.eyeHeight - CAUGHT_DROP // ... to this height above the feet

const view = { yaw: 0, pitch: 0, first: true, sensitivity: 1, reduced: false }
let shake = 0
let dip = 0
let dipV = 0
let fovKick = 0
let bobPhase = 0
let hangK = 0
let clear = 1
let eyeY = null
let roll = 0
let downK = 0
const look = { on: false, x: 0, y: 0, z: 0, k: 0 } // forced look (being caught)
const listeners = new Set()

export const getYaw = () => view.yaw
export const getPitch = () => view.pitch
export const isFirst = () => view.first
export const setCameraSensitivity = (v) => { view.sensitivity = v }
export const setReducedMotion = (on) => { view.reduced = on }
export const syncYaw = (facing) => { view.yaw = facing + Math.PI; view.pitch = 0; eyeY = null }
export function setFirst(on) {
  if (view.first === on) return
  view.first = on
  for (const fn of listeners) fn(on)
}
export const toggleView = () => setFirst(!view.first)
export const onViewChanged = (fn) => { listeners.add(fn); fn(view.first) }
export const addShake = (v) => { shake = Math.min(1, shake + v) }
export const kickFov = (v) => { fovKick = Math.max(fovKick, v) }
export const landDip = (v) => { dipV -= v }
export function lookAt(p) {
  look.on = !!p
  if (p) (look.x = p.x), (look.y = p.y), (look.z = p.z)
}

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v)
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt))
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a))

export function updateCamera(camera, player, dt, time) {
  const m = view.reduced ? 0.15 : 1
  const speed = CAMERA.lookSensitivity * view.sensitivity
  if (!player.frozen && !look.on) {
    view.yaw = wrap(view.yaw - inputState.look.dx * speed)
    view.pitch -= inputState.look.dy * speed
  }
  inputState.look.dx = inputState.look.dy = 0
  view.pitch = view.first ? clamp(view.pitch, -CAMERA.maxPitch, CAMERA.maxPitch) : clamp(view.pitch, CAMERA.third.minPitch, CAMERA.third.maxPitch)

  const p = player.render
  const hanging = player.state === ST.hang || player.state === ST.rescuer
  hangK = damp(hangK, hanging ? 1 : 0, 9, dt)
  dipV += (-dip * 130 - dipV * 15) * dt
  dip += dipV * dt
  shake = Math.max(0, shake - dt * 1.9)
  const flat = Math.hypot(player.velocity.x, player.velocity.z)
  if (player.state === ST.ground) bobPhase += flat * dt * 2.05
  fovKick = Math.max(0, fovKick - dt * 2.4)

  const base = camera.aspect < 1 ? CAMERA.portraitFov : CAMERA.fov
  const rush = player.state === ST.hang ? player.rush * 0.35 : player.state === ST.air ? clamp((-player.velocity.y - 6) / 14, 0, 1) : 0
  const fov = base + CAMERA.fovKick * m * Math.max(rush, fovKick)
  if (Math.abs(camera.fov - fov) > 0.05) {
    camera.fov = damp(camera.fov, fov, 10, dt)
    camera.updateProjectionMatrix()
  }

  if (look.on) {
    const dx = look.x - camera.position.x
    const dy = look.y - camera.position.y
    const dz = look.z - camera.position.z
    const yaw = Math.atan2(-dx, -dz)
    view.yaw = wrap(view.yaw + wrap(yaw - view.yaw) * (1 - Math.exp(-9 * dt)))
    view.pitch = damp(view.pitch, Math.atan2(dy, Math.hypot(dx, dz)), 9, dt)
  }

  const fx = -Math.sin(view.yaw)
  const fz = -Math.cos(view.yaw)
  const rx = -fz
  const rz = fx
  const sw = player.sway
  const side = sw.x * rx + sw.z * rz
  const j = shake * shake * m
  const jx = j * (Math.sin(time * 71) + Math.sin(time * 113)) * 0.03
  const jy = j * (Math.sin(time * 83) + Math.sin(time * 97)) * 0.03
  roll = damp(roll, hanging ? -side * CAMERA.swayRoll * 3 * m : 0, 8, dt)

  // Caught: thrown on your back, looking up at it.
  downK = damp(downK, player.state === ST.caught ? 1 : 0, 9, dt)
  if (view.first || downK > 0.5) {
    // Hanging: the eyes sit lower and a little back, so both hands stay in view.
    const eye = CAMERA.eyeHeight + (HANG.reach - 0.74 - CAMERA.eyeHeight) * hangK
    let y = p.y + eye + dip * m - CAUGHT_DROP * downK
    // Smooth small steps, never falls or jumps.
    if (player.state === ST.ground && eyeY !== null && Math.abs(y - eyeY) < 0.5) y = damp(eyeY, y, 26, dt)
    eyeY = y
    const bob = player.state === ST.ground ? Math.min(1, flat / MOVE.walkSpeed) * CAMERA.bob * m : 0
    const back = 0.34 * hangK
    camera.position.set(
      p.x - fx * back + sw.x * 0.22 * hangK * m + rx * Math.cos(bobPhase) * bob * 0.7 + jx,
      y + Math.abs(Math.sin(bobPhase)) * bob + jy - Math.min(0.12, Math.abs(side) * 0.12) * hangK * m,
      p.z - fz * back + sw.z * 0.22 * hangK * m + rz * Math.cos(bobPhase) * bob * 0.7,
    )
  } else {
    const t = CAMERA.third
    const cp = Math.cos(view.pitch)
    const tx = p.x + rx * t.side
    const ty = p.y + t.height - 0.25 * hangK
    const tz = p.z + rz * t.side
    const bx = tx - fx * cp * t.distance
    const by = ty - Math.sin(view.pitch) * t.distance
    const bz = tz - fz * cp * t.distance
    const hit = segmentClear(tx, ty, tz, bx, by, bz)
    const want = hit < 1 ? Math.max(0.12, hit - 0.08) : 1
    clear = want < clear ? want : damp(clear, want, t.clearEase, dt)
    camera.position.set(tx + (bx - tx) * clear + jx, ty + (by - ty) * clear + jy, tz + (bz - tz) * clear)
  }
  camera.rotation.set(view.pitch + jy * 0.4, view.yaw + jx * 0.4, roll + jx * 0.3, 'YXZ')
}
