// Builds static scenery. Shapes are pushed into cells (one mesh per cell, for frustum
// and fog culling); `finish` bakes the light of every vertex and makes the meshes.
import { Box3, BufferAttribute, BufferGeometry, Color, Mesh, Sphere, Vector3 } from 'three'
import { LIGHT_SCALE } from './material.js'
import { LAYER, SPAN } from './textures.js'

const colorCache = new Map()
function rgb(hex) {
  let c = colorCache.get(hex)
  if (!c) {
    const k = new Color(hex)
    const s = k.clone().convertLinearToSRGB() // tints are stored in sRGB bytes
    c = [s.r, s.g, s.b, k.r, k.g, k.b]
    colorCache.set(hex, c)
  }
  return c
}

class Cell {
  constructor() {
    this.pos = []
    this.nor = []
    this.uv = []
    this.tint = []
    this.glow = [] // baked light override (>= 0), or -1 = bake
    this.index = []
  }
}

export class Baker {
  // cellSize [x, z]: how the area is cut up. `env` = { lamps, ambient, up, ao(x,y,z,nx,ny,nz) }.
  constructor(cellSize, env) {
    this.cx = cellSize[0]
    this.cz = cellSize[1]
    this.env = env
    this.cells = new Map()
    this.cell = null
    this.fixedCell = null
    this.shade = 1
  }

  at(x, z) {
    const key = this.fixedCell ?? `${Math.floor(x / this.cx)},${Math.floor(z / this.cz)}`
    this.cell = this.cells.get(key)
    if (!this.cell) {
      this.cells.set(key, (this.cell = new Cell()))
      this.cell.name = this.fixedCell ?? ''
    }
    return this.cell
  }

  vert(c, x, y, z, nx, ny, nz, u, v, t, layer, glow) {
    c.pos.push(x, y, z)
    c.nor.push(nx, ny, nz)
    c.uv.push(u, v)
    const s = this.shade
    c.tint.push(t[0] * s, t[1] * s, t[2] * s, layer)
    c.glow.push(glow)
    return c.pos.length / 3 - 1
  }

  // Flat patch from four corners (any order round the rim), split into cells of about `step`
  // metres so light can vary across it. `n` is the wanted normal. UVs come from the world
  // position (or `uv` = [[u,v] x4]).
  quad(a, b, d, e, n, { layer = LAYER.plain, color = '#ffffff', step = 99, glow = -1, uv = null, span = null, offset = [0, 0], ns = null } = {}) {
    const t = rgb(color)
    const lu = Math.max(dist(a, b), dist(e, d))
    const lv = Math.max(dist(a, e), dist(b, d))
    const nu = Math.max(1, Math.ceil(lu / step))
    const nv = Math.max(1, Math.ceil(lv / step))
    const S = span ?? SPAN[layer]
    // Big floors are cut into their own cells patch by patch.
    const big = !this.fixedCell && (lu > this.cx * 1.2 || lv > this.cz * 1.2)
    const cross = [(b[1] - a[1]) * (e[2] - a[2]) - (b[2] - a[2]) * (e[1] - a[1]), (b[2] - a[2]) * (e[0] - a[0]) - (b[0] - a[0]) * (e[2] - a[2]), (b[0] - a[0]) * (e[1] - a[1]) - (b[1] - a[1]) * (e[0] - a[0])]
    const flip = cross[0] * n[0] + cross[1] * n[1] + cross[2] * n[2] < 0
    const P = (u, v) => {
      const k = [(1 - u) * (1 - v), u * (1 - v), u * v, (1 - u) * v]
      return [0, 1, 2].map((q) => a[q] * k[0] + b[q] * k[1] + d[q] * k[2] + e[q] * k[3])
    }
    const UV = (p, u, v) => {
      if (uv) {
        const k = [(1 - u) * (1 - v), u * (1 - v), u * v, (1 - u) * v]
        return [0, 1].map((q) => uv[0][q] * k[0] + uv[1][q] * k[1] + uv[2][q] * k[2] + uv[3][q] * k[3])
      }
      const ax = Math.abs(n[0])
      const ay = Math.abs(n[1])
      const az = Math.abs(n[2])
      if (ay >= ax && ay >= az) return [(p[0] + offset[0]) / S, (p[2] + offset[1]) / S]
      if (ax > az) return [(p[2] + offset[0]) / S, (p[1] + offset[1]) / S]
      return [(p[0] + offset[0]) / S, (p[1] + offset[1]) / S]
    }
    const emit = (u0, u1, v0, v1, cu, cv) => {
      const mid = P((u0 + u1) / 2, (v0 + v1) / 2)
      const c = this.at(mid[0], mid[2])
      const ids = []
      for (let j = 0; j <= cv; j++) for (let i = 0; i <= cu; i++) {
        const u = u0 + ((u1 - u0) * i) / cu
        const v = v0 + ((v1 - v0) * j) / cv
        const p = P(u, v)
        const w = UV(p, u, v)
        // `ns` = [normal at u 0, normal at u 1] for smooth curved surfaces.
        const m = ns ? norm([0, 1, 2].map((q) => ns[0][q] * (1 - u) + ns[1][q] * u)) : n
        ids.push(this.vert(c, p[0], p[1], p[2], m[0], m[1], m[2], w[0], w[1], t, layer, glow))
      }
      for (let j = 0; j < cv; j++) for (let i = 0; i < cu; i++) {
        const q = ids[j * (cu + 1) + i]
        const r = ids[j * (cu + 1) + i + 1]
        const s = ids[(j + 1) * (cu + 1) + i + 1]
        const w = ids[(j + 1) * (cu + 1) + i]
        if (flip) c.index.push(q, s, r, q, w, s)
        else c.index.push(q, r, s, q, s, w)
      }
    }
    if (!big) return emit(0, 1, 0, 1, nu, nv)
    const pu = Math.max(1, Math.round(lu / this.cx))
    const pv = Math.max(1, Math.round(lv / this.cz))
    for (let j = 0; j < pv; j++) for (let i = 0; i < pu; i++) emit(i / pu, (i + 1) / pu, j / pv, (j + 1) / pv, Math.max(1, Math.round(nu / pu)), Math.max(1, Math.round(nv / pv)))
  }

