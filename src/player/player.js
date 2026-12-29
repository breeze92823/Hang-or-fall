// The local player. Walking and falling run through Rapier's character controller;
// hanging, ladders and scripted moments (rescue, being caught) move the body directly.
// Stepped once per physics tick; `player.render` is the interpolated position to draw.
import { inputState } from '../core/input.js'
import { RAPIER, alpha, onTick, world } from '../core/physics.js'
import { PHYSICS } from '../config.js'
import { HALL, ROOM, layout, laddersOf, pitEnd, pitStart, sectionAt } from '../shared/layout.js'
import { HANG, MOVE, ST } from '../shared/rules.js'
import { netAt, sectionReady } from '../world/world.js'
import { getYaw, syncYaw } from './camera.js'
import { FLOOD, ICE } from '../shared/hazards.js'
import { CHAIN } from '../shared/run.js'
import { tune } from '../game/tune.js'
import { Hands } from './hands.js'

const HALF = MOVE.height / 2
export const player = {
  position: { x: 0, y: 0, z: 0 }, // feet, at the latest tick
  render: { x: 0, y: 0, z: 0 }, // feet, interpolated for this frame
  velocity: { x: 0, y: 0, z: 0 },
  state: ST.ground,
  grounded: true,
  facing: Math.PI,
  // Hanging.
  pipe: null,
  s: 0, // metres along the pipe
  along: 0, // signed speed along it
  rush: 0,
  slip: 0, // s left of a lost grip (Push)
  hands: new Hands(),
  sway: { x: 0, z: 0, vx: 0, vz: 0 }, // how far the body swings out under the hands, m
  ladder: null,
  climb: 0, // ladder travel, for the animation
  stun: 0,
  frozen: false, // windows, ad breaks
  mates: [], // chained teammates { id, x, y, z, hang, dangle } (game/chain.js)
  rope: 0, // m of chain between a dangling player and the pipe
  anchor: null, // the teammate one is dangling from
  hooked: 0, // s left on the safety hook
  gate: false, // the arch is closed until the server has answered (or clearly will not)
}

const listeners = {}
// Events: jump, land(speed), grab, grip, drop, leap, ladder, step, turn, end
export const on = (type, fn) => (listeners[type] ??= []).push(fn)
const emit = (type, data) => listeners[type]?.forEach((fn) => fn(data))

const prev = { x: 0, y: 0, z: 0 }
let body = null
let collider = null
let controller = null
let sinceGround = 0
let jumpQueued = 0
let dropQueued = 0
let noGrab = 0
let skipPipe = -1
let skipTime = 0
let grabBlend = 0
const grabFrom = { x: 0, y: 0, z: 0 }
let hangTime = 0
let pushEnd = 0
let guided = 0 // s left of a jump that is flying at a pipe: the stick steers it less
const guide = { x: 0, z: 0 }
let stride = 0
let modeFirst = () => true
export const bindView = (fn) => { modeFirst = fn }

export function createPlayerBody() {
  body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased())
  collider = world.createCollider(RAPIER.ColliderDesc.capsule(HALF - MOVE.radius, MOVE.radius).setFriction(0), body)
  controller = world.createCharacterController(0.02)
  controller.enableAutostep(PHYSICS.stepHeight, 0.15, false)
  controller.enableSnapToGround(PHYSICS.snapToGround)
  controller.setMaxSlopeClimbAngle((PHYSICS.maxSlope * Math.PI) / 180)
  teleport(ROOM.spawn)
  onTick(step)
}

export function teleport(p, facing = Math.PI, { look = true } = {}) {
  const q = player.position
  q.x = prev.x = player.render.x = p.x
  q.y = prev.y = player.render.y = p.y + 0.02
  q.z = prev.z = player.render.z = p.z
  player.velocity.x = player.velocity.y = player.velocity.z = 0
  letGo()
  player.ladder = null
  player.state = ST.ground
  player.grounded = true
  player.facing = facing
  player.slip = player.stun = 0
  noGrab = 0.2
  jumpQueued = dropQueued = 0
  syncBody()
  if (look) syncYaw(facing)
}

