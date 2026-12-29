// Moves one monster's skeleton. Everything is procedural: a pose (body, head and four limb
// targets) is worked out for what the monster is doing, blended with the previous kind of
// pose, and solved with inverse kinematics, so feet and hands really touch floor and pipes.
import { Matrix4, Quaternion, Vector3 } from 'three'
import { HALL } from '../shared/layout.js'
import { worldQuat } from '../avatar/ik.js'
import { MS } from '../shared/rules.js'
import { MONSTER_SCALE, makeMonster } from './model.js'

const TAU = Math.PI * 2
const PIPE_Y = 3.1
const lerp = (a, b, k) => a + (b - a) * k
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v)
const ease = (t) => t * t * (3 - 2 * t)
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt))

// Pose layout: 12 body numbers, then 4 limbs x 9 (target, elbow/knee direction, palm forward).
const HIP = 0 // x y z
const PITCH = 3
const ROLL = 4
const TWIST = 5
const SPINE = 6
const NECK = 7
const HEAD = 8
const HEADYAW = 9
const JAW = 10
const HEADROLL = 11
const LIMB = (i) => 12 + i * 9
const SIZE = 12 + 36

const A = new Vector3()
const B = new Vector3()
const C = new Vector3()
const D = new Vector3()
const N = new Vector3()
const T = new Vector3()
const X = new Vector3()
const Y = new Vector3()
const Z = new Vector3()
const q = new Quaternion()
const pq = new Quaternion()
const bq = new Quaternion()
const m4 = new Matrix4()

function aim(bone, from, to) {
  q.setFromUnitVectors(from, to)
  worldQuat(bone, bq)
  worldQuat(bone.parent, pq)
  bone.quaternion.copy(pq.invert().multiply(q.multiply(bq)))
  bone.updateMatrixWorld(true)
}
function setWorld(bone, quat) {
  worldQuat(bone.parent, pq)
  bone.quaternion.copy(pq.invert().multiply(quat))
}

export class MonsterView {
  constructor(model) {
    Object.assign(this, makeMonster(model))
    this.pose = new Float32Array(SIZE)
    this.from = new Float32Array(SIZE)
    this.out = new Float32Array(SIZE)
    this.kind = ''
    this.blend = 1
    this.blendTime = 0.3
    this.phase = Math.random()
    this.time = Math.random() * 10
    this.lookYaw = 0
    this.fast = 0
    this.first = true
    this.headPos = new Vector3()
    this.onStep = null // fn(limb, strength) for sounds
    this.lastStep = [0, 0, 0, 0]
  }

  // s: { x, y, z, yaw, state, speed, prey: {x,y,z} | null, distance }
  update(dt, s) {
    this.time += dt
    const p = this.pose
    p.fill(0)
    const st = s.state
    let kind = 'floor'
    // Stunned: it keeps the posture it had, without moving.
    if (st === MS.stun) kind = this.kind === 'hang' ? 'hang' : 'floor'
    else if (st === MS.swing || st === MS.dropWarn) kind = 'hang'
    else if (st === MS.warn || st === MS.climb) kind = 'climb'
    else if (st === MS.drop) kind = 'drop'
    else if (st === MS.catch || st === MS.rest) kind = 'eat'
    if (s.scare) kind = 'scare'
    if (kind !== this.kind) {
      this.from.set(this.out)
      this.blend = this.first ? 1 : 0
      this.blendTime = kind === 'eat' ? 0.16 : 0.32
      this.kind = kind
      this.first = false
      this.kindTime = 0
    }
    this.kindTime += dt
    this[kind](p, s, dt)
    this.blend = Math.min(1, this.blend + dt / this.blendTime)
    const k = ease(this.blend)
    for (let i = 0; i < SIZE; i++) this.out[i] = this.from[i] + (p[i] - this.from[i]) * k
    this.apply(s)
    const close = s.distance < 26
    this.near.visible = close
    this.far.visible = !close
  }

