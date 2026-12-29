// Turns simple shapes into one big mesh per material, with soft light baked into the vertex
// colours. That keeps the whole hall at a handful of draw calls and needs no real lights.
import { BoxGeometry, BufferAttribute, BufferGeometry, Color, CylinderGeometry, Euler, Matrix4, Mesh, Quaternion, SphereGeometry, TorusGeometry, Vector3 } from 'three'
import { COLUMNS, HALL } from '../shared/layout.js'

const v = new Vector3()
const n = new Vector3()
const m4 = new Matrix4()
const q = new Quaternion()
const e = new Euler()
const s3 = new Vector3()
const p3 = new Vector3()
const KEY = new Vector3(0.28, 0.86, -0.42).normalize()

const near = (d, reach) => (d <= 0 ? 0 : d >= reach ? 1 : d / reach)
// Light at a point of a surface: an even glow from the ceiling lamps, darker into corners.
export function hallLight(p, nm) {
  let l = 0.8 + 0.2 * nm.dot(KEY)
  const up = p.y
  const ax = HALL.hx - Math.abs(p.x)
  const az = HALL.hz - Math.abs(p.z)
  if (nm.y > 0.7 && up < 0.2) {
    // Floor: dark seams along walls and columns.
    let a = Math.min(ax < 0 ? 0.9 : near(ax, 1.5) * 0.3 + 0.7, near(az, 1.6) * 0.3 + 0.7)
    for (const c of COLUMNS) a = Math.min(a, 0.7 + 0.3 * near(Math.hypot(p.x - c.x, p.z - c.z) - c.r, 1.3))
    l *= a
  } else if (nm.y < -0.7 && up > HALL.h - 0.5) l *= 0.66 + 0.14 * near(ax, 3)
  else {
    l *= 0.84 + 0.16 * near(up, 1.6)
    l *= 0.8 + 0.2 * near(HALL.h - up, 3)
    if (Math.abs(nm.x) > 0.6) l *= 0.84 + 0.16 * near(az, 3.5)
    if (Math.abs(nm.z) > 0.6) l *= 0.86 + 0.14 * near(ax, 2.5)
  }
  return l
}
export const plain = (p, nm) => 0.72 + 0.28 * nm.dot(KEY)
export const full = () => 1

export class Batch {
  constructor(light = hallLight) {
    this.light = light
    this.pos = []
    this.nor = []
    this.uv = []
    this.col = []
    this.index = []
    this.base = new Matrix4() // everything added is placed by this first
    this.stack = []
    this.uvScale = 0 // > 0: texture laid on in metres (tiles)
  }
  push(x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0, k = 1) {
    this.stack.push(this.base.clone())
    this.base.multiply(mat(x, y, z, rx, ry, rz, k, k, k))
    return this
  }
  pop() { this.base.copy(this.stack.pop()); return this }

