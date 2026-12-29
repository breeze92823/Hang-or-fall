// Building blocks shared by the sections: arches, vaults, lamps, brackets, colliders.
import { COLORS } from '../config.js'
import { LAYER } from './textures.js'
import { norm } from './baker.js'
import { uvRect } from './decals.js'

// Points of an arch from the left foot over the top to the right foot, as [x, y].
export function archPoints(half, spring, segs = 12, rise = half) {
  const pts = [[-half, 0], [-half, spring]]
  for (let i = 1; i < segs; i++) {
    const a = Math.PI - (Math.PI * i) / segs
    pts.push([Math.cos(a) * half, spring + Math.sin(a) * rise])
  }
  pts.push([half, spring], [half, 0])
  return pts
}

// Wall in the plane z = `z` facing `nz`, filling x0..x1, 0..top around an arch opening.
export function archPanel(b, { z, nz, x0, x1, top, half, spring, segs = 12, rise = half, opt }) {
  const n = [0, 0, nz]
  b.quad([x0, 0, z], [-half, 0, z], [-half, spring, z], [x0, spring, z], n, opt)
  b.quad([half, 0, z], [x1, 0, z], [x1, spring, z], [half, spring, z], n, opt)
  const angles = []
  for (let i = 0; i <= segs; i++) angles.push(Math.PI - (Math.PI * i) / segs)
  // The wall corners as seen from the arch centre, so the outline keeps its corners.
  angles.push(Math.PI - Math.atan2(top - spring, -x0), Math.atan2(top - spring, x1))
  angles.sort((p, q) => q - p)
  const inner = (a) => {
    // On the faceted arch, not the true curve.
    const k = ((Math.PI - a) / Math.PI) * segs
    const i = Math.min(segs - 1, Math.floor(k + 1e-6))
    const p = Math.PI - (Math.PI * i) / segs
    const q = Math.PI - (Math.PI * (i + 1)) / segs
    const t = k - i
    return [(Math.cos(p) * (1 - t) + Math.cos(q) * t) * half, spring + (Math.sin(p) * (1 - t) + Math.sin(q) * t) * rise, z]
  }
  const outer = (a) => {
    const c = Math.cos(a)
    const s = Math.sin(a)
    const tx = c > 1e-6 ? x1 / c : c < -1e-6 ? x0 / c : Infinity
    const ty = s > 1e-6 ? (top - spring) / s : Infinity
    const t = Math.min(tx, ty)
    return [c * t, spring + s * t, z]
  }
  for (let i = 1; i < angles.length; i++) {
    const p = angles[i - 1]
    const q = angles[i]
    if (p - q < 1e-4) continue
    b.quad(inner(p), inner(q), outer(q), outer(p), n, opt)
  }
}

// The inside of an arch or vault between two z planes, facing inward.
export function archRim(b, { z0, z1, half, spring, segs = 12, rise = half, opt, smooth = false }) {
  const pts = archPoints(half, spring, segs, rise)
  let run = 0
  const flat = pts.slice(1).map(([bx, by], i) => {
    const [ax, ay] = pts[i]
    const len = Math.hypot(bx - ax, by - ay)
    return [(by - ay) / len, -(bx - ax) / len, 0]
  })
  const soft = (i) => {
    const p = flat[Math.max(0, i - 1)]
    const q = flat[Math.min(flat.length - 1, i)]
    return p[0] * q[0] + p[1] * q[1] > 0.6 ? norm([p[0] + q[0], p[1] + q[1], 0]) : null
  }
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1]
    const [bx, by] = pts[i]
    const len = Math.hypot(bx - ax, by - ay)
    const n = [(by - ay) / len, -(bx - ax) / len, 0]
    const S = opt.layer === LAYER.tile ? 3.3 : 6.5
    b.quad([ax, ay, z0], [bx, by, z0], [bx, by, z1], [ax, ay, z1], n, { ...opt, ns: smooth ? [soft(i - 1) ?? n, soft(i) ?? n] : null, uv: [[z0 / S, run / S], [z0 / S, (run + len) / S], [z1 / S, (run + len) / S], [z1 / S, run / S]] })
    run += len
  }
}