  limb(p, i, x, y, z, bx, by, bz, fx, fy, fz) {
    const o = LIMB(i)
    p[o] = x; p[o + 1] = y; p[o + 2] = z
    p[o + 3] = bx; p[o + 4] = by; p[o + 5] = bz
    p[o + 6] = fx; p[o + 7] = fy; p[o + 8] = fz
  }

  // --- On the floor: on all fours, knees high over the back (images 14 and 20) -----------------------
  floor(p, s, dt) {
    const v = s.speed
    const t = this.time
    this.fast = damp(this.fast, clamp01((v - 3) / 3.5), 6, dt)
    const f = this.fast
    const go = clamp01(v / 0.7)
    const stride = lerp(1.25, 2.7, f)
    this.phase = (this.phase + (v / stride) * dt) % 1
    const ph = this.phase
    const hunt = s.state === MS.investigate
    const bob = Math.sin(ph * TAU * 2) * lerp(0.018, 0.075, f) * go
    p[HIP] = Math.sin(ph * TAU) * 0.035 * go
    p[HIP + 1] = lerp(0.5, 0.62, f) + bob + Math.sin(t * 1.9) * 0.012
    p[HIP + 2] = -0.42
    p[PITCH] = lerp(1.5, 1.42, f) + Math.sin(ph * TAU * 2 + 0.8) * 0.13 * f + (hunt ? 0.1 : 0)
    p[ROLL] = Math.sin(ph * TAU) * 0.07 * go
    p[SPINE] = lerp(-0.02, Math.sin(ph * TAU * 2) * 0.16, f)
    p[NECK] = lerp(-0.62, -0.55, f) + (hunt ? 0.55 : 0)
    p[HEAD] = lerp(-0.72, -0.82, f) + Math.sin(t * 2.3) * 0.04 + (hunt ? 0.25 + Math.sin(t * 13) * 0.05 : 0)
    if (s.state === MS.stun) {
      // Sits down and shakes its head.
      p[HIP + 1] = 0.36
      p[HEADROLL] = Math.sin(t * 14) * 0.5
      p[NECK] = 0.1
      p[JAW] = 0.7
    }
    const sweep = s.state === MS.patrol ? Math.sin(t * 0.8) * 0.45 : hunt ? Math.sin(t * 1.7) * 0.75 : 0
    this.lookYaw = damp(this.lookYaw, sweep, 5, dt)
    p[HEADYAW] = this.lookYaw
    if (s.state !== MS.stun) p[HEADROLL] = Math.sin(t * 0.63) * 0.14 * (1 - f)
    if (s.state !== MS.stun) p[JAW] = lerp(0.12 + Math.max(0, Math.sin(t * 1.1)) * 0.08, 0.6 + Math.sin(t * 17) * 0.1, f)
    // Limbs: walk = four beats, chase = bounding pairs.
    for (let i = 0; i < 4; i++) {
      const side = i % 2 ? -1 : 1
      const front = i < 2
      const walkOff = [0, 0.5, 0.75, 0.25][i]
      const runOff = [0, 0.1, 0.5, 0.6][i]
      const c = (ph + lerp(walkOff, runOff, f)) % 1
      const duty = lerp(0.66, 0.46, f)
      const reach = stride * duty * (front ? 0.5 : 0.42)
      let z
      let lift = 0
      if (c < duty) z = lerp(reach, -reach, c / duty)
      else {
        const k = (c - duty) / (1 - duty)
        z = lerp(-reach, reach, ease(k))
        lift = Math.sin(k * Math.PI) * lerp(0.13, 0.3, f)
      }
      const down = c < duty
      if (down && !this.lastStep[i] && go > 0.5) this.onStep?.(i, f)
      this.lastStep[i] = down ? 1 : 0
      z *= go
      lift *= go
      const idle = (1 - go) * Math.sin(t * 0.9 + i * 2) * 0.03
      if (front) this.limb(p, i, side * (0.36 + idle), 0.035 + lift, 0.78 + z * 0.8 + idle, side * 0.95, 0.75, -0.5, side * 0.12, -lift * 1.6, 1)
      else this.limb(p, i, side * 0.42, 0.075 + lift, -0.36 + z * 0.7, side * 0.75, 1.1, 0.55, side * 0.3, -lift * 1.2, 1)
    }
  }