function syncBody() {
  const p = player.position
  const t = { x: p.x, y: p.y + HALF, z: p.z }
  body.setTranslation(t, false)
  body.setNextKinematicTranslation(t)
}

function letGo() {
  player.pipe = null
  player.along = 0
  player.rush = 0
  player.hands.release()
}

const wish = { x: 0, z: 0, m: 0, up: 0 }
function readWish() {
  const yaw = getYaw()
  const mv = inputState.move
  const len = Math.hypot(mv.x, mv.z)
  const k = len > 1 ? 1 / len : 1
  const fx = -Math.sin(yaw)
  const fz = -Math.cos(yaw)
  wish.x = (fx * mv.z - fz * mv.x) * k
  wish.z = (fz * mv.z + fx * mv.x) * k
  wish.m = Math.min(1, len)
  if (player.frozen) wish.x = wish.z = wish.m = 0
}

const TAU = Math.PI * 2
function turnTo(target, rate) {
  const d = Math.atan2(Math.sin(target - player.facing), Math.cos(target - player.facing))
  player.facing = (player.facing + Math.max(-rate, Math.min(rate, d))) % TAU
}

function step(dt) {
  dt *= tune.pace // Hyper: time runs faster, so every jump keeps its shape
  const p = player.position
  prev.x = p.x
  prev.y = p.y
  prev.z = p.z
  // Never fall through a section that is still being built.
  if (!sectionReady(p.z)) return
  readWish()
  if (inputState.jump) {
    if (!player.frozen) jumpQueued = MOVE.jumpBuffer
    inputState.jump = false
  }
  if (inputState.drop) {
    if (!player.frozen) dropQueued = 0.15
    inputState.drop = false
  }
  noGrab = Math.max(0, noGrab - dt)
  skipTime = Math.max(0, skipTime - dt)
  player.stun = Math.max(0, player.stun - dt)
  player.hooked = Math.max(0, player.hooked - dt)

  if (player.state === ST.hang) hangStep(dt)
  else if (player.state === ST.ladder) ladderStep(dt)
  else if (player.state === ST.dangle) dangleStep(dt)
  else if (player.state === ST.ground || player.state === ST.air) moveStep(dt)
  else swayStep(dt, 0, 0) // scripted states are moved by game/rescue.js and game/death.js

  jumpQueued = Math.max(0, jumpQueued - dt)
  if (player.state !== ST.rescuer) dropQueued = Math.max(0, dropQueued - dt)
  if (modeFirst()) turnTo(getYaw() + Math.PI, 14 * dt)
  if (p.y < HALL.floorY - 8) teleport(ROOM.spawn)
}

