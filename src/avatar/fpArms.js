// First-person arms (image 6): two slim arms from the lower corners of the view with
// blocky C-shaped hands wrapped round the pipe. Coloured from the avatar's own texture.
import { BufferGeometry, CylinderGeometry, Float32BufferAttribute, Group, Matrix4, Mesh, MeshLambertMaterial, Quaternion, Vector3, SRGBColorSpace } from 'three'
import { withHallFog } from '../world/material.js'
import { ST } from '../shared/rules.js'
import { PIPE_RADIUS } from '../world/hall.js'

const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt))

// A ring segment round the pipe (axis = local z), open at the bottom outside.
function handGeometry() {
  const pos = []
  const nor = []
  const idx = []
  const r0 = PIPE_RADIUS + 0.004
  const r1 = PIPE_RADIUS + 0.058
  const w = 0.075
  const from = -0.75
  const to = Math.PI * 1.25
  const n = 7
  const quad = (a, b, c, d, normal) => {
    const i = pos.length / 3
    for (const p of [a, b, c, d]) (pos.push(...p), nor.push(...normal))
    idx.push(i, i + 1, i + 2, i, i + 2, i + 3)
  }
  const P = (a, r, z) => [Math.cos(a) * r, Math.sin(a) * r, z]
  for (let i = 0; i < n; i++) {
    const a = from + ((to - from) * i) / n
    const b = from + ((to - from) * (i + 1)) / n
    const m = (a + b) / 2
    quad(P(a, r1, -w), P(b, r1, -w), P(b, r1, w), P(a, r1, w), [Math.cos(m), Math.sin(m), 0])
    quad(P(a, r0, w), P(b, r0, w), P(b, r0, -w), P(a, r0, -w), [-Math.cos(m), -Math.sin(m), 0])
    quad(P(a, r0, w), P(a, r1, w), P(b, r1, w), P(b, r0, w), [0, 0, 1])
    quad(P(b, r0, -w), P(b, r1, -w), P(a, r1, -w), P(a, r0, -w), [0, 0, -1])
  }
  quad(P(from, r0, -w), P(from, r1, -w), P(from, r1, w), P(from, r0, w), [Math.sin(from), -Math.cos(from), 0])
  quad(P(to, r1, -w), P(to, r0, -w), P(to, r0, w), P(to, r1, w), [-Math.sin(to), Math.cos(to), 0])
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new Float32BufferAttribute(nor, 3))
  g.setIndex(idx)
  return g
}

// Tapered sleeve and wrist along +y, unit length.
const sleeveGeometry = () => new CylinderGeometry(0.052, 0.088, 0.8, 12, 1).translate(0, 0.4, 0)
const wristGeometry = () => new CylinderGeometry(0.046, 0.051, 0.2, 12, 1).translate(0, 0.9, 0)

const A = new Vector3()
const B = new Vector3()
const D = new Vector3()
const X = new Vector3()
const Y = new Vector3()
const Z = new Vector3()
const UP = new Vector3(0, 1, 0)
const q = new Quaternion()
const m4 = new Matrix4()

export class FpArms {
  constructor() {
    this.group = new Group()
    this.skin = withHallFog(new MeshLambertMaterial({ color: '#e0b48a' }))
    this.cloth = withHallFog(new MeshLambertMaterial({ color: '#8f8468' }))
    const hand = handGeometry()
    const sleeve = sleeveGeometry()
    const wrist = wristGeometry()
    this.arms = [1, -1].map((side) => {
      const h = new Mesh(hand, this.skin)
      const arm = new Group()
      arm.add(new Mesh(sleeve, this.cloth), new Mesh(wrist, this.skin))
      this.group.add(h, arm)
      return { side, hand: h, arm, at: new Vector3(), axis: new Vector3(0, 0, 1) }
    })
    this.group.traverse((o) => { o.frustumCulled = false })
    this.show = 0
    this.left = 0
    this.time = 0
  }