  // --- Under a pipe, one arm at a time (image 19). y = 0 is the pipe ---------------------------------------
  hang(p, s, dt) {
    const v = s.speed
    const warn = s.state === MS.dropWarn
    const t = this.time
    this.phase = (this.phase + (Math.max(0, v) / 2.1) * dt) % 1
    const ph = this.phase
    const w = ph * TAU
    const shake = warn ? Math.sin(t * 34) * 0.03 : 0
    const go = clamp01(v / 0.6)
    p[HIP] = Math.sin(w) * 0.13 * go + shake
    p[HIP + 1] = -1.62 + Math.abs(Math.sin(w)) * 0.1 * go
    p[HIP + 2] = -0.16 + Math.sin(w * 2 + 0.6) * 0.15 * go
    p[PITCH] = 0.2 + Math.sin(w * 2) * 0.2 * go
    p[ROLL] = Math.sin(w) * 0.34 * go + Math.sin(t * 1.3) * 0.05
    p[TWIST] = Math.sin(w) * 0.4 * go
    p[SPINE] = 0.05
    p[NECK] = 0.1
    p[HEAD] = warn ? 0.75 : 0.05 + Math.sin(t * 1.4) * 0.12
    p[HEADYAW] = warn ? 0 : Math.sin(t * 0.7) * 0.5
    p[JAW] = warn ? 0.7 : 0.2 + Math.max(0, Math.sin(t * 0.9)) * 0.2
    for (let i = 0; i < 2; i++) {
      const side = i ? -1 : 1
      const c = (ph + (i ? 0.5 : 0)) % 1
      let z
      let y = -0.02
      if (c < 0.56) z = lerp(0.56, -0.56, c / 0.56)
      else {
        const k = (c - 0.56) / 0.44
        z = lerp(-0.56, 0.56, ease(k))
        y = -Math.sin(k * Math.PI) * 0.75
      }
      if (c < 0.56 && !this.lastStep[i]) this.onStep?.(i, 0.6)
      this.lastStep[i] = c < 0.56 ? 1 : 0
      z = lerp(side * 0.18, z, go)
      this.limb(p, i, y < -0.03 ? side * 0.2 * (-y / 0.75) : 0, y, z, side * 0.8, -0.6, 0.1, 0, 0.45, 0.9)
      const sw = Math.sin(w * 2 - 0.7 + i) * 0.17 * go
      this.limb(p, i + 2, side * 0.17, -2.28 + (i ? 0.12 : 0), 0.02 + sw, side * 0.35, 0.1, 1, side * 0.2, -0.75, 0.8)
    }
  }

  // --- At and on a pillar --------------------------------------------------------------------------------------
  climb(p, s) {
    const t = this.time
    const up = clamp01((s.y - HALL.floorY) / (PIPE_Y - HALL.floorY))
    const warn = s.state === MS.warn
    const w = warn ? t * 9 : t * 8.5
    const h = lerp(0.88, -1.62, ease(clamp01(up * 1.02)))
    p[HIP + 1] = h + (warn ? Math.sin(t * 5) * 0.03 : Math.abs(Math.sin(w)) * 0.05)
    p[HIP + 2] = -0.1
    p[PITCH] = 0.16
    p[ROLL] = Math.sin(w) * 0.12
    p[TWIST] = Math.sin(w) * 0.16
    p[SPINE] = -0.08
    p[NECK] = warn ? -0.35 : -0.2
    p[HEAD] = warn ? -0.45 + Math.sin(t * 21) * 0.05 : -0.3
    p[JAW] = warn ? 0.85 : 0.35
    for (let i = 0; i < 2; i++) {
      const side = i ? -1 : 1
      const c = Math.sin(w + (i ? Math.PI : 0))
      this.limb(p, i, side * 0.3, h + 1.0 + c * (warn ? 0.26 : 0.32), 0.42 + (warn ? Math.max(0, -c) * 0.12 : 0), side * 1, -0.5, -0.3, side * 0.05, 1, 0.25)
      this.limb(p, i + 2, side * 0.34, warn ? 0.075 : h - 0.52 - c * 0.24, warn ? -0.12 : 0.36, side * 1, 0.3, -0.1, side * 0.4, warn ? 0 : 0.7, 0.8)
    }
  }