// Hanging lamp box with a glowing face, long side along x. Used in the starting room.
export function boxLamp(b, x, y, z, hx, hz) {
  b.box(x, y, z, hx + 0.1, 0.11, hz + 0.1, { color: '#191613', layer: LAYER.metal })
  b.quad([x - hx, y - 0.115, z - hz], [x + hx, y - 0.115, z - hz], [x + hx, y - 0.115, z + hz], [x - hx, y - 0.115, z + hz], [0, -1, 0], { color: '#fffdf4', glow: 2.4 })
}

// Flush ceiling lamp with two tubes, long side along x or z.
export function tubeLamp(b, x, y, z, along = 'x', dead = false, half = 1.35, wide = 0.42) {
  const X = along === 'x' ? half : wide
  const Z = along === 'x' ? wide : half
  b.box(x, y - 0.05, z, X, 0.05, Z, dead ? { color: '#4a463c', skip: '+y' } : { color: '#f3dc92', glow: 0.95, skip: '+y' })
  for (const s of [-1, 1]) {
    const ox = along === 'x' ? 0 : s * wide * 0.5
    const oz = along === 'x' ? s * wide * 0.5 : 0
    const a = along === 'x' ? half * 0.9 : wide * 0.25
    const c = along === 'x' ? wide * 0.25 : half * 0.9
    b.quad([x + ox - a, y - 0.105, z + oz - c], [x + ox + a, y - 0.105, z + oz - c], [x + ox + a, y - 0.105, z + oz + c], [x + ox - a, y - 0.105, z + oz + c], [0, -1, 0], dead ? { color: '#6b665a' } : { color: '#fff6c4', glow: 2.6 })
  }
}

// Glowing outline square on the floor.
export function neonPad(b, { x, z, hx, hz }, color, y = 0.03, w = 0.09) {
  const o = { color, glow: 2.05, layer: LAYER.plain }
  b.box(x, y, z - hz, hx + w / 2, 0.025, w / 2, o)
  b.box(x, y, z + hz, hx + w / 2, 0.025, w / 2, o)
  b.box(x - hx, y, z, w / 2, 0.025, hz - w / 2, o)
  b.box(x + hx, y, z, w / 2, 0.025, hz - w / 2, o)
}

// Atlas picture on a wall: centre, right axis, up axis, size, normal.
export function decal(d, name, p, right, up, w, h, { color = '#ffffff', glow = -1 } = {}) {
  const [u0, v0, u1, v1] = uvRect(name)
  const n = [right[1] * up[2] - right[2] * up[1], right[2] * up[0] - right[0] * up[2], right[0] * up[1] - right[1] * up[0]]
  const at = (a, c) => [0, 1, 2].map((k) => p[k] + (right[k] * a * w) / 2 + (up[k] * c * h) / 2)
  d.quad(at(-1, -1), at(1, -1), at(1, 1), at(-1, 1), n, { color, glow, uv: [[u0, v0], [u1, v0], [u1, v1], [u0, v1]] })
}

// --- Colliders as plain data; world.js turns them into Rapier colliders --------------------
export const boxC = (x, y, z, hx, hy, hz, quat = null) => ({ type: 'box', x, y, z, hx, hy, hz, quat })
export const cylC = (x, y, z, r, hy) => ({ type: 'cyl', x, y, z, r, hy })

// Solid wall with an arch opening, `t` thick, centred on z.
export function archColliders(out, { z, t, x0, x1, top, half, spring, segs = 6, rise = half }) {
  out.push(boxC((x0 - half) / 2, top / 2, z, (-half - x0) / 2, top / 2, t / 2))
  out.push(boxC((x1 + half) / 2, top / 2, z, (x1 - half) / 2, top / 2, t / 2))
  // Stair-stepped blocks above the opening.
  for (let i = 0; i < segs; i++) {
    const a = -half + (2 * half * i) / segs
    const c = a + (2 * half) / segs
    const m = Math.min(Math.abs(a), Math.abs(c))
    const y = spring + rise * Math.sqrt(Math.max(0, 1 - (m / half) ** 2))
    if (top - y > 0.02) out.push(boxC((a + c) / 2, (y + top) / 2, z, (c - a) / 2, (top - y) / 2, t / 2))
  }
}

export const pipeColor = COLORS.pipe
