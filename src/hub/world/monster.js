// The thing in the wall: one skinned mesh, animated by code. It breathes, blinks, follows
// whoever is close with head and eyes, flexes its fingers and now and then leans in.
// Two climbers hang from the pipe beside it.
import { Bone, BufferAttribute, BufferGeometry, CylinderGeometry, Group, IcosahedronGeometry, Matrix4, Mesh, MeshBasicMaterial, MeshPhongMaterial, Quaternion, Skeleton, SkinnedMesh, SphereGeometry, Vector3 } from 'three'
import { CharacterView } from '../../avatar/characterView.js'
import { loadBaseCharacter } from '../../avatar/character.js'
import { HANG, ST } from '../../shared/rules.js'
import { HALL } from '../shared/layout.js'
import { Batch, full, mat } from './kit.js'

const UP = new Vector3(0, 1, 0)
const v = new Vector3()
const w = new Vector3()
const q = new Quaternion()
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt))
const wob = (x, y, z) => Math.sin(x * 5.1 + y * 3.3) * 0.5 + Math.sin(y * 7.7 - z * 4.1 + 1.3) * 0.3 + Math.sin(z * 9.3 + x * 8.1) * 0.2

export class HubMonster {
  constructor(scene, own, quality) {
    const root = (this.root = new Group())
    root.position.set(0, 0, HALL.hz)
    root.rotation.y = Math.PI // local +z looks into the hall, +x is the viewer's right
    scene.add(root)
    this.time = 0
    this.blink = 2
    this.shut = 0
    this.moment = 9
    this.lean = 0
    this.look = { yaw: 0, pitch: 0 }
    this.bones = []
    const P = []
    const N = []
    const C = []
    const SI = []
    const I = []
    const detail = quality.low ? 3 : 4
    const bone = (parent, at) => {
      const b = new Bone()
      b.userData.at = new Vector3(...at)
      b.position.copy(b.userData.at).sub(parent ? parent.userData.at : ZERO)
      ;(parent ?? root).add(b)
      b.userData.i = this.bones.push(b) - 1
      return b
    }
    // Adds a lumpy shape in model space, moved by one bone.
    const lump = (geo, M, b, rough = 0.06, freq = 1) => {
      const base = P.length / 3
      const pa = geo.attributes.position
      geo.computeVertexNormals()
      const na = geo.attributes.normal
      for (let i = 0; i < pa.count; i++) {
        v.fromBufferAttribute(pa, i).applyMatrix4(M)
        w.fromBufferAttribute(na, i).transformDirection(M)
        const k = wob(v.x * freq * 1.7, v.y * freq * 1.7, v.z * freq * 1.7)
        v.addScaledVector(w, k * rough)
        P.push(v.x, v.y, v.z)
        N.push(w.x, w.y, w.z)
        const s = 0.75 + k * 0.5
        C.push(s, s * 0.94, s * 0.86)
        SI.push(b.userData.i, 0, 0, 0)
      }
      if (geo.index) for (let i = 0; i < geo.index.count; i++) I.push(base + geo.index.getX(i))
      else for (let i = 0; i < pa.count; i++) I.push(base + i)
    }
    const ball = (b, x, y, z, rx, ry, rz, rough, freq) => { const g = smoothIco(detail); lump(g, mat(x, y, z, 0, 0, 0, rx, ry, rz), b, rough, freq); g.dispose() }
    const limb = (b, a, c, r0, r1, rough = 0.03) => {
      v.set(c[0] - a[0], c[1] - a[1], c[2] - a[2])
      const len = v.length()
      q.setFromUnitVectors(UP, v.normalize())
      const M = new Matrix4().compose(new Vector3((a[0] + c[0]) / 2, (a[1] + c[1]) / 2, (a[2] + c[2]) / 2), q.clone(), ONE)
      const g = new CylinderGeometry(r1, r0, len, 11, 5)
      lump(g, M, b, rough, 2.4)
      g.dispose()
      const s = new SphereGeometry(r0 * 1.12, 10, 8)
      lump(s, mat(...a), b, rough, 2.4)
      s.dispose()
    }
    const spike = (b, a, c, r) => limb(b, a, c, r, 0.012, 0.01)

    const body = (this.body = bone(null, [0, 6.7, -1.6]))
    ball(body, 0, 6.75, -1.7, 2.15, 1.35, 1.5, 0.16, 1.2)
    ball(body, -1.35, 6.85, -1.0, 0.85, 0.75, 0.8, 0.12, 1.6)
    ball(body, 1.35, 6.8, -1.0, 0.85, 0.75, 0.8, 0.12, 1.6)
    ball(body, 0.1, 7.55, -1.25, 1.15, 0.75, 0.9, 0.16, 1.7)
    for (let i = 0; i < 16; i++) { const a = -1.35 + i * 0.18; const r = 1.0 + (i % 3) * 0.22; spike(body, [a * 1.25, 7.35 + Math.cos(a) * 0.62, -1.1 - (i % 2) * 0.5], [a * 1.5, 7.35 + Math.cos(a) * 0.62 + 0.42 * r, -1.0 - (i % 2) * 0.6], 0.13) }
    const head = (this.head = bone(body, [0.05, 6.35, -0.35]))
    ball(head, 0.05, 6.42, 0.05, 0.98, 0.7, 0.72, 0.05, 1.9)
    ball(head, 0.05, 6.1, 0.22, 0.78, 0.42, 0.55, 0.04, 2.2) // jaw
    ball(head, 0.05, 6.86, -0.22, 0.7, 0.4, 0.6, 0.09, 2.4)
    for (const s of [-1, 1]) ball(head, 0.05 + s * 0.4, 6.72, 0.52, 0.3, 0.12, 0.2, 0.03, 3) // brows
    for (let i = 0; i < 9; i++) spike(head, [-0.55 + i * 0.15, 6.98 + (i % 2) * 0.08, -0.15], [-0.75 + i * 0.2, 7.34 + (i % 3) * 0.1, -0.35], 0.09)

    // Arms: one flung up with spread fingers, one hooked over the broken edge.
    this.arms = [
      this.arm(body, bone, limb, [[-1.65, 7.05, -0.75], [-2.35, 6.75, 0.35], [-2.5, 7.75, 0.62]], 1),
      this.arm(body, bone, limb, [[1.65, 6.95, -0.75], [2.05, 6.45, 0.75], [1.25, 5.25, 0.85]], -1),
    ]

    const g = own(new BufferGeometry())
    g.setAttribute('position', new BufferAttribute(new Float32Array(P), 3))
    g.setAttribute('normal', new BufferAttribute(new Float32Array(N), 3))
    g.setAttribute('color', new BufferAttribute(new Float32Array(C), 3))
    g.setAttribute('skinIndex', new BufferAttribute(new Uint8Array(SI), 4))
    const SW = new Float32Array(SI.length)
    for (let i = 0; i < SW.length; i += 4) SW[i] = 1
    g.setAttribute('skinWeight', new BufferAttribute(SW, 4))
    g.setIndex(I)
    // Normals after the lumps, shared between touching vertices of each part.
    g.computeVertexNormals()
    this.material = own(new MeshPhongMaterial({ color: '#2a231c', specular: '#5b5246', shininess: 26, vertexColors: true }))
    const mesh = new SkinnedMesh(g, this.material)
    mesh.frustumCulled = false
    root.add(mesh)
    root.updateMatrixWorld(true)
    this.skeleton = new Skeleton(this.bones)
    mesh.bind(this.skeleton, mesh.matrixWorld)

    // Eyes and grin.
    const white = own(new MeshBasicMaterial({ color: '#f4f1e6' }))
    const dark = own(new MeshBasicMaterial({ color: '#070605' }))
    const eg = own(new SphereGeometry(1, 20, 14))
    this.eyes = [-1, 1].map((s) => {
      const e = new Group()
      e.position.set(0.0 + s * 0.4, 0.15, 1.12).add(new Vector3(0, 0, -0.02))
      const ball = new Mesh(eg, white)
      ball.scale.set(0.19, 0.2, 0.1)
      const pupil = new Mesh(eg, dark)
      pupil.scale.set(0.062, 0.066, 0.03)
      pupil.position.z = 0.09
      const socket = new Mesh(eg, dark)
      socket.scale.set(0.25, 0.26, 0.08)
      socket.position.z = -0.05
      e.add(socket, ball, pupil)
      e.userData = { pupil, ball }
      head.add(e)
      return e
    })
    const grin = new Batch(full)
    const at = (t) => [t * 0.52 + 0.02, -0.27 + t * t * 0.17 + t * 0.045, 1.2 - t * t * 0.3]
    for (let i = 0; i < 14; i++) { const a = at(-1 + i / 6.5 - 1 / 13); const b2 = at(-1 + (i + 1) / 6.5 - 1 / 13); grin.rod(a, b2, 0.075, '#0a0605') }
    for (let i = 0; i < 13; i++) {
      const [x, y, z] = at(-0.92 + (i / 12) * 1.84)
      grin.cyl(x, y + 0.02, z + 0.055, 0.036, 0.022 + (i % 3) * 0.006, 0.1, i % 4 ? '#e9e2c8' : '#cfc49c', { seg: 6, rz: (i % 2 ? 0.12 : -0.1) })
    }
    const gm = own(new MeshBasicMaterial({ vertexColors: true }))
    this.grin = grin.mesh(gm)
    own(this.grin.geometry)
    // Batch colours are square roots: square them here once.
    const ca = this.grin.geometry.attributes.color
    for (let i = 0; i < ca.array.length; i++) ca.array[i] = (ca.array[i] * ca.array[i]) / 217
    this.grin.matrixAutoUpdate = true
    head.add(this.grin)

    // The two climbers.
    this.climbers = []
    for (const [x, tint, seed] of [[3.45, ['#ffffff', '#ffffff'], 0], [-3.4, ['#ffffff', '#c3d2ff'], 2.4]]) {
      const view = new CharacterView()
      this.root.parent.add(view.group)
      const s = { x, y: 8.3 - HANG.reach, z: HALL.hz + 1.0, yaw: Math.PI, state: ST.hang, grounded: false, speed: 0, vy: 0, sway: { x: 0, z: 0, vx: 0, vz: 0 }, hands: [new Vector3(x + 0.24, 8.3, HALL.hz + 1), new Vector3(x - 0.24, 8.3, HALL.hz + 1)], climb: 0, pitch: 0 }
      this.climbers.push({ view, s, seed })
      void loadBaseCharacter().then((model) => {
        if (this.dead) return
        model.traverse((o) => { if (o.material?.color) { o.material = own(o.material.clone()); o.material.color.set(tint[1]) } })
        view.setModel(model)
      })
    }
  }

