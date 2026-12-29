// Sculpts the monster and writes public/models/monster.bin (own work, no outside assets).
// The body is a signed distance field (bones, ribs, sinews), meshed with marching
// tetrahedra, simplified to two detail levels, skinned by distance to the bones.
//   npm run make:monster
import { mkdirSync, writeFileSync } from 'node:fs'
import { MeshoptSimplifier } from 'meshoptimizer'

// --- Skeleton: metres, standing in a T-pose, facing +Z. name: [parent, head x, y, z, tail x, y, z]
const B = {
  hips: [null, 0, 0, 0, 0, 0.16, 0.0],
  spine: ['hips', 0, 0.16, 0, 0, 0.4, -0.03],
  chest: ['spine', 0, 0.4, -0.03, 0, 0.66, 0.0],
  neck: ['chest', 0, 0.66, 0, 0, 0.84, 0.07],
  head: ['neck', 0, 0.84, 0.07, 0, 0.98, 0.16],
  jaw: ['head', 0, 0.83, 0.1, 0, 0.76, 0.27],
}
for (const [s, k] of [['L', 1], ['R', -1]]) {
  B[`armA${s}`] = ['chest', 0.17 * k, 0.62, 0, 0.71 * k, 0.62, 0]
  B[`armB${s}`] = [`armA${s}`, 0.71 * k, 0.62, 0, 1.28 * k, 0.62, 0]
  B[`hand${s}`] = [`armB${s}`, 1.28 * k, 0.62, 0, 1.52 * k, 0.62, 0]
  B[`legA${s}`] = ['hips', 0.1 * k, 0, 0, 0.17 * k, -0.5, 0.02]
  B[`legB${s}`] = [`legA${s}`, 0.17 * k, -0.5, 0.02, 0.2 * k, -1.0, -0.04]
  B[`foot${s}`] = [`legB${s}`, 0.2 * k, -1.0, -0.04, 0.2 * k, -1.07, 0.24]
}
// Longer reach: the arm from ARM.from to the wrist is stretched, the hand keeps its size.
const ARM = { from: 0.3, wrist: 1.28, stretch: 1.2 }
const ARM_EXTRA = (ARM.wrist - ARM.from) * (ARM.stretch - 1)
const reachOut = (x) => (x <= ARM.from ? x : x >= ARM.wrist ? x + ARM_EXTRA : ARM.from + (x - ARM.from) * ARM.stretch)
const reachIn = (x) => (x <= ARM.from ? x : x >= ARM.wrist + ARM_EXTRA ? x - ARM_EXTRA : ARM.from + (x - ARM.from) / ARM.stretch)
for (const [k, b] of Object.entries(B)) if (/^(arm|hand)/.test(k)) for (const i of [1, 4]) b[i] = Math.sign(b[i]) * reachOut(Math.abs(b[i]))
const names = Object.keys(B)

// --- Distance field ---------------------------------------------------------------------------
const len = Math.hypot
const mix = (a, b, t) => a + (b - a) * t
const clamp01 = (v) => Math.max(0, Math.min(1, v))
// Capsule with two radii.
const cone = (p, a, b, r0, r1) => {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2]
  const t = clamp01(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy + (p[2] - a[2]) * dz) / (dx * dx + dy * dy + dz * dz))
  return len(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t, p[2] - a[2] - dz * t) - mix(r0, r1, t)
}
const ball = (p, c, r) => len(p[0] - c[0], p[1] - c[1], p[2] - c[2]) - r
const egg = (p, c, r) => {
  const k = len((p[0] - c[0]) / r[0], (p[1] - c[1]) / r[1], (p[2] - c[2]) / r[2])
  return (k - 1) * Math.min(...r)
}
const smin = (a, b, k) => {
  const h = clamp01(0.5 + (0.5 * (b - a)) / k)
  return mix(b, a, h) - k * h * (1 - h)
}
const smax = (a, b, k) => -smin(-a, -b, k)
const hash = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s) }
const noise = (x, y, z) => {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z)
  let u = x - X, v = y - Y, w = z - Z
  u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); w = w * w * (3 - 2 * w)
  const c = (i, j, k) => hash(X + i, Y + j, Z + k)
  return mix(mix(mix(c(0, 0, 0), c(1, 0, 0), u), mix(c(0, 1, 0), c(1, 1, 0), u), v), mix(mix(c(0, 0, 1), c(1, 0, 1), u), mix(c(0, 1, 1), c(1, 1, 1), u), v), w)
}