// --- On foot and in the air ----------------------------------------------------------------
function moveStep(dt) {
  const p = player.position
  const v = player.velocity
  const wet = layout.maze?.flood && p.y < HALL.floorY + 1
  const speed = MOVE.walkSpeed * (player.stun > 0 ? 0.25 : 1) * (wet ? FLOOD.walk : 1)
  guided = player.grounded ? 0 : Math.max(0, guided - dt)
  // A stick held roughly the way you jumped must not bend the jump away from its pipe.
  const steer = guided > 0 && wish.x * guide.x + wish.z * guide.z > 0.55 * wish.m ? 0.06 : 1
  const rate = (!player.grounded ? MOVE.airAccel * steer : wish.m > 0.01 ? MOVE.accel : MOVE.decel) * dt
  const dx = wish.x * speed - v.x
  const dz = wish.z * speed - v.z
  const d = Math.hypot(dx, dz)
  if (player.grounded || wish.m > 0.01) {
    if (d <= rate) (v.x += dx), (v.z += dz)
    else (v.x += (dx / d) * rate), (v.z += (dz / d) * rate)
  }

  sinceGround = player.grounded ? 0 : sinceGround + dt
  let jumped = false
  if (jumpQueued > 0 && sinceGround <= MOVE.coyoteTime && player.stun <= 0) {
    v.y = MOVE.jumpSpeed
    jumpQueued = 0
    sinceGround = 9
    jumped = true
    emit('jump')
  }
  const falling = -v.y
  v.y = Math.max(-MOVE.maxFall, v.y - MOVE.gravity * dt)
  if (player.grounded && !jumped) v.y = Math.max(v.y, -2)

  if (player.gate && p.z > 0 && p.z + v.z * dt < 1.7) {
    v.z = Math.max(0, v.z)
    emit('gate')
  }
  holdBack(p, v)
  const want = { x: v.x * dt, y: v.y * dt, z: v.z * dt }
  controller.computeColliderMovement(collider, want, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS)
  const m = controller.computedMovement()
  const was = player.grounded
  player.grounded = !jumped && controller.computedGrounded()
  if (v.y > 0 && m.y < want.y * 0.5) v.y = 0
  // Lose the speed a wall takes, so a jump along it does not stick.
  if (!player.grounded) {
    if (Math.abs(m.x) < Math.abs(want.x) * 0.3) v.x *= 0.6
    if (Math.abs(m.z) < Math.abs(want.z) * 0.3) v.z *= 0.6
  }
  p.x += m.x
  p.y += m.y
  p.z += m.z
  syncBody()
  player.state = player.grounded ? ST.ground : ST.air
  if (player.grounded && !was) {
    emit('land', falling)
    if (falling > MOVE.hardLanding) player.stun = MOVE.hardLandingStun
    v.y = 0
  }
  const flat = Math.hypot(v.x, v.z)
  if (player.grounded && flat > 1) {
    stride += flat * dt
    if (stride > 1.55) {
      stride = 0
      emit(wet ? 'splash' : 'step', flat)
    }
  }
  if (!modeFirst() && wish.m > 0.05) turnTo(Math.atan2(wish.x, wish.z), 11 * dt)

  if (!player.grounded && noGrab <= 0) tryGrab()
  if (player.state === ST.air && v.y < 0) tryDangle()
  if (player.state !== ST.hang) tryLadder()
}

function tryGrab() {
  const net = netAt(player.position.z)
  if (!net) return
  const { x, y, z } = player.position
  const v = player.velocity
  const skip = skipTime > 0 ? skipPipe : -1
  // Look a little ahead so fast passes still catch.
  const hit = net.nearest(x + v.x * 0.03, y + HANG.reach, z + v.z * 0.03, HANG.grabRadius * tune.grab, HANG.grabUp * tune.grab, HANG.grabDown * tune.grab, skip)
  if (!hit) return
  // On the way up wait for the pipe to come close, so the catch does not yank.
  if (v.y > 2.4 && hit.dy > 0.22) return
  const p = hit.pipe
  player.state = ST.hang
  player.pipe = p
  player.s = hit.s
  const along = v.x * p.dx + v.z * p.dz
  player.along = Math.max(-HANG.rushSpeed, Math.min(HANG.rushSpeed, along * 0.85))
  // Speed across the pipe turns into swing.
  const sw = player.sway
  sw.x = sw.z = 0
  sw.vx = v.x * 0.42
  sw.vz = v.z * 0.42
  grabFrom.x = x
  grabFrom.y = y
  grabFrom.z = z
  grabBlend = 0
  hangTime = 0
  pushEnd = 0
  player.hands.grab(net, p, hit.s, along < 0 ? -1 : 1)
  const impact = Math.hypot(v.x, v.y, v.z)
  v.x = v.y = v.z = 0
  player.grounded = false
  emit('grab', impact)
}