  arm(body, bone, limb, [s, e, h], up) {
    const upper = bone(body, s)
    const fore = bone(upper, e)
    const hand = bone(fore, h)
    limb(upper, s, e, 0.42, 0.24, 0.07)
    limb(fore, e, h, 0.25, 0.15, 0.05)
    limb(hand, h, [h[0], h[1] + up * 0.22, h[2] + 0.05], 0.24, 0.2, 0.03)
    const fingers = []
    for (let i = 0; i < 5; i++) {
      const a = (i - 2) * 0.42
      const len = [0.5, 0.72, 0.8, 0.7, 0.46][i]
      const b0 = [h[0] + Math.sin(a) * 0.17, h[1] + up * (0.2 + Math.cos(a) * 0.08), h[2] + 0.06]
      const b1 = [b0[0] + Math.sin(a) * len * 0.62, b0[1] + up * Math.cos(a) * len * 0.72, b0[2] + 0.12]
      const b2 = [b1[0] + Math.sin(a * 0.7) * len * 0.42, b1[1] + up * Math.cos(a * 0.7) * len * 0.7, b1[2] + (up > 0 ? 0.16 : -0.02)]
      const f0 = bone(hand, b0)
      const f1 = bone(f0, b1)
      limb(f0, b0, b1, 0.085, 0.06, 0.018)
      limb(f1, b1, b2, 0.062, 0.03, 0.012)
      limb(f1, b2, [b2[0] + Math.sin(a) * 0.04, b2[1] + up * 0.2, b2[2] + 0.03], 0.034, 0.004, 0)
      fingers.push([f0, f1])
    }
    return { upper, fore, hand, fingers, up }
  }