  // Box by centre and half sizes; `basis` = { x, y, z } unit axes for rotated boxes.
  // `skip` lists faces to leave out: '+x' '-x' '+y' '-y' '+z' '-z'.
  box(x, y, z, hx, hy, hz, opt = {}) {
    const { basis = null, skip = '', color, top = null, front = null } = opt
    const X = basis?.x ?? [1, 0, 0]
    const Y = basis?.y ?? [0, 1, 0]
    const Z = basis?.z ?? [0, 0, 1]
    const p = (a, b, c) => [x + X[0] * a * hx + Y[0] * b * hy + Z[0] * c * hz, y + X[1] * a * hx + Y[1] * b * hy + Z[1] * c * hz, z + X[2] * a * hx + Y[2] * b * hy + Z[2] * c * hz]
    const neg = (v) => [-v[0], -v[1], -v[2]]
    const f = (name, a, b, c, d, n, tone) => {
      if (!skip.includes(name)) this.quad(a, b, c, d, n, tone ? { ...opt, color: tone } : opt)
    }
    f('+x', p(1, -1, -1), p(1, 1, -1), p(1, 1, 1), p(1, -1, 1), X)
    f('-x', p(-1, -1, -1), p(-1, 1, -1), p(-1, 1, 1), p(-1, -1, 1), neg(X))
    f('+y', p(-1, 1, -1), p(1, 1, -1), p(1, 1, 1), p(-1, 1, 1), Y, top)
    f('-y', p(-1, -1, -1), p(1, -1, -1), p(1, -1, 1), p(-1, -1, 1), neg(Y))
    f('+z', p(-1, -1, 1), p(1, -1, 1), p(1, 1, 1), p(-1, 1, 1), Z, front)
    f('-z', p(-1, -1, -1), p(1, -1, -1), p(1, 1, -1), p(-1, 1, -1), neg(Z))
    void color
  }