  drop(p, s) {
    const up = clamp01((s.y - HALL.floorY) / (PIPE_Y - HALL.floorY))
    const h = lerp(0.42, -1.4, up)
    p[HIP + 1] = h
    p[HIP + 2] = -0.2
    p[PITCH] = lerp(1.35, 0.3, up)
    p[NECK] = -0.5
    p[HEAD] = -0.6
    p[JAW] = 0.9
    for (let i = 0; i < 2; i++) {
      const side = i ? -1 : 1
      this.limb(p, i, side * 0.62, lerp(0.04, h + 1.15, up), 0.62, side, 0.6, -0.3, side * 0.3, -0.2, 1)
      this.limb(p, i + 2, side * 0.46, lerp(0.08, h - 0.45, up), 0.1, side * 0.8, 0.8, 0.5, side * 0.3, -0.2, 1)
    }
  }

  // --- It got someone: pins them down and bites ---------------------------------------------------------------------
  eat(p, s) {
    const t = this.time
    const rest = s.state === MS.rest
    const first = clamp01(this.kindTime / 0.28)
    const bite = rest ? Math.max(0, Math.sin(t * 5)) : Math.abs(Math.sin(this.kindTime * 11))
    let d = 1.05
    if (s.prey) d = Math.min(1.4, Math.max(0.75, Math.hypot(s.prey.x - s.x, s.prey.z - s.z) / MONSTER_SCALE))
    if (rest) {
      p[HIP + 1] = 0.48
      p[HIP + 2] = d - 1.25
      p[PITCH] = 1.62
      p[SPINE] = 0.12
      p[NECK] = -0.35 + bite * 0.4
      p[HEAD] = -0.55 + bite * 0.5
    } else {
      // Rears over its prey, face to face, and snaps down again and again.
      p[HIP + 1] = lerp(1.05, 0.9, first) - bite * 0.08
      p[HIP + 2] = d - 1.3 + bite * 0.12
      p[PITCH] = lerp(0.45, 0.92, first) + bite * 0.14
      p[SPINE] = 0.05
      p[NECK] = -0.12 + bite * 0.12
      p[HEAD] = 0.12 + bite * 0.1
    }
    p[HEADYAW] = Math.sin(t * 13) * 0.16
    p[HEADROLL] = Math.sin(t * 9) * 0.25
    p[JAW] = 0.15 + (1 - bite) * 0.95
    const y = rest ? 0.05 : lerp(1.1, 0.55, first)
    for (let i = 0; i < 2; i++) {
      const side = i ? -1 : 1
      this.limb(p, i, side * (rest ? 0.27 : 0.42), y + Math.sin(t * 12 + i * 2) * 0.03, d - 0.02, side, 0.5, -0.4, -side * 0.35, -0.3, 1)
      this.limb(p, i + 2, side * 0.45, 0.075, d - 1.3, side * 0.8, 1, 0.5, side * 0.3, 0, 1)
    }
  }

  // --- A face that jumps at the camera (Scare). y = 0 is eye level -------------------------------------
  scare(p) {
    const t = this.time
    p[HIP + 1] = -0.8 + Math.sin(t * 31) * 0.02
    p[HIP + 2] = -0.35
    p[PITCH] = 0.3
    p[NECK] = -0.12
    p[HEAD] = -0.28
    p[HEADROLL] = Math.sin(t * 27) * 0.16
    p[JAW] = 1.05
    for (let i = 0; i < 2; i++) {
      const side = i ? -1 : 1
      this.limb(p, i, side * 0.5, -0.05 + Math.sin(t * 19 + i) * 0.05, 0.62, side, 0.2, -0.4, -side * 0.3, 0.5, 0.8)
      this.limb(p, i + 2, side * 0.25, -1.9, -0.3, side, 0, 0.6, 0, 0, 1)
    }
  }