  // bodies: everybody in the hall. Returns 'lean' | 'blink' | '' for sound, dust and shake.
  update(dt, bodies, calm) {
    const t = (this.time += dt)
    let event = ''
    // Whoever is closest, if close at all.
    let best = null
    let bd = 17
    for (const b of bodies) { const d = Math.hypot(b.x, HALL.hz - b.z); if (d < bd) { bd = d; best = b } }
    let yaw = Math.sin(t * 0.23) * 0.35
    let pitch = 0.12 + Math.sin(t * 0.31) * 0.06
    if (best) {
      const dx = -best.x // world to local: turned round
      const dz = Math.max(1.2, HALL.hz - best.z)
      yaw = Math.max(-0.62, Math.min(0.62, Math.atan2(dx, dz)))
      pitch = Math.max(-0.1, Math.min(0.5, Math.atan2(6.3 - (best.y + 1.4), Math.hypot(dx, dz)) * 0.75))
    }
    this.look.yaw = damp(this.look.yaw, yaw, 2.6, dt)
    this.look.pitch = damp(this.look.pitch, pitch, 2.6, dt)
    // Now and then it leans in: sooner when there is somebody to scare.
    this.moment -= dt * (best && bd < 9 ? 1.6 : 1)
    if (this.moment < 0) { this.moment = 16 + Math.random() * 16; this.leanT = 0; event = 'lean' }
    if (this.leanT !== undefined && this.leanT < 1) {
      this.leanT += dt / 2.6
      const k = Math.min(1, this.leanT)
      this.lean = Math.sin(Math.min(1, k * 2.6) * Math.PI * 0.5) * (k < 0.45 ? 1 : 1 - (k - 0.45) / 0.55)
      if (calm) this.lean *= 0.35
    } else this.lean = 0
    const breath = Math.sin(t * 1.25)
    this.body.scale.set(1 + breath * 0.012, 1 + breath * 0.03, 1 + breath * 0.02)
    this.body.position.set(0, 6.7 + breath * 0.035 - this.lean * 0.12, -1.6 + this.lean * 0.5)
    this.body.rotation.set(this.lean * 0.1, this.look.yaw * 0.14, Math.sin(t * 0.5) * 0.012)
    this.head.rotation.set(this.look.pitch * 0.85 + this.lean * 0.08, this.look.yaw * 0.8, Math.sin(t * 0.41) * 0.07 + this.lean * 0.16)
    this.head.scale.setScalar(1 + this.lean * 0.06)
    this.grin.scale.y = 1 + this.lean * 0.45 + breath * 0.03
    // Eyes run ahead of the head.
    this.blink -= dt
    if (this.blink < 0) { this.blink = 1.8 + Math.random() * 4; this.shut = 1; event ||= 'blink' }
    this.shut = Math.max(0, this.shut - dt * 6.5)
    const open = 1 - Math.sin(this.shut * Math.PI) * 0.94
    const wide = 1 + this.lean * 0.25
    for (const e of this.eyes) {
      e.scale.set(wide, open * wide, 1)
      e.userData.pupil.position.x = Math.max(-0.085, Math.min(0.085, (yaw - this.look.yaw * 0.8) * 0.16 + Math.sin(t * 0.9) * 0.008))
      e.userData.pupil.position.y = Math.max(-0.08, Math.min(0.08, -(pitch - this.look.pitch * 0.85) * 0.16))
    }
    this.arms.forEach((a, k) => {
      const s = Math.sin(t * 0.8 + k * 2)
      a.upper.rotation.set(s * 0.035 + this.lean * (k ? 0.1 : -0.16), 0, Math.sin(t * 0.6 + k) * 0.03)
      a.fore.rotation.set(s * 0.05, 0, Math.sin(t * 0.7 + k * 3) * 0.05 + (k ? 0.1 : -0.08) * this.lean)
      a.hand.rotation.set(Math.sin(t * 0.9 + k) * 0.1, 0, Math.sin(t * 0.55 + k) * 0.1)
      a.fingers.forEach(([f0, f1], i) => {
        const c = (0.5 + 0.5 * Math.sin(t * 1.5 - i * 0.55 + k * 1.7)) * 0.34 + this.lean * 0.3
        f0.rotation.x = a.up * c * 0.7
        f1.rotation.x = a.up * c
      })
    })
    this.odd = !this.odd
    this.owed = (this.owed ?? 0) + dt
    if (this.odd) {
      for (const c of this.climbers) {
        const p = t * 1.5 + c.seed
        const s = c.s.sway
        s.x = Math.sin(p) * 0.16
        s.z = Math.cos(p * 0.8) * 0.12 + this.lean * 0.1
        c.view.update(this.owed, c.s)
        // Kicking in fear.
        const n = c.view.model?.nodes
        if (n?.LegL1 && !calm) { n.LegL1.rotateX(Math.sin(t * 7 + c.seed) * 0.25); n.LegR1.rotateX(Math.sin(t * 7 + c.seed + 2.6) * 0.25) }
      }
      this.owed = 0
    }
    return event
  }
  dispose() {
    this.dead = true
    this.skeleton.dispose()
    for (const c of this.climbers) c.view.dispose()
    this.root.removeFromParent()
  }
}
const ZERO = new Vector3()
const ONE = new Vector3(1, 1, 1)
// An icosphere with shared vertices, so its normals stay smooth after the lumps.
function smoothIco(detail) {
  const g = new IcosahedronGeometry(1, detail * 3)
  const map = new Map()
  const P = []
  const I = []
  const p = g.attributes.position
  for (let i = 0; i < p.count; i++) {
    const key = `${p.getX(i).toFixed(4)},${p.getY(i).toFixed(4)},${p.getZ(i).toFixed(4)}`
    if (!map.has(key)) { map.set(key, P.length / 3); P.push(p.getX(i), p.getY(i), p.getZ(i)) }
    I.push(map.get(key))
  }
  g.dispose()
  const out = new BufferGeometry()
  out.setAttribute('position', new BufferAttribute(new Float32Array(P), 3))
  out.setIndex(I)
  return out
}