// --- Hanging --------------------------------------------------------------------------------
const out = { x: 0, y: 0, z: 0 }
function hangStep(dt) {
  const net = netAt(player.position.z)
  if (!net || !player.pipe) {
    player.state = ST.air
    letGo()
    return
  }
  hangTime += dt
  player.slip = Math.max(0, player.slip - dt)
  const slipping = player.slip > 0
  let pipe = player.pipe
  const wx = slipping ? 0 : wish.x
  const wz = slipping ? 0 : wish.z
  const m = slipping ? 0 : wish.m
  const along = wx * pipe.dx + wz * pipe.dz

  // Which way along the pipe?
  let target = Math.abs(along) > 0.3 * m ? Math.sign(along) * Math.min(1, m * (0.55 + 0.6 * Math.abs(along))) : 0
  // Asking for a side pipe close by: carry on to its joint.
  if (m > 0.3 && Math.abs(along) < 0.62) {
    for (const [node, dist, sign] of [[pipe.A, player.s, -1], [pipe.B, pipe.len - player.s, 1]]) {
      if (dist < 0.02 || dist > 1.25 || node.type !== 'j') continue
      if (bestExit(node, pipe, wx, wz, 0.62)) target = sign * m
    }
  }
  const moving = Math.abs(target) > 0.05
  player.rush = moving && Math.sign(target) === Math.sign(player.along) ? Math.min(1, player.rush + dt / HANG.rushTime) : Math.max(0, player.rush - dt * 3)
  const load = player.mates.some((q) => q.dangle) ? CHAIN.drag : 1 // a teammate hangs on you
  const top = (HANG.speed + (HANG.rushSpeed - HANG.speed) * player.rush) * load * (pipe.ice ? ICE.faster : 1)
  const goal = target * top
  const rate = (pipe.ice ? (moving ? ICE.accel : ICE.decel) : moving ? HANG.accel : HANG.decel) * dt
  const before = player.along
  player.along += Math.max(-rate, Math.min(rate, goal - player.along))

  // The pull of each arm: a little surge per grip.
  const hands = player.hands
  // The chain ends here: wait for the others.
  if (player.along) {
    const sx = pipe.dx * Math.sign(player.along)
    const sz = pipe.dz * Math.sign(player.along)
    for (const q of player.mates) {
      const ox = player.position.x - q.x
      const oz = player.position.z - q.z
      if (Math.hypot(ox, oz) > CHAIN.length && ox * sx + oz * sz > 0.05) {
        if (Math.abs(player.along) > 1) emit('taut')
        player.along = 0
      }
    }
  }
  player.s += player.along * (0.86 + 0.28 * hands.pulse) * dt

  // Joints and ends.
  const atB = player.s >= pipe.maxS
  if (atB || player.s <= pipe.minS) {
    const node = atB ? pipe.B : pipe.A
    const over = atB ? player.s - pipe.maxS : pipe.minS - player.s
    player.s = atB ? pipe.maxS : pipe.minS
    if (node.type === 'j') {
      const ex = m > 0.1 ? bestExit(node, pipe, wx, wz, HANG.turnDot) : null
      const back = m > 0.1 ? -(atB ? 1 : -1) * along : 0
      if (ex && ex.dot > back) {
        const speed = Math.abs(player.along)
        const straight = Math.abs(ex.pipe.dx * pipe.dx + ex.pipe.dz * pipe.dz) > 0.5
        const from = ex.pipe.A === node
        pipe = player.pipe = ex.pipe
        player.s = from ? ex.pipe.minS + over : ex.pipe.maxS - over
        player.along = (from ? 1 : -1) * speed * (straight ? 1 : 0.8)
        if (!straight) {
          player.rush *= 0.5
          emit('turn')
        }
      } else player.along = 0
    } else {
      // An open end: stop, swing a little, and step off by itself if a platform is right below.
      if (Math.abs(player.along) > 0.5) {
        player.sway.vx += pipe.dx * player.along * 0.35
        player.sway.vz += pipe.dz * player.along * 0.35
        emit('end')
      }
      player.along = 0
      if (moving && node.type === 'e') pushEnd += dt
      if (pushEnd > 0.22 && overPlatform()) return release(1.4)
    }
  } else pushEnd = 0

  // Place the body under the hands.
  net.pointAt(pipe, player.s, out)
  const p = player.position
  grabBlend = Math.min(1, grabBlend + dt / HANG.grabTime)
  const k = 1 - (1 - grabBlend) ** 3
  p.x = grabFrom.x + (out.x - grabFrom.x) * k
  p.y = grabFrom.y + (out.y - HANG.reach - grabFrom.y) * k
  p.z = grabFrom.z + (out.z - grabFrom.z) * k
  if (grabBlend >= 1) (p.x = out.x), (p.y = out.y - HANG.reach), (p.z = out.z)
  player.velocity.x = pipe.dx * player.along
  player.velocity.z = pipe.dz * player.along
  player.velocity.y = 0
  syncBody()

  const g = hands.update(dt, net, pipe, player.s, player.along)
  if (g >= 0) {
    emit('grip', Math.abs(player.along))
    // Each grip rocks the body forward a touch.
    const kick = Math.abs(player.along) > 0.5 ? 0.3 : 0
    player.sway.vx += pipe.dx * Math.sign(player.along) * kick
    player.sway.vz += pipe.dz * Math.sign(player.along) * kick
  }
  const acc = (player.along - before) / dt
  swayStep(dt, pipe.dx * acc, pipe.dz * acc)

  if (!modeFirst()) {
    const a = Math.abs(player.along) > 0.3 ? Math.atan2(pipe.dx * player.along, pipe.dz * player.along) : m > 0.3 ? Math.atan2(wx, wz) : player.facing
    turnTo(a, 9 * dt)
  }

  if (player.hooked > 0) {
    // Clipped on: neither a slip nor a wrong button lets go.
    if (dropQueued > 0 || jumpQueued > 0) emit('hooked')
    dropQueued = jumpQueued = 0
    player.slip = 0
    return
  }
  if (dropQueued > 0 && hangTime > 0.1) {
    dropQueued = 0
    emit('drop')
    return release(0)
  }
  if (jumpQueued > 0 && hangTime > 0.09 && !slipping) {
    jumpQueued = 0
    leap(net)
  }
}