function field(q) {
  // Mirror: sculpt the left half only.
  const p = [reachIn(Math.abs(q[0])), q[1], q[2]]
  // Torso: pelvis, sunken belly, barrel chest.
  let d = egg(p, [0, 0.02, -0.005], [0.125, 0.1, 0.09])
  d = smin(d, cone(p, [0, 0.08, -0.02], [0, 0.34, -0.045], 0.062, 0.07), 0.06)
  d = smin(d, egg(p, [0, 0.52, -0.005], [0.165, 0.19, 0.125]), 0.07)
  d = smax(d, -egg(p, [0, 0.29, 0.13], [0.11, 0.13, 0.09]), 0.05) // hollow under the ribs
  // Hip blades.
  d = smin(d, cone(p, [0.05, 0.07, 0.05], [0.12, 0.09, -0.01], 0.022, 0.028), 0.03)
  // Ribs: hoops round the chest, open at the front.
  for (let i = 0; i < 7; i++) {
    const y = 0.37 + i * 0.042
    const w = 0.158 - Math.abs(i - 3.4) * 0.011
    const drop = (p[2] + 0.12) * 0.35
    const r = len(p[0] / 1.18, p[2] + 0.005)
    const ring = len(r - w * 0.83, p[1] - y + drop * 0.55) - 0.0105
    const cut = p[2] > 0.1 && p[0] < 0.035 ? 0.03 : 0
    d = smin(d, ring + cut, 0.013)
  }
  // Breast bone, collar bone, shoulder blade.
  d = smin(d, cone(p, [0, 0.42, 0.115], [0, 0.6, 0.1], 0.012, 0.018), 0.025)
  d = smin(d, cone(p, [0.02, 0.62, 0.085], [0.17, 0.655, 0.0], 0.014, 0.02), 0.022)
  d = smin(d, egg(p, [0.105, 0.56, -0.1], [0.062, 0.1, 0.03]), 0.035)
  // Spine ridge: a row of knobs with spikes.
  for (let i = 0; i < 13; i++) {
    const t = i / 12
    const y = 0.03 + t * 0.72
    const z = -0.075 - Math.sin(t * Math.PI) * 0.052 + (t > 0.85 ? (t - 0.85) * 0.5 : 0)
    d = smin(d, ball(p, [0, y, z], 0.021), 0.02)
    d = smin(d, cone(p, [0, y, z - 0.01], [0, y - 0.016, z - 0.052 - 0.014 * Math.sin(i * 2.4)], 0.015, 0.004), 0.012)
  }
  // Neck and skull: long, low brow, deep sockets, muzzle.
  d = smin(d, cone(p, [0, 0.66, -0.01], [0, 0.86, 0.07], 0.058, 0.046), 0.05)
  d = smin(d, cone(p, [0.03, 0.64, 0.04], [0.035, 0.84, 0.07], 0.014, 0.012), 0.02)
  let h = egg(p, [0, 0.93, 0.085], [0.088, 0.088, 0.115])
  h = smin(h, cone(p, [0, 0.9, 0.15], [0, 0.875, 0.265], 0.062, 0.043), 0.04)
  h = smin(h, cone(p, [0.02, 0.965, 0.165], [0.078, 0.95, 0.12], 0.016, 0.018), 0.02) // brow
  h = smin(h, cone(p, [0.075, 0.9, 0.1], [0.045, 0.875, 0.2], 0.018, 0.013), 0.018) // cheek bone
  h = smax(h, -ball(p, [0.045, 0.925, 0.192], 0.029), 0.012)
  h = smax(h, -ball(p, [0.013, 0.895, 0.315], 0.012), 0.008)
  h = smax(h, -egg(p, [0, 0.836, 0.26], [0.078, 0.017, 0.12]), 0.006) // mouth, open to the cheeks
  d = smin(d, h, 0.022)
  // Jaw.
  let j = cone(p, [0.062, 0.835, 0.1], [0.026, 0.79, 0.255], 0.018, 0.016)
  j = smin(j, cone(p, [0, 0.787, 0.262], [0.026, 0.79, 0.255], 0.017, 0.016), 0.012)
  d = Math.min(d, smin(d, j, 0.008))
  // Arm: ball joint, two thin bones with sinew, elbow knob, long fingers.
  d = smin(d, ball(p, [0.178, 0.625, 0], 0.05), 0.04)
  d = smin(d, cone(p, [0.18, 0.62, 0], [0.45, 0.62, 0.006], 0.044, 0.036), 0.03)
  d = smin(d, cone(p, [0.42, 0.62, 0.006], [0.71, 0.62, 0], 0.036, 0.024), 0.025)
  d = smin(d, ball(p, [0.71, 0.62, -0.008], 0.036), 0.02)
  d = smin(d, cone(p, [0.72, 0.628, 0], [0.98, 0.627, 0.004], 0.033, 0.028), 0.02)
  d = smin(d, cone(p, [0.9, 0.62, 0], [1.28, 0.62, 0], 0.026, 0.017), 0.02)
  d = smin(d, cone(p, [0.74, 0.6, 0.014], [1.27, 0.612, 0.012], 0.013, 0.009), 0.012)
  d = smin(d, egg(p, [1.32, 0.62, 0], [0.056, 0.02, 0.043]), 0.02)
  for (let f = 0; f < 4; f++) {
    const z = 0.036 - f * 0.024
    const l = [0.185, 0.215, 0.205, 0.165][f]
    const a = [1.35, 0.62, z]
    const m = [1.35 + l * 0.5, 0.628, z * 1.7]
    const e = [1.35 + l * 0.86, 0.605, z * 2.0]
    d = smin(d, cone(p, a, m, 0.0125, 0.0105), 0.01)
    d = smin(d, ball(p, m, 0.0135), 0.006)
    d = smin(d, cone(p, m, e, 0.0105, 0.009), 0.006)
    d = smin(d, cone(p, e, [e[0] + 0.085, 0.566, e[2]], 0.0105, 0.0015), 0.004) // claw
  }
  d = smin(d, cone(p, [1.3, 0.618, 0.035], [1.36, 0.6, 0.094], 0.0135, 0.0095), 0.012)
  d = smin(d, cone(p, [1.36, 0.6, 0.094], [1.395, 0.578, 0.112], 0.009, 0.002), 0.005)
  // Leg: wasted thigh, big knee, long shin, clawed foot.
  d = smin(d, ball(p, [0.105, 0, 0], 0.056), 0.04)
  d = smin(d, cone(p, [0.105, 0, 0], [0.14, -0.24, 0.024], 0.062, 0.05), 0.04)
  d = smin(d, cone(p, [0.14, -0.22, 0.02], [0.17, -0.5, 0.02], 0.05, 0.03), 0.03)
  d = smin(d, ball(p, [0.17, -0.5, 0.034], 0.043), 0.022)
  d = smin(d, cone(p, [0.172, -0.52, 0.005], [0.187, -0.73, -0.026], 0.034, 0.034), 0.02)
  d = smin(d, cone(p, [0.185, -0.7, -0.02], [0.2, -1.0, -0.04], 0.029, 0.018), 0.022)
  d = smin(d, cone(p, [0.18, -0.55, 0.03], [0.2, -0.98, -0.018], 0.014, 0.01), 0.012)
  d = smin(d, ball(p, [0.2, -1.0, -0.045], 0.03), 0.016)
  d = smin(d, cone(p, [0.2, -1.015, -0.02], [0.2, -1.05, 0.1], 0.024, 0.027), 0.02)
  for (let f = 0; f < 4; f++) {
    const x = 0.2 + (f - 1.35) * 0.029
    const l = [0.1, 0.13, 0.125, 0.09][f]
    const e = [0.2 + (f - 1.35) * 0.046, -1.058, 0.1 + l]
    d = smin(d, cone(p, [x, -1.05, 0.095], e, 0.0145, 0.0115), 0.012)
    d = smin(d, cone(p, e, [e[0], -1.078, e[2] + 0.055], 0.01, 0.002), 0.005)
  }
  // Dried, stringy skin: fibres along the limbs, wrinkles across the body.
  const arm = p[0] > 0.24 && p[1] > 0.5
  const n = arm ? noise(p[0] * 9, p[1] * 85, p[2] * 85) : noise(p[0] * 70, p[1] * 15, p[2] * 70)
  const fine = noise(p[0] * 45, p[1] * 45, p[2] * 45)
  const soft = Math.min(1, Math.max(0, (p[0] > 1.27 ? 0.25 : 1)))
  return d - (p[0] > 1.34 ? 0.001 : 0.0065) + ((n - 0.5) * 0.0105 + (fine - 0.5) * 0.007) * soft
}