  // Skin and sleeve colours from the avatar's arm texture.
  colorsFrom(model) {
    try {
      const mesh = model.nodes?.default_arm_L
      const map = mesh?.material?.map
      if (!map?.image) {
        if (mesh?.material?.color) this.cloth.color.copy(mesh.material.color)
        return
      }
      const c = document.createElement('canvas')
      c.width = map.image.width
      c.height = map.image.height
      const ctx = c.getContext('2d', { willReadFrequently: true })
      ctx.drawImage(map.image, 0, 0)
      const { position: pos, uv } = mesh.geometry.attributes
      let lo = Infinity
      let hi = -Infinity
      for (let i = 0; i < pos.count; i++) (lo = Math.min(lo, pos.getY(i))), (hi = Math.max(hi, pos.getY(i)))
      const pick = (a, b, out) => {
        const seen = []
        for (let i = 0; i < pos.count; i++) {
          const k = (pos.getY(i) - lo) / (hi - lo || 1)
          if (k < a || k > b) continue
          const d = ctx.getImageData(Math.min(c.width - 1, Math.floor(uv.getX(i) * c.width)), Math.min(c.height - 1, Math.floor(uv.getY(i) * c.height)), 1, 1).data
          if (d[3] > 100 && d[0] + d[1] + d[2] > 130) seen.push([d[0], d[1], d[2], d[0] + d[1] + d[2]])
        }
        if (!seen.length) return
        seen.sort((x, y) => x[3] - y[3])
        const s = seen[Math.floor(seen.length * 0.6)]
        out.setRGB(s[0] / 255, s[1] / 255, s[2] / 255, SRGBColorSpace)
      }
      pick(0, 0.12, this.skin.color)
      pick(0.45, 1, this.cloth.color)
    } catch {
      // A texture we may not read: keep the neutral colours.
    }
  }

  // Called after the camera moved.
  update(dt, camera, player, first) {
    const s = player.state
    this.time += dt
    const hanging = player.hands.active && (s === ST.hang || s === ST.rescuer)
    const reaching = s === ST.air
    const ladder = s === ST.ladder
    this.show = damp(this.show, hanging || reaching || ladder ? 1 : 0, 14, dt)
    this.group.visible = first && this.show > 0.05
    if (!this.group.visible) return
    camera.matrixWorld.extractBasis(X, Y, Z)
    // Shoulders ride with the body, not with the pitch of the view.
    X.setY(0).normalize()
    const fx = -Math.sin(camera.rotation.y)
    const fz = -Math.cos(camera.rotation.y)
    const g = player.hands.grip
    if (hanging) {
      const side = (h) => (h.x - camera.position.x) * X.x + (h.z - camera.position.z) * X.z
      const d = side(g[0]) - side(g[1])
      if (Math.abs(d) > 0.12) this.left = d < 0 ? 0 : 1
    }
    for (const [i, a] of this.arms.entries()) {
      const out = i === 0 ? -1 : 1 // arm 0 is the left one
      if (hanging) {
        const h = i === 0 ? g[this.left] : g[1 - this.left]
        B.set(h.x, h.y, h.z)
        a.at.lerp(B, 1 - Math.exp(-40 * dt))
        if (a.at.distanceTo(B) > 1.2) a.at.copy(B)
        if (player.pipe) D.set(player.pipe.dx, 0, player.pipe.dz)
        else D.copy(a.axis)
      } else if (ladder) {
        const k = Math.sin(player.climb * 4.75 + (i ? Math.PI : 0))
        a.at.set(camera.position.x + X.x * out * 0.24 + fx * 0.36, camera.position.y + 0.18 + k * 0.2, camera.position.z + X.z * out * 0.24 + fz * 0.36)
        D.copy(X)
      } else {
        // Reaching up for the next pipe.
        const w = Math.sin(this.time * 5 + i * 2) * 0.02
        B.set(camera.position.x + X.x * out * 0.25 + fx * 0.52, camera.position.y + 0.4 + w - (1 - this.show) * 0.8, camera.position.z + X.z * out * 0.25 + fz * 0.52)
        a.at.lerp(B, 1 - Math.exp(-22 * dt))
        if (a.at.distanceTo(B) > 1) a.at.copy(B)
        D.copy(X)
      }
      // Keep the hand ring's opening on its own side.
      if (D.x * fx + D.z * fz < 0) D.negate()
      a.axis.copy(D)
      a.hand.position.copy(a.at)
      // Basis: z = pipe axis, y = up, x = to the right of it.
      A.crossVectors(UP, a.axis).normalize()
      m4.makeBasis(A.multiplyScalar(-out), UP, a.axis)
      a.hand.quaternion.setFromRotationMatrix(m4)
      a.hand.scale.set(1, 1, 1)
      // The arm: from the shoulder below the view to the outside of the hand.
      A.copy(camera.position)
      A.x += X.x * out * 0.5 - fx * 0.12
      A.y -= 0.42
      A.z += X.z * out * 0.5 - fz * 0.12
      B.copy(a.at)
      B.x += X.x * out * 0.1
      B.y -= PIPE_RADIUS * 0.75
      B.z += X.z * out * 0.1
      D.subVectors(B, A)
      const len = D.length()
      q.setFromUnitVectors(UP, D.divideScalar(len))
      a.arm.position.copy(A)
      a.arm.quaternion.copy(q)
      a.arm.scale.set(1, len, 1)
    }
  }
}