// The pipe at `node` that best matches the stick, or null.
function bestExit(node, current, wx, wz, min) {
  let best = null
  for (const q of node.pipes) {
    if (q === current || q.off) continue
    const s = q.A === node ? 1 : -1
    const dot = (q.dx * wx + q.dz * wz) * s
    if (dot > min && (!best || dot > best.dot)) best = { pipe: q, dot }
  }
  return best
}

function overPlatform() {
  const s = sectionAt(player.position.z)
  return s.kind === 'hall' && (player.position.z > pitStart(s) + 0.4 || player.position.z < pitEnd(s) - 0.4)
}

// Lets go without jumping. `push` = forward speed (stepping off over a platform).
function release(push) {
  const pipe = player.pipe
  const dir = player.along || (wish.x * pipe.dx + wish.z * pipe.dz)
  const v = player.velocity
  v.x = push ? pipe.dx * Math.sign(dir) * push : pipe.dx * player.along * 0.5
  v.z = push ? pipe.dz * Math.sign(dir) * push : pipe.dz * player.along * 0.5
  v.y = 0
  skipPipe = pipe.id
  noGrab = HANG.dropRegrabDelay
  letGo()
  player.state = ST.air
  sinceGround = 9
}

function leap(net) {
  const pipe = player.pipe
  const p = player.position
  // Where to: the stick, or straight ahead of the camera.
  const yaw = getYaw()
  let dx = wish.m > 0.25 ? wish.x / Math.hypot(wish.x, wish.z) : -Math.sin(yaw)
  let dz = wish.m > 0.25 ? wish.z / Math.hypot(wish.x, wish.z) : -Math.cos(yaw)
  let speed = HANG.jumpForward
  const aim = aimJump(net, pipe, p, dx, dz)
  guided = 0
  if (aim) {
    dx = aim.dx
    dz = aim.dz
    speed = aim.speed
    guided = 0.8
    guide.x = dx
    guide.z = dz
  }
  const v = player.velocity
  v.x = dx * speed
  v.z = dz * speed
  v.y = HANG.jumpUp
  skipPipe = pipe.id
  skipTime = 0.5
  noGrab = HANG.jumpRegrabDelay
  letGo()
  player.state = ST.air
  sinceGround = 9
  if (!modeFirst()) player.facing = Math.atan2(dx, dz)
  emit('leap')
}