  // Round bar between two points. r1 = end radius (cones), caps close the ends, `rings` adds
  // light samples along it.
  tube(a, b, r, { r1 = r, sides = 10, rings = 1, caps = '', layer = LAYER.metal, color = '#ffffff', glow = -1, flat = false } = {}) {
    const t = rgb(color)
    const c = this.at((a[0] + b[0]) / 2, (a[2] + b[2]) / 2)
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
    const len = Math.hypot(...d) || 1e-6
    const D = d.map((v) => v / len)
    const up = Math.abs(D[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]
    const U = norm(crossOf(up, D))
    const V = crossOf(D, U)
    const S = SPAN[layer]
    const slope = (r - r1) / len
    const cols = flat ? sides : sides + 1
    const ring = (s, k) => {
      const R = r + (r1 - r) * s
      const ids = []
      for (let i = 0; i < cols; i++) {
        const w = ((i + (flat ? 0.5 : 0)) / sides) * Math.PI * 2
        const cs = Math.cos(w)
        const sn = Math.sin(w)
        const n = [U[0] * cs + V[0] * sn + D[0] * slope, U[1] * cs + V[1] * sn + D[1] * slope, U[2] * cs + V[2] * sn + D[2] * slope]
        ids.push(this.vert(c, a[0] + d[0] * s + (U[0] * cs + V[0] * sn) * R, a[1] + d[1] * s + (U[1] * cs + V[1] * sn) * R, a[2] + d[2] * s + (U[2] * cs + V[2] * sn) * R, ...n, ((i / sides) * Math.PI * 2 * r) / S, (s * len + k) / S, t, layer, glow))
      }
      return ids
    }
    const seed = (a[0] * 1.7 + a[2]) % 4
    let last = ring(0, seed)
    for (let k = 1; k <= rings; k++) {
      const now = ring(k / rings, seed)
      for (let i = 0; i < sides; i++) {
        const j = flat ? (i + 1) % sides : i + 1
        c.index.push(last[i], last[j], now[j], last[i], now[j], now[i])
      }
      last = now
    }
    if (caps.includes('a')) this.disc(c, a, U, V, r, [-D[0], -D[1], -D[2]], sides, t, layer, glow)
    if (caps.includes('b')) this.disc(c, b, U, V, r1, D, sides, t, layer, glow)
  }

  disc(c, p, U, V, r, n, sides, t, layer, glow) {
    const mid = this.vert(c, ...p, ...n, 0, 0, t, layer, glow)
    const ids = []
    for (let i = 0; i <= sides; i++) {
      const w = (i / sides) * Math.PI * 2
      const cs = Math.cos(w) * r
      const sn = Math.sin(w) * r
      ids.push(this.vert(c, p[0] + U[0] * cs + V[0] * sn, p[1] + U[1] * cs + V[1] * sn, p[2] + U[2] * cs + V[2] * sn, ...n, cs, sn, t, layer, glow))
    }
    const x = crossOf(U, V)
    const out = x[0] * n[0] + x[1] * n[1] + x[2] * n[2] > 0
    for (let i = 0; i < sides; i++) c.index.push(mid, ids[out ? i : i + 1], ids[out ? i + 1 : i])
  }

  sphere(p, r, { sides = 10, stacks = 6, layer = LAYER.metal, color = '#ffffff', glow = -1, sy = 1, from = 0, to = Math.PI } = {}) {
    const t = rgb(color)
    const c = this.at(p[0], p[2])
    let last = null
    for (let j = 0; j <= stacks; j++) {
      const a = from + ((to - from) * j) / stacks
      const now = []
      for (let i = 0; i <= sides; i++) {
        const w = (i / sides) * Math.PI * 2
        const n = [Math.sin(a) * Math.cos(w), Math.cos(a), Math.sin(a) * Math.sin(w)]
        now.push(this.vert(c, p[0] + n[0] * r, p[1] + n[1] * r * sy, p[2] + n[2] * r, ...n, i / sides, j / stacks, t, layer, glow))
      }
      if (last) for (let i = 0; i < sides; i++) c.index.push(last[i], last[i + 1], now[i + 1], last[i], now[i + 1], now[i])
      last = now
    }
  }

  // Flat extruded arc (rings, curved arrows): centre, plane axes, inner/outer radius, half depth.
  arc(p, U, V, r0, r1, half, from, to, segs, opt) {
    const N = crossOf(U, V)
    const at = (w, r, k) => [0, 1, 2].map((q) => p[q] + (U[q] * Math.cos(w) + V[q] * Math.sin(w)) * r + N[q] * half * k)
    for (let i = 0; i < segs; i++) {
      const a = from + ((to - from) * i) / segs
      const b = from + ((to - from) * (i + 1)) / segs
      const m = (a + b) / 2
      const out = [0, 1, 2].map((q) => U[q] * Math.cos(m) + V[q] * Math.sin(m))
      this.quad(at(a, r0, 1), at(a, r1, 1), at(b, r1, 1), at(b, r0, 1), N, opt)
      this.quad(at(a, r0, -1), at(a, r1, -1), at(b, r1, -1), at(b, r0, -1), N.map((v) => -v), opt)
      this.quad(at(a, r1, -1), at(b, r1, -1), at(b, r1, 1), at(a, r1, 1), out, opt)
      this.quad(at(a, r0, -1), at(b, r0, -1), at(b, r0, 1), at(a, r0, 1), out.map((v) => -v), opt)
    }
  }

  // Bakes and builds, a few cells per step. Yields between cells.
  *finish(parent, material) {
    const { lamps, ambient, up, ao } = this.env
    const amb = rgb(ambient).slice(3)
    const list = lamps.map((l) => ({ ...l, c: rgb(l.color).slice(3).map((v) => v * l.power), r2: (l.reach ?? 5) ** 2 }))
    const box = new Box3()
    for (const c of this.cells.values()) {
      const count = c.pos.length / 3
      if (!count) continue
      box.setFromArray(c.pos)
      const near = list.filter((l) => box.distanceToPoint(_v.set(l.x, l.y, l.z)) < (l.max ?? 24))
      const light = new Uint16Array(count * 4)
      for (let i = 0; i < count; i++) {
        if (i % 700 === 699) yield
        const o = i * 4
        if (c.glow[i] >= 0) {
          light[o] = light[o + 1] = light[o + 2] = Math.min(65535, (c.glow[i] / LIGHT_SCALE) * 65535)
          continue
        }
        const x = c.pos[i * 3]
        const y = c.pos[i * 3 + 1]
        const z = c.pos[i * 3 + 2]
        const nx = c.nor[i * 3]
        const ny = c.nor[i * 3 + 1]
        const nz = c.nor[i * 3 + 2]
        let r = 0
        let g = 0
        let b = 0
        let flick = 0
        for (const l of near) {
          const dx = l.x - x
          const dy = l.y - y
          const dz = l.z - z
          const d2 = dx * dx + dy * dy + dz * dz
          const d = Math.sqrt(d2) || 1e-3
          // Wrapped so light bends a little round pipes; lamps hang under the ceiling, so the
          // ceiling itself gets a grazing glow.
          const lam = Math.max(0, ((nx * dx + ny * dy + nz * dz) / d) * 0.72 + 0.28)
          const k = lam / ((1 + d2 / l.r2) * (1 + d2 / (l.r2 * 9)))
          r += l.c[0] * k
          g += l.c[1] * k
          b += l.c[2] * k
          if (l.flicker) flick += (l.c[0] + l.c[1]) * 0.5 * k
        }
        const a = ao ? ao(x, y, z, nx, ny, nz) : 1
        const u = 1 + up * -ny
        r = (r + amb[0] * u) * a
        g = (g + amb[1] * u) * a
        b = (b + amb[2] * u) * a
        // Lit surfaces stay below the shader's "this is a lamp" mark (1.9).
        const over = Math.max(r, g, b) / 1.75
        if (over > 1) (r /= over), (g /= over), (b /= over)
        light[o] = Math.min(65535, (r / LIGHT_SCALE) * 65535)
        light[o + 1] = Math.min(65535, (g / LIGHT_SCALE) * 65535)
        light[o + 2] = Math.min(65535, (b / LIGHT_SCALE) * 65535)
        light[o + 3] = Math.min(65535, ((flick * a) / Math.max(0.001, (r + g) * 0.5)) * 65535)
      }
      const geo = new BufferGeometry()
      geo.setAttribute('position', new BufferAttribute(new Float32Array(c.pos), 3))
      const nor = new Int8Array(count * 4) // 4 bytes per vertex keeps the attribute aligned
      for (let i = 0; i < count; i++) for (let k = 0; k < 3; k++) nor[i * 4 + k] = Math.round(Math.max(-1, Math.min(1, c.nor[i * 3 + k])) * 127)
      geo.setAttribute('normal', new BufferAttribute(nor, 4, true))
      wind(c)
      geo.setAttribute('uv', new BufferAttribute(new Float32Array(c.uv), 2))
      geo.setAttribute('light', new BufferAttribute(light, 4, true))
      const tint = new Uint8Array(count * 4)
      for (let i = 0; i < count * 4; i++) tint[i] = i % 4 === 3 ? c.tint[i] : Math.max(0, Math.min(255, Math.round(c.tint[i] * 255)))
      geo.setAttribute('tint', new BufferAttribute(tint, 4, true))
      geo.setIndex(new BufferAttribute(count > 65535 ? new Uint32Array(c.index) : new Uint16Array(c.index), 1))
      geo.boundingBox = box.clone()
      geo.boundingSphere = box.getBoundingSphere(new Sphere())
      const mesh = new Mesh(geo, material)
      mesh.matrixAutoUpdate = false
      if (c.name) mesh.name = c.name
      parent.add(mesh)
      yield
    }
    this.cells.clear()
  }
}

// Turns every triangle to face the way its vertex normals point.
function wind(c) {
  const { pos: p, nor: n, index: q } = c
  for (let i = 0; i < q.length; i += 3) {
    const a = q[i] * 3
    const b = q[i + 1] * 3
    const d = q[i + 2] * 3
    const ux = p[b] - p[a]
    const uy = p[b + 1] - p[a + 1]
    const uz = p[b + 2] - p[a + 2]
    const vx = p[d] - p[a]
    const vy = p[d + 1] - p[a + 1]
    const vz = p[d + 2] - p[a + 2]
    const k = (uy * vz - uz * vy) * (n[a] + n[b] + n[d]) + (uz * vx - ux * vz) * (n[a + 1] + n[b + 1] + n[d + 1]) + (ux * vy - uy * vx) * (n[a + 2] + n[b + 2] + n[d + 2])
    if (k < 0) (([q[i + 1], q[i + 2]] = [q[i + 2], q[i + 1]]))
  }
}

const _v = new Vector3()
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
export const crossOf = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
export const norm = (a) => {
  const l = Math.hypot(...a) || 1
  return a.map((v) => v / l)
}