  // --- Pose -> skeleton ------------------------------------------------------------------------------------------------
  apply(s) {
    const o = this.out
    const b = this.bones
    const r = this.root
    r.position.set(s.x, s.y, s.z)
    r.rotation.set(0, s.yaw, 0)
    b.hips.position.set(o[HIP], o[HIP + 1], o[HIP + 2])
    b.hips.rotation.set(o[PITCH], o[TWIST], o[ROLL], 'XYZ')
    b.spine.rotation.set(o[SPINE], 0, 0)
    b.chest.rotation.set(o[SPINE], 0, 0)
    b.neck.rotation.set(o[NECK], o[HEADYAW] * 0.4, 0)
    b.head.rotation.set(o[HEAD], o[HEADYAW] * 0.6, o[HEADROLL], 'YXZ')
    b.jaw.rotation.set(o[JAW] * 0.75, 0, 0)
    r.updateMatrixWorld(true)
    for (let i = 0; i < 4; i++) this.solve(i, o, LIMB(i))
    this.headPos.setFromMatrixPosition(b.head.matrixWorld)
  }

  solve(i, o, at) {
    const b = this.bones
    const side = i % 2 ? 'R' : 'L'
    const arm = i < 2
    const up = b[`${arm ? 'armA' : 'legA'}${side}`]
    const low = b[`${arm ? 'armB' : 'legB'}${side}`]
    const end = b[`${arm ? 'hand' : 'foot'}${side}`]
    const m = this.root.matrixWorld
    up.rotation.set(0, 0, 0)
    low.rotation.set(0, 0, 0)
    up.updateMatrixWorld(true)
    T.set(o[at], o[at + 1], o[at + 2]).applyMatrix4(m)
    N.set(o[at + 3], o[at + 4], o[at + 5]).transformDirection(m)
    Z.set(o[at + 6], o[at + 7], o[at + 8]).transformDirection(m)
    // The wrist (ankle) sits a little behind the palm.
    if (arm) T.addScaledVector(Z, -0.07)
    A.setFromMatrixPosition(up.matrixWorld)
    B.setFromMatrixPosition(low.matrixWorld)
    C.setFromMatrixPosition(end.matrixWorld)
    const a = A.distanceTo(B)
    const c = B.distanceTo(C)
    D.subVectors(T, A)
    let d = D.length() || 1e-3
    D.divideScalar(d)
    d = Math.min((a + c) * 0.998, Math.max(Math.abs(a - c) + 0.02, d))
    const cos = Math.max(-1, Math.min(1, (a * a + d * d - c * c) / (2 * a * d)))
    N.addScaledVector(D, -N.dot(D))
    if (N.lengthSq() < 1e-6) N.set(0, 1, 0)
    N.normalize()
    // Knee / elbow, then the end.
    X.copy(D).multiplyScalar(cos).addScaledVector(N, Math.sqrt(1 - cos * cos))
    aim(up, Y.subVectors(B, A).normalize(), X)
    B.setFromMatrixPosition(low.matrixWorld)
    C.setFromMatrixPosition(end.matrixWorld)
    X.copy(A).addScaledVector(D, d).sub(B).normalize()
    aim(low, Y.subVectors(C, B).normalize(), X)
    // Palm or sole: fingers along Z, back of the hand up.
    Y.set(0, 1, 0)
    if (Math.abs(Z.y) > 0.9) Y.copy(Z).setY(0).negate().add(N.set(0, 0.2, 0))
    X.crossVectors(Y, Z).normalize()
    Y.crossVectors(Z, X).normalize()
    if (arm) {
      // Rest: fingers point along +X (left) or -X (right), claws down.
      if (side === 'L') m4.makeBasis(Z, Y, N.crossVectors(Z, Y))
      else m4.makeBasis(N.copy(Z).negate(), Y, D.crossVectors(N, Y))
    } else m4.makeBasis(X, Y, Z)
    setWorld(end, q.setFromRotationMatrix(m4))
  }
}