// Aim help: if the jump points roughly at a pipe in reach, land on it exactly.
function aimJump(net, from, p, dx, dz) {
  const hy = p.y + HANG.reach
  let best = null
  for (const q of net.pipes) {
    if (q === from || q.off) continue
    for (const probe of [2.2, 3.2, 4.0]) {
      const s = Math.min(q.maxS, Math.max(q.minS, (p.x + dx * probe - q.A.x) * q.dx + (p.z + dz * probe - q.A.z) * q.dz))
      const tx = q.A.x + q.dx * s - p.x
      const tz = q.A.z + q.dz * s - p.z
      const d = Math.hypot(tx, tz)
      if (d < 1.3 || d > 4.05) continue
      const dot = (tx * dx + tz * dz) / d
      if (dot < tune.aimDot) continue
      const dy = net.heightAt(q, s) - hy
      const disc = HANG.jumpUp ** 2 - 2 * MOVE.gravity * dy
      if (disc < 0) continue
      const t = (HANG.jumpUp + Math.sqrt(disc)) / MOVE.gravity
      const speed = d / t
      if (speed > HANG.jumpForward * 1.28) continue
      const score = (1 - dot) * 6 + d * 0.12
      if (!best || score < best.score) best = { score, dx: tx / d, dz: tz / d, speed: Math.max(2.6, speed) }
    }
  }
  return best
}

// Damped pendulum under the hands, driven by the body's own speed changes.
function swayStep(dt, ax, az) {
  const s = player.sway
  s.vx += (-s.x * 11 - s.vx * 2.1 - ax * 0.1) * dt
  s.vz += (-s.z * 11 - s.vz * 2.1 - az * 0.1) * dt
  s.x = Math.max(-0.75, Math.min(0.75, s.x + s.vx * dt))
  s.z = Math.max(-0.75, Math.min(0.75, s.z + s.vz * dt))
}

// --- Chained -----------------------------------------------------------------------------------
// Takes away the part of the speed that would stretch a chain past its length.
function holdBack(p, v) {
  for (const q of player.mates) {
    const ox = p.x - q.x
    const oz = p.z - q.z
    const d = Math.hypot(ox, oz)
    if (d < CHAIN.length) continue
    const out = (v.x * ox + v.z * oz) / d
    if (out > 0) (v.x -= (out * ox) / d), (v.z -= (out * oz) / d)
  }
}
// Falling with a teammate above on a pipe: the chain catches you.
function tryDangle() {
  for (const q of player.mates) {
    if (!q.hang) continue
    const p = player.position
    const drop = q.y + HANG.reach - p.y
    if (drop < CHAIN.dangle + HANG.reach || Math.hypot(p.x - q.x, p.z - q.z) > CHAIN.length + 1) continue
    player.state = ST.dangle
    player.anchor = q.id
    player.rope = CHAIN.dangle
    player.sway.vx = (p.x - q.x) * 0.5
    player.sway.vz = (p.z - q.z) * 0.5
    player.velocity.x = player.velocity.y = player.velocity.z = 0
    emit('dangle')
    return
  }
}
// Hanging on the chain: forward (or Jump held) climbs up to the teammate's pipe.
function dangleStep(dt) {
  const q = player.mates.find((o) => o.id === player.anchor)
  const p = player.position
  if (!q || !q.hang) return resumeFall()
  if (inputState.move.z > 0.3 && !player.frozen) player.rope -= CHAIN.climb * dt
  swayStep(dt, 0, 0)
  const k = 1 - Math.exp(-7 * dt)
  p.x += (q.x + player.sway.x - p.x) * k
  p.z += (q.z + player.sway.z - p.z) * k
  p.y += (q.y - player.rope - p.y) * k
  player.climb += dt * (inputState.move.z > 0.3 ? 1 : 0)
  syncBody()
  if (player.rope > 0.35) return
  // Up: take the pipe right beside them.
  const net = netAt(p.z)
  const at = net?.nearest(q.x, q.y + HANG.reach, q.z, 1.2, 1.2, 1.2)
  if (!at) return
  const side = at.s + 0.9 < at.pipe.maxS ? at.s + 0.9 : Math.max(at.pipe.minS, at.s - 0.9)
  hangAt(at.pipe, side)
  emit('grab', 3)
}