  // Adds any three geometry. color: css or [bottom, top] gradient.
  add(geo, matrix, color, light = this.light) {
    const at = this.pos.length / 3
    const P = geo.attributes.position
    const N = geo.attributes.normal
    const U = geo.attributes.uv
    m4.multiplyMatrices(this.base, matrix)
    const flip = m4.determinant() < 0
    const pair = Array.isArray(color)
    const a = colorOf(pair ? color[0] : color)
    const b = pair ? colorOf(color[1]) : a
    let lo = Infinity
    let hi = -Infinity
    if (pair) for (let i = 0; i < P.count; i++) { lo = Math.min(lo, P.getY(i)); hi = Math.max(hi, P.getY(i)) }
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i)
      const g = pair ? (v.y - lo) / (hi - lo || 1) : 0
      v.applyMatrix4(m4)
      n.fromBufferAttribute(N, i).transformDirection(m4)
      this.pos.push(v.x, v.y, v.z)
      this.nor.push(n.x, n.y, n.z)
      const l = light(v, n)
      this.col.push((a.r + (b.r - a.r) * g) * l, (a.g + (b.g - a.g) * g) * l, (a.b + (b.b - a.b) * g) * l)
      if (this.uvScale) {
        const s = this.uvScale
        if (Math.abs(n.y) > 0.7) this.uv.push(v.x / s, v.z / s)
        else if (Math.abs(n.x) > Math.abs(n.z)) this.uv.push(v.z / s, v.y / s)
        else this.uv.push(v.x / s, v.y / s)
      } else this.uv.push(U ? U.getX(i) : 0, U ? U.getY(i) : 0)
    }
    const I = geo.index
    const count = I ? I.count : P.count
    for (let i = 0; i < count; i += 3) {
      const [x, y, z] = I ? [I.getX(i), I.getX(i + 1), I.getX(i + 2)] : [i, i + 1, i + 2]
      if (flip) this.index.push(at + x, at + z, at + y)
      else this.index.push(at + x, at + y, at + z)
    }
    return this
  }
  // Box by centre and size. `round` bevels nothing but is cheap; use `rbox` for soft edges.
  box(x, y, z, w, h, d, color, { ry = 0, rx = 0, rz = 0, light } = {}) {
    return this.add(BOX, mat(x, y, z, rx, ry, rz, w, h, d), color, light)
  }
  // Box with bevelled edges: catches the light like a moulded toy.
  rbox(x, y, z, w, h, d, color, { ry = 0, rx = 0, rz = 0, r = 0.04, light } = {}) {
    return this.add(bevelBox(w, h, d, Math.min(r, w / 2.05, h / 2.05, d / 2.05)), mat(x, y, z, rx, ry, rz), color, light)
  }
  cyl(x, y, z, r0, r1, h, color, { rx = 0, ry = 0, rz = 0, seg = 16, open = false, light } = {}) {
    return this.add(cached(`c${r0},${r1},${h},${seg},${open}`, () => new CylinderGeometry(r1, r0, h, seg, 1, open)), mat(x, y, z, rx, ry, rz), color, light)
  }
  ball(x, y, z, r, color, { sx = 1, sy = 1, sz = 1, seg = 14, rx = 0, ry = 0, rz = 0, light } = {}) {
    return this.add(cached(`s${seg}`, () => new SphereGeometry(1, seg, Math.round(seg * 0.7))), mat(x, y, z, rx, ry, rz, r * sx, r * sy, r * sz), color, light)
  }
  ring(x, y, z, r, t, color, { rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, seg = 20, arc = Math.PI * 2, light } = {}) {
    return this.add(cached(`t${r},${t},${seg},${arc}`, () => new TorusGeometry(r, t, 8, seg, arc)), mat(x, y, z, rx, ry, rz, sx, sy, 1), color, light)
  }
  // Rod between two points.
  rod(a, b, r, color, { seg = 10, r1 = r, light } = {}) {
    v.set(b[0] - a[0], b[1] - a[1], b[2] - a[2])
    const len = v.length()
    q.setFromUnitVectors(UP, v.normalize())
    const M = new Matrix4().compose(p3.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), q, s3.set(1, len, 1))
    return this.add(cached(`r${r},${r1},${seg}`, () => new CylinderGeometry(r1, r, 1, seg)), M, color, light)
  }
  // A flat rectangle cut into pieces of about `step` metres so baked light can vary.
  // origin = corner, a and b = edge vectors; the front is a x b.
  sheet(o, a, b, color, step = 1.2, light) {
    const A = Math.max(1, Math.round(Math.hypot(...a) / step))
    const B = Math.max(1, Math.round(Math.hypot(...b) / step))
    const g = new BufferGeometry()
    const P = []
    const N = []
    const U = []
    const I = []
    n.set(...a).cross(v.set(...b)).normalize()
    for (let j = 0; j <= B; j++) for (let i = 0; i <= A; i++) {
      P.push(o[0] + (a[0] * i) / A + (b[0] * j) / B, o[1] + (a[1] * i) / A + (b[1] * j) / B, o[2] + (a[2] * i) / A + (b[2] * j) / B)
      N.push(n.x, n.y, n.z)
      U.push(i / A, j / B)
      if (i < A && j < B) { const k = j * (A + 1) + i; I.push(k, k + 1, k + A + 2, k, k + A + 2, k + A + 1) }
    }
    g.setAttribute('position', new BufferAttribute(new Float32Array(P), 3))
    g.setAttribute('normal', new BufferAttribute(new Float32Array(N), 3))
    g.setAttribute('uv', new BufferAttribute(new Float32Array(U), 2))
    g.setIndex(I)
    return this.add(g, IDENTITY, color, light)
  }
  mesh(material) {
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3))
    g.setAttribute('normal', new BufferAttribute(new Float32Array(this.nor), 3))
    g.setAttribute('uv', new BufferAttribute(new Float32Array(this.uv), 2))
    // Baked light may pass 1 a little; a byte each is plenty.
    g.setAttribute('color', new BufferAttribute(new Uint8Array(this.col.map((c) => Math.min(255, Math.round(Math.sqrt(Math.max(0, c)) * 235)))), 3, true))
    g.setIndex(this.pos.length / 3 > 65535 ? new BufferAttribute(new Uint32Array(this.index), 1) : new BufferAttribute(new Uint16Array(this.index), 1))
    g.computeBoundingSphere()
    this.pos = this.nor = this.uv = this.col = this.index = null // built: free the lists
    if (!material.lights) g.deleteAttribute('normal')
    const out = new Mesh(g, material)
    out.matrixAutoUpdate = false
    return out
  }
}
// Vertex colours are stored as square roots (smooth dark tones in 8 bits): materials undo it.
export const bakedColors = (material) => {
  material.vertexColors = true
  const old = material.onBeforeCompile
  material.onBeforeCompile = (s, r) => {
    old?.call(material, s, r)
    s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', 'diffuseColor.rgb *= vColor * vColor * 1.1774;')
  }
  material.customProgramCacheKey = () => 'hub-baked'
  return material
}