// --- Marching tetrahedra on a grid (watertight, no tables to get wrong) -------------------------
const H = 0.0125
const lo = [-1.875, -1.12, -0.24]
const N = [Math.ceil(3.75 / H), Math.ceil(2.18 / H), Math.ceil(0.68 / H)]
console.log('grid', N.join(' x '))
const at = (i, j, k) => (k * (N[1] + 1) + j) * (N[0] + 1) + i
const V = new Float32Array((N[0] + 1) * (N[1] + 1) * (N[2] + 1))
for (let k = 0; k <= N[2]; k++) for (let j = 0; j <= N[1]; j++) for (let i = 0; i <= N[0]; i++) V[at(i, j, k)] = field([lo[0] + i * H, lo[1] + j * H, lo[2] + k * H])
const verts = []
const index = []
const edges = new Map()
const pos = (id) => {
  const w = N[0] + 1
  const h = N[1] + 1
  return [lo[0] + (id % w) * H, lo[1] + (Math.floor(id / w) % h) * H, lo[2] + Math.floor(id / (w * h)) * H]
}
const cut = (a, b) => {
  const key = a < b ? a * V.length + b : b * V.length + a
  let v = edges.get(key)
  if (v === undefined) {
    const t = V[a] / (V[a] - V[b])
    const p = pos(a)
    const q = pos(b)
    v = verts.length / 3
    verts.push(mix(p[0], q[0], t), mix(p[1], q[1], t), mix(p[2], q[2], t))
    edges.set(key, v)
  }
  return v
}
const TETS = [[0, 5, 1, 6], [0, 1, 2, 6], [0, 2, 3, 6], [0, 3, 7, 6], [0, 7, 4, 6], [0, 4, 5, 6]]
for (let k = 0; k < N[2]; k++) for (let j = 0; j < N[1]; j++) for (let i = 0; i < N[0]; i++) {
  const c = [at(i, j, k), at(i + 1, j, k), at(i + 1, j + 1, k), at(i, j + 1, k), at(i, j, k + 1), at(i + 1, j, k + 1), at(i + 1, j + 1, k + 1), at(i, j + 1, k + 1)]
  let ins = 0
  for (const id of c) if (V[id] < 0) ins++
  if (!ins || ins === 8) continue
  for (const t of TETS) {
    const inside = t.map((q) => c[q]).filter((id) => V[id] < 0)
    const outside = t.map((q) => c[q]).filter((id) => V[id] >= 0)
    if (!inside.length || !outside.length) continue
    if (inside.length === 1) index.push(cut(inside[0], outside[0]), cut(inside[0], outside[1]), cut(inside[0], outside[2]))
    else if (outside.length === 1) index.push(cut(outside[0], inside[0]), cut(outside[0], inside[1]), cut(outside[0], inside[2]))
    else {
      const a = cut(inside[0], outside[0]), b = cut(inside[0], outside[1]), d = cut(inside[1], outside[1]), e = cut(inside[1], outside[0])
      index.push(a, b, d, a, d, e)
    }
  }
}
console.log('raw', verts.length / 3, 'vertices', index.length / 3, 'triangles')