// --- Ladders ----------------------------------------------------------------------------------
function tryLadder() {
  const p = player.position
  const s = sectionAt(p.z)
  if (s.kind !== 'hall' || p.y > -0.7 || wish.m < 0.2) return
  for (const l of laddersOf(s)) {
    const gap = (p.z - l.z) * l.out
    if (Math.abs(p.x - l.x) > 0.75 || gap < 0 || gap > 0.95) continue
    if (wish.z * -l.out < 0.35) continue
    player.state = ST.ladder
    player.ladder = l
    player.velocity.x = player.velocity.y = player.velocity.z = 0
    emit('ladder')
    return
  }
}

function ladderStep(dt) {
  const p = player.position
  const l = player.ladder
  // Pushing toward the wall climbs, pulling away goes down (or lets go at the bottom).
  const up = wish.z * -l.out
  const vy = (Math.abs(up) > 0.2 ? Math.sign(up) * Math.max(0.5, Math.abs(up)) : 0) * MOVE.climbSpeed
  p.x += (l.x - p.x) * Math.min(1, dt * 12)
  if (p.y < 0.03) p.z += (l.z + l.out * 0.52 - p.z) * Math.min(1, dt * 12)
  p.y += vy * dt
  player.velocity.y = vy
  const was = Math.floor(player.climb / 0.66)
  player.climb += vy * dt
  if (Math.floor(player.climb / 0.66) !== was) emit('step', 0)
  player.facing = l.out > 0 ? Math.PI : 0
  if (p.y >= 0.03) {
    // Over the edge.
    p.y = 0.03
    p.z += -l.out * 4.2 * dt
    if ((p.z - l.z) * l.out < -0.55) {
      player.state = ST.ground
      player.ladder = null
      player.grounded = true
      emit('land', 1)
    }
  } else if (p.y <= HALL.floorY + 0.02) {
    p.y = HALL.floorY + 0.02
    if (up < -0.2) return leaveLadder(0)
  }
  syncBody()
  if (jumpQueued > 0) {
    jumpQueued = 0
    leaveLadder(3.2)
  }
}

function leaveLadder(push) {
  const l = player.ladder
  player.state = ST.air
  player.ladder = null
  player.grounded = false
  player.velocity.z = l.out * push
  player.velocity.y = push ? 2 : 0
  noGrab = 0.3
}

// --- For game code ---------------------------------------------------------------------------
// Puts the player on a pipe (end of a rescue).
export function hangAt(pipe, s) {
  const net = netAt(player.position.z)
  if (!net) return
  player.state = ST.hang
  player.grounded = false
  player.pipe = pipe
  player.s = s
  player.along = 0
  grabBlend = 1
  hangTime = 0
  player.velocity.x = player.velocity.y = player.velocity.z = 0
  player.hands.grab(net, pipe, s, 1)
}
// Moves the body directly (scripted states).
export function place(x, y, z) {
  player.position.x = x
  player.position.y = y
  player.position.z = z
  syncBody()
}
export function setScripted(state) {
  if (state !== ST.rescuer) letGo()
  player.hooked = 0
  player.ladder = null
  player.state = state
  player.velocity.x = player.velocity.y = player.velocity.z = 0
}
export function resumeFall() {
  player.state = ST.air
  player.grounded = false
  noGrab = 0.4
}
// The monster saw you move on red: both hands come off.
export function loseGrip() {
  if (player.state !== ST.hang || player.hooked > 0) return
  release(0)
  noGrab = 2.2
}
export function slipGrip(t, fromX = 0, fromZ = 0) {
  if (player.state !== ST.hang) return
  player.slip = t
  player.along = 0
  const d = Math.hypot(fromX, fromZ) || 1
  player.sway.vx += (fromX / d) * 3.4
  player.sway.vz += (fromZ / d) * 3.4
}
// Did the player press Drop while a scripted state ignores it?
export function takeDrop() {
  const on = dropQueued > 0
  dropQueued = 0
  return on
}

// Once per frame after the physics ticks.
export function interpolate() {
  const p = player.position
  const r = player.render
  // A teleport must not be smeared over a frame.
  const far = Math.abs(p.x - prev.x) + Math.abs(p.y - prev.y) + Math.abs(p.z - prev.z) > 3
  const a = far ? 1 : alpha
  r.x = prev.x + (p.x - prev.x) * a
  r.y = prev.y + (p.y - prev.y) * a
  r.z = prev.z + (p.z - prev.z) * a
}