const UP = new Vector3(0, 1, 0)
const IDENTITY = new Matrix4()
const BOX = new BoxGeometry(1, 1, 1)
const cache = new Map()
const cached = (k, make) => cache.get(k) ?? cache.set(k, make()).get(k)
const colors = new Map()
const colorOf = (c) => colors.get(c) ?? colors.set(c, new Color(c)).get(c)
export function mat(x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  return new Matrix4().compose(p3.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz, 'YXZ')), s3.set(sx, sy, sz))
}
export const clearKit = () => { cache.clear(); colors.clear() }

function bevelBox(w, h, d, r) {
  return cached(`b${w},${h},${d},${r}`, () => {
    // A box whose corners are cut: 24 points, flat faces with smooth-looking edges.
    const g = new BoxGeometry(w, h, d, 3, 3, 3)
    const P = g.attributes.position
    const N = g.attributes.normal
    const half = [w / 2, h / 2, d / 2]
    for (let i = 0; i < P.count; i++) {
      const p = [P.getX(i), P.getY(i), P.getZ(i)]
      const c = p.map((x, k) => (Math.abs(x) > half[k] - 1e-6 ? Math.sign(x) * (half[k] - r) : Math.sign(x) * (half[k] - r)))
      const o = p.map((x, k) => (Math.abs(x) > half[k] - 1e-6 ? Math.sign(x) : 0))
      const l = Math.hypot(...o)
      P.setXYZ(i, c[0] + (o[0] / l) * r, c[1] + (o[1] / l) * r, c[2] + (o[2] / l) * r)
      N.setXYZ(i, o[0] / l, o[1] / l, o[2] / l)
    }
    return g
  })
}