// --- Simplify, normals, colour, weights --------------------------------------------------------------
await MeshoptSimplifier.ready
const P = new Float32Array(verts)
// The tetrahedra leave triangles facing either way; the simplifier needs them consistent.
{
  const mid = [0, 0, 0]
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [index[i] * 3, index[i + 1] * 3, index[i + 2] * 3]
    const u = [0, 1, 2].map((k) => P[b + k] - P[a + k])
    const w = [0, 1, 2].map((k) => P[c + k] - P[a + k])
    const x = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]
    for (const k of [0, 1, 2]) mid[k] = (P[a + k] + P[b + k] + P[c + k]) / 3
    const l = len(...x) || 1
    if (field(mid.map((v, k) => v + (x[k] / l) * 0.004)) < field(mid.map((v, k) => v - (x[k] / l) * 0.004))) [index[i + 1], index[i + 2]] = [index[i + 2], index[i + 1]]
  }
}
const lods = [9500, 2600].map((tris) => MeshoptSimplifier.simplify(new Uint32Array(index), P, 3, tris * 3, 1)[0])
const grad = (p, e = 0.004) => {
  const g = [0, 1, 2].map((a) => {
    const u = [...p]
    const v = [...p]
    u[a] += e
    v[a] -= e
    return field(u) - field(v)
  })
  const l = len(...g) || 1
  return g.map((v) => v / l)
}
const used = new Map()
const out = { pos: [], nor: [], col: [], ji: [], jw: [] }
const bones = names.map((n) => B[n])
const add = (p, n, color, only = -1) => {
  out.pos.push(...p)
  out.nor.push(...n)
  out.col.push(...color)
  let w = bones.map((b, i) => {
    if (only >= 0) return [i, i === only ? 1 : 0]
    const side = names[i].at(-1)
    if (/[LR]$/.test(names[i]) && ((side === 'L' && p[0] < -0.02) || (side === 'R' && p[0] > 0.02))) return [i, 0]
    const d = Math.max(0.004, cone(p, b.slice(1, 4), b.slice(4, 7), 0, 0))
    let k = 1 / d ** 3.2
    // The jaw must not pull the skull or the upper lip with it, nor the arms the ribs.
    if (names[i] === 'jaw') k *= p[1] < (p[2] > 0.2 ? 0.822 : 0.832) && p[2] > 0.05 ? 6 : 0
    if (names[i].startsWith('armA') && Math.abs(p[0]) < 0.15) k *= 0.15
    if (names[i].startsWith('legA') && p[1] > 0.02) k *= 0.2
    return [i, k]
  })
  w = w.sort((a, b) => b[1] - a[1]).slice(0, 4)
  const sum = w.reduce((a, b) => a + b[1], 0)
  const q = w.map(([, v]) => Math.round((v / sum) * 255))
  q[0] += 255 - q.reduce((a, b) => a + b, 0)
  out.ji.push(...w.map(([i]) => i))
  out.jw.push(...q)
  return out.pos.length / 3 - 1
}
const remap = (list) => Array.from(list, (i) => {
  if (!used.has(i)) {
    const p = [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]
    const n = grad(p)
    // Cavities are darker (sampled in the field), bony edges paler.
    const ao = clamp01(field([p[0] + n[0] * 0.035, p[1] + n[1] * 0.035, p[2] + n[2] * 0.035]) / 0.033)
    const ao2 = clamp01(field([p[0] + n[0] * 0.012, p[1] + n[1] * 0.012, p[2] + n[2] * 0.012]) / 0.0115)
    const v = noise(p[0] * 22 + 5, p[1] * 22, p[2] * 22)
    const k = (0.3 + 0.7 * ao) * (0.45 + 0.55 * ao2) * (0.82 + 0.36 * v)
    used.set(i, add(p, n, [0.43 * k, 0.345 * k, 0.255 * k]))
  }
  return used.get(i)
})
const main = lods.map(remap)

// Teeth and eyes, bound to the head and the jaw.
const head = names.indexOf('head')
const jaw = names.indexOf('jaw')
const spike = (list, base, tip, r, bone) => {
  const s = 4
  const top = add(tip, grad(tip), [0.72, 0.66, 0.5], bone)
  const ring = []
  for (let i = 0; i < s; i++) {
    const a = (i / s) * Math.PI * 2
    ring.push(add([base[0] + Math.cos(a) * r, base[1], base[2] + Math.sin(a) * r], [Math.cos(a), 0, Math.sin(a)], [0.6, 0.52, 0.36], bone))
  }
  const up = tip[1] > base[1]
  for (let i = 0; i < s; i++) list.push(top, ring[up ? (i + 1) % s : i], ring[up ? i : (i + 1) % s])
}
const teeth = []
for (let i = 0; i < 7; i++) {
  const a = (i / 6 - 0.5) * 2.5
  const x = Math.sin(a) * 0.04
  const z = 0.222 + Math.cos(a) * 0.058
  spike(teeth, [x, 0.852, z], [x * 0.96, 0.822 - (i % 2) * 0.008, z + 0.004], 0.0068, head)
  spike(teeth, [x * 0.9, 0.798, z - 0.004], [x * 0.88, 0.83 + (i % 2) * 0.007, z - 0.002], 0.006, jaw)
}
main[0].push(...teeth)
const eyes = []
for (const s of [1, -1]) {
  const c = [0.045 * s, 0.925, 0.186]
  const rows = 6
  const cols = 10
  let last = null
  for (let j = 0; j <= rows; j++) {
    const t = (j / rows) * Math.PI
    const ring = []
    for (let i = 0; i <= cols; i++) {
      const a = (i / cols) * Math.PI * 2
      const n = [Math.sin(t) * Math.cos(a), Math.cos(t), Math.sin(t) * Math.sin(a)]
      const pupil = n[2] > 0.955 ? 0.12 : n[2] > 0.86 ? 0.62 : 1
      ring.push(add(c.map((v, q) => v + n[q] * 0.0245), n, [0.93 * pupil, 0.9 * pupil, 0.78 * pupil], head))
    }
    if (last) for (let i = 0; i < cols; i++) eyes.push(last[i], last[i + 1], ring[i + 1], last[i], ring[i + 1], ring[i])
    last = ring
  }
}
// Every triangle faces the way its normals point.
for (const list of [...main, eyes]) for (let i = 0; i < list.length; i += 3) {
  const [a, b, c] = [list[i], list[i + 1], list[i + 2]].map((v) => out.pos.slice(v * 3, v * 3 + 3))
  const u = b.map((v, k) => v - a[k])
  const w = c.map((v, k) => v - a[k])
  const x = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]
  let dot = 0
  for (let q = 0; q < 3; q++) for (let k = 0; k < 3; k++) dot += x[k] * out.nor[list[i + q] * 3 + k]
  if (dot < 0) [list[i + 1], list[i + 2]] = [list[i + 2], list[i + 1]]
}

// --- File: JSON header, then typed arrays (4-byte aligned) -----------------------------------------------
const EXTENT = 1.95 // m, the longest coordinate the 16-bit positions can hold
const S = 32767 / EXTENT
const count = out.pos.length / 3
const parts = {
  position: new Int16Array(count * 4),
  normal: new Int8Array(count * 4),
  color: new Uint8Array(count * 4),
  skinIndex: Uint8Array.from(out.ji),
  skinWeight: Uint8Array.from(out.jw),
  lod0: Uint16Array.from(main[0]),
  lod1: Uint16Array.from(main[1]),
  eyes: Uint16Array.from(eyes),
}
for (let i = 0; i < count; i++) for (let k = 0; k < 3; k++) {
  parts.position[i * 4 + k] = Math.round(out.pos[i * 3 + k] * S)
  parts.normal[i * 4 + k] = Math.round(out.nor[i * 3 + k] * 127)
  parts.color[i * 4 + k] = Math.round(clamp01(out.col[i * 3 + k]) * 255)
}
const chunks = []
const table = {}
let offset = 0
for (const [k, a] of Object.entries(parts)) {
  const bytes = Buffer.from(a.buffer, a.byteOffset, a.byteLength)
  table[k] = [offset, a.length, a.constructor.name]
  const pad = (4 - (bytes.length % 4)) % 4
  chunks.push(bytes, Buffer.alloc(pad))
  offset += bytes.length + pad
}
let header = Buffer.from(JSON.stringify({ scale: EXTENT, count, table, bones: names.map((n) => ({ name: n, parent: B[n][0], head: B[n].slice(1, 4), tail: B[n].slice(4, 7) })) }))
header = Buffer.concat([header, Buffer.alloc((4 - (header.length % 4)) % 4, 32)])
const size = Buffer.alloc(4)
size.writeUInt32LE(header.length)
mkdirSync(new URL('../public/models/', import.meta.url), { recursive: true })
const file = Buffer.concat([size, header, ...chunks])
writeFileSync(new URL('../public/models/monster.bin', import.meta.url), file)
console.log(`monster.bin ${(file.length / 1024).toFixed(0)} KB, ${count} vertices, ${main.map((l) => l.length / 3).join(' / ')} triangles + ${eyes.length / 3} for the eyes`)
