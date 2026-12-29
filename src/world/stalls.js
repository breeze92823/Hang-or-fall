// The three stalls and the 3RD PERSON sign of the starting room (images 1 to 5).
// Everything is built from boxes, tubes and arcs in the stall's own frame: `o` origin on
// the floor, +a to the stall's right (seen from the front), +c out toward the customer.
import { COLORS } from '../config.js'
import { mulberry32 } from '../shared/rules.js'
import { boxC, decal, neonPad } from './shapes.js'
import { LAYER } from './textures.js'
import { aspectOf } from './decals.js'

function frame(b, d, ox, oz, yaw) {
  const cs = Math.round(Math.cos(yaw))
  const sn = Math.round(Math.sin(yaw))
  const R = [cs, 0, -sn] // stall right
  const F = [sn, 0, cs] // stall front
  const at = (a, y, c) => [ox + R[0] * a + F[0] * c, y, oz + R[2] * a + F[2] * c]
  const tilt = (k) => {
    // Basis leaning back by k radians around the right axis.
    const c = Math.cos(k)
    const s = Math.sin(k)
    return { x: R, y: [-F[0] * s, c, -F[2] * s], z: [F[0] * c, s, F[2] * c] }
  }
  const roll = (k) => {
    const c = Math.cos(k)
    const s = Math.sin(k)
    return { x: [R[0] * c, s, R[2] * c], y: [-R[0] * s, c, -R[2] * s], z: F }
  }
  const turn = (k) => {
    const c = Math.cos(k)
    const s = Math.sin(k)
    return { x: [R[0] * c - F[0] * s, 0, R[2] * c - F[2] * s], y: [0, 1, 0], z: [R[0] * s + F[0] * c, 0, R[2] * s + F[2] * c] }
  }
  return {
    b, d, at, R, F, tilt, roll, turn,
    box: (a, y, c, ha, hy, hc, opt = {}) => b.box(...at(a, y, c), ha, hy, hc, { basis: { x: R, y: [0, 1, 0], z: F }, ...opt }),
    tube: (p, q, r, opt) => b.tube(at(...p), at(...q), r, opt),
    ball: (p, r, opt) => b.sphere(at(...p), r, opt),
    arc: (p, r0, r1, half, from, to, segs, opt) => b.arc(at(...p), R, [0, 1, 0], r0, r1, half, from, to, segs, opt),
    sign: (name, p, w, basis, extra) => decal(d, name, p, basis.x, basis.y, w, w / aspectOf(name), extra),
  }
}

const metal = { layer: LAYER.metal }
const C = COLORS

function present(f, a, y, c, s, color, ribbon, k = 0) {
  const o = { basis: f.turn(k) }
  f.box(a, y + s, c, s, s, s, { ...o, color })
  f.box(a, y + s, c, s * 1.03, s * 1.03, s * 0.2, { ...o, color: ribbon, skip: '-y' })
  f.box(a, y + s, c, s * 0.2, s * 1.03, s * 1.03, { ...o, color: ribbon, skip: '-y' })
  f.ball([a - s * 0.3, y + s * 2.18, c], s * 0.3, { color: ribbon, sides: 6, stacks: 4, sy: 0.6 })
  f.ball([a + s * 0.3, y + s * 2.18, c], s * 0.3, { color: ribbon, sides: 6, stacks: 4, sy: 0.6 })
}

function chest(f, a, y, c, s, color = '#c22a20') {
  const gold = { color: '#f2b51c', ...metal }
  f.box(a, y + s * 0.5, c, s, s * 0.5, s * 0.66, { color })
  f.tube([a - s, y + s, c], [a + s, y + s, c], s * 0.66, { sides: 10, caps: 'ab', color, layer: LAYER.plain })
  for (const k of [-0.86, 0, 0.86]) {
    f.box(a + s * k, y + s * 0.5, c, s * 0.12, s * 0.52, s * 0.7, gold)
    f.tube([a + s * (k - 0.12), y + s, c], [a + s * (k + 0.12), y + s, c], s * 0.7, { sides: 10, caps: 'ab', ...gold })
  }
  f.box(a, y + s, c, s * 1.03, s * 0.07, s * 0.71, gold)
  f.box(a, y + s * 0.92, c + s * 0.7, s * 0.2, s * 0.24, s * 0.07, { color: '#ffd84a' })
}

function vase(f, a, y, c, s, color) {
  const o = { color, sides: 10, layer: LAYER.plain }
  f.tube([a, y, c], [a, y + s * 0.8, c], s * 0.32, { ...o, r1: s * 0.62 })
  f.tube([a, y + s * 0.8, c], [a, y + s * 1.5, c], s * 0.62, { ...o, r1: s * 0.28 })
  f.tube([a, y + s * 1.5, c], [a, y + s * 1.8, c], s * 0.28, { ...o, r1: s * 0.42, caps: 'b' })
}

function coins(f, a, y, c, n) {
  for (let i = 0; i < n; i++) f.tube([a, y + i * 0.035, c], [a + ((i * 7) % 3) * 0.008, y + i * 0.035 + 0.03, c], 0.095, { color: i % 2 ? '#ffc81e' : '#eda912', sides: 10, caps: 'b' })
}

function gear(f, a, y, c, r, color, hub = '#3a3a3a') {
  const o = { color, ...metal }
  f.tube([a, y, c - 0.045], [a, y, c + 0.045], r * 0.78, { sides: 16, caps: 'ab', ...o })
  for (let i = 0; i < 8; i++) {
    const w = (i / 8) * Math.PI * 2
    const B = f.roll(w)
    f.b.box(...f.at(a + Math.cos(w) * r * 0.86, y + Math.sin(w) * r * 0.86, c), r * 0.17, r * 0.15, 0.045, { basis: B, ...o })
  }
  f.tube([a, y, c - 0.055], [a, y, c + 0.055], r * 0.34, { sides: 12, caps: 'ab', color: hub })
  f.tube([a, y, c - 0.06], [a, y, c + 0.06], r * 0.16, { sides: 8, caps: 'ab', color: '#e9e4d8' })
}

function toolbox(f, a, y, c, s) {
  f.box(a, y + s * 0.36, c, s, s * 0.36, s * 0.5, { color: '#d32a20' })
  f.box(a, y + s * 0.8, c, s * 0.94, s * 0.1, s * 0.44, { color: '#a81d16' })
  f.box(a, y + s * 1.08, c, s * 0.42, s * 0.05, s * 0.07, { color: '#c9cbc8', ...metal })
  for (const k of [-0.4, 0.4]) f.box(a + s * k, y + s * 0.98, c, s * 0.04, s * 0.12, s * 0.07, { color: '#c9cbc8', ...metal })
  for (const k of [-0.6, 0.6]) f.box(a + s * k, y + s * 0.66, c + s * 0.5, s * 0.1, s * 0.12, s * 0.04, { color: '#e2ddcf', ...metal })
}

const hammer = (f, a, y, c, color) => {
  f.box(a, y + 0.16, c, 0.035, 0.16, 0.03, { color })
  f.box(a + 0.03, y + 0.35, c, 0.12, 0.05, 0.05, { color: '#d8d8d4', ...metal })
}
const battery = (f, a, y, c, color) => {
  f.tube([a, y, c], [a, y + 0.22, c], 0.075, { sides: 10, color: '#22252a' })
  f.tube([a, y + 0.22, c], [a, y + 0.34, c], 0.075, { sides: 10, caps: 'b', color })
  f.tube([a, y + 0.34, c], [a, y + 0.37, c], 0.03, { sides: 6, caps: 'b', color: '#c9cbc8' })
}
const coil = (f, a, y, c, color) => f.arc([a, y + 0.15, c], 0.07, 0.15, 0.05, 0, Math.PI * 2, 12, { color })

// Counter, posts, awning, sign and shelves; `goods` fills it.
function stall(f, colliders, { w, main, dark, sign, signW, plankTone, under, slope = 0.06, goods }) {
  const D = 2.5 // counter front to the back shelf
  const hw = w / 2
  const post = '#e9e4d6'
  // Counter with plank grooves and a dark top.
  f.box(0, 0.5, D - 0.35, hw - 0.08, 0.42, 0.34, { color: main })
  const planks = Math.round(w / 0.42)
  for (let i = 1; i < planks; i++) f.box(-hw + 0.08 + ((w - 0.16) * i) / planks, 0.5, D + 0.0, 0.022, 0.4, 0.012, { color: plankTone, basis: f.roll(slope) })
  for (const s of [-1, 1]) f.box(s * (hw - 0.4), 0.5, D - 1.1, 0.32, 0.42, 0.42, { color: main })
  f.box(0, 0.06, D - 0.35, hw - 0.04, 0.07, 0.38, { color: '#1f1b17' })
  f.box(0, 0.97, D - 0.4, hw, 0.05, 0.46, { color: '#33302b', ...metal })
  // Posts.
  for (const s of [-1, 1]) {
    f.box(s * hw, 1.42, D + 0.12, 0.075, 1.42, 0.075, { color: post })
    f.box(s * hw, 1.32, 0.35, 0.075, 1.32, 0.075, { color: post })
  }
  // Awning: striped slats sloping forward, scalloped lip.
  const n = Math.round(w / 0.4) | 1
  const sw = (w + 0.5) / n
  const back = 2.72
  const front = 2.86
  for (let i = 0; i < n; i++) {
    const a = -(w + 0.5) / 2 + sw * (i + 0.5)
    const color = i % 2 ? '#f1ead8' : main
    const p = (k, y, c) => f.at(a + (k * sw) / 2, y, c)
    f.b.quad(p(-1, back, 0.1), p(1, back, 0.1), p(1, front, D + 0.55), p(-1, front, D + 0.55), [0, 1, 0], { color })
    f.b.quad(p(-1, back - 0.05, 0.1), p(1, back - 0.05, 0.1), p(1, front - 0.05, D + 0.55), p(-1, front - 0.05, D + 0.55), [0, -1, 0], { color: i % 2 ? '#d9d2bf' : under ?? main })
    f.b.quad(p(-1, front + 0.02, D + 0.56), p(1, front + 0.02, D + 0.56), p(1, front - 0.24, D + 0.56), p(-1, front - 0.24, D + 0.56), f.F, { color })
    f.b.arc(f.at(a, front - 0.24, D + 0.54), f.R, [0, 1, 0], 0, sw / 2, 0.02, Math.PI, Math.PI * 2, 5, { color })
  }
  for (const s of [-1, 1]) f.tube([s * (hw + 0.25) - 0.09, front - 0.03, D + 0.5], [s * (hw + 0.25) + 0.09, front - 0.03, D + 0.5], 0.2, { sides: 12, caps: 'ab', color: s < 0 ? main : '#efe6cf', layer: LAYER.plain })
  // Light tube under the awning.
  f.box(0, back - 0.02, D * 0.62, hw * 0.55, 0.035, 0.07, { color: '#fff8e2', glow: 2.3 })
  // Sign: cream frame, colour face, leaning back.
  const B = f.tilt(-0.12)
  const sy = front + 0.55
  f.b.box(...f.at(0, sy, D + 0.32), signW / 2 + 0.09, 0.5, 0.06, { basis: B, color: C.cream })
  f.b.box(...f.at(0, sy, D + 0.37), signW / 2, 0.42, 0.045, { basis: B, color: main })
  const face = f.at(0, sy, D + 0.37 + 0.055)
  const wide = Math.min(signW * 0.9, 0.72 * aspectOf(sign))
  f.sign(sign, face, wide, B, { glow: 0.98 })
  // Back shelves.
  f.box(0, 1.0, 0.16, hw - 0.1, 0.98, 0.06, { color: '#6b3f22', layer: LAYER.planks })
  for (const y of [0.55, 1.12, 1.66]) f.box(0, y, 0.42, hw - 0.1, 0.03, 0.26, { color: dark })
  for (const s of [-1, 1]) f.box(s * (hw - 0.1), 1.0, 0.38, 0.05, 1.0, 0.32, { color: '#26231f' })
  goods(f, D, hw)
  // Solid: counter and shelf as one block, so nobody walks behind it.
  const q = f.at(0, 1.45, D / 2 + 0.05)
  const alongX = Math.abs(f.R[0]) > 0.5
  colliders.push(boxC(q[0], q[1], q[2], alongX ? hw + 0.08 : D / 2 + 0.1, 1.45, alongX ? D / 2 + 0.1 : hw + 0.08))
}

export function buildStalls(b, d, colliders, pads) {
  // SHOP: north wall, right corner, facing the room.
  const shop = frame(b, d, pads.shop.x, 0.15, 0)
  stall(shop, colliders, {
    w: 4.2, main: C.orange, dark: '#3a2a1c', sign: 'shop', signW: 2.5, plankTone: '#b75d0e', under: '#d0721a',
    goods(f, D, hw) {
      const rnd = mulberry32(5)
      const tones = ['#d42a24', '#2f8fd6', '#f0b41e', '#d42a24', '#c22b6a']
      const top = 1.02
      present(f, -hw + 0.35, top, D - 0.4, 0.2, '#d42a24', '#f6c62a', 0.2)
      present(f, -hw + 0.85, top, D - 0.55, 0.15, '#f0b41e', '#d42a24', -0.3)
      coins(f, -0.72, top, D - 0.28, 9)
      coins(f, -0.5, top, D - 0.42, 13)
      coins(f, -0.52, top, D - 0.2, 6)
      chest(f, 0.05, top, D - 0.42, 0.33)
      vase(f, 0.68, top, D - 0.38, 0.27, '#c06a2a')
      present(f, 1.12, top, D - 0.42, 0.17, '#2f8fd6', '#f6c62a', 0.35)
      present(f, 1.55, top, D - 0.4, 0.2, '#2f8fd6', '#f1ead8', -0.2)
      for (const y of [0.58, 1.15, 1.69]) for (let a = -hw + 0.35; a < hw - 0.2; a += 0.46) {
        const r = rnd()
        if (r < 0.45) chest(f, a, y, 0.42, 0.17)
        else if (r < 0.85) present(f, a, y, 0.42, 0.13 + rnd() * 0.05, tones[Math.floor(rnd() * 5)], '#f6c62a', rnd() - 0.5)
        else vase(f, a, y, 0.42, 0.2, '#c98a2e')
      }
    },
  })
  neonPad(b, pads.shop, C.neonOrange)

  // UPGRADES: north wall, left of the arch.
  const up = frame(b, d, pads.upgrades.x, 0.15, 0)
  stall(up, colliders, {
    w: 4.8, main: C.yellow, dark: '#2c2722', sign: 'upgrades', signW: 3.7, plankTone: '#c4620f', under: '#35cfa8', slope: 0.34,
    goods(f, D, hw) {
      const top = 1.02
      toolbox(f, -0.4, top, D - 0.42, 0.42)
      toolbox(f, 0.75, top, D - 0.5, 0.3)
      gear(f, 1.62, top + 0.42, D - 0.55, 0.42, '#9a9c9c')
      gear(f, 1.85, top + 0.26, D - 0.28, 0.27, '#f0b41e')
      battery(f, -1.25, top, D - 0.4, '#24b6d8')
      battery(f, -1.45, top, D - 0.35, '#f0b41e')
      f.tube([-1.95, top, D - 0.4], [-1.95, top + 0.2, D - 0.4], 0.12, { r1: 0.16, sides: 10, color: '#c9652a' })
      f.ball([-1.95, top + 0.32, D - 0.4], 0.16, { color: '#3fae3a', sides: 8, stacks: 5 })
      for (let i = 0; i < 4; i++) gear(f, 0.45 + i * 0.42, 1.92, 0.42, 0.2, i % 2 ? '#f0b41e' : '#a4a6a6')
      for (let i = 0; i < 3; i++) gear(f, 0.45 + i * 0.4, 1.37, 0.42, 0.18, i === 2 ? '#a4a6a6' : '#f0b41e')
      for (let i = 0; i < 4; i++) coil(f, -hw + 0.35 + i * 0.36, 1.69, 0.42, i % 2 ? '#e9e4d6' : '#f0b41e')
      for (let i = 0; i < 4; i++) hammer(f, -hw + 0.35 + i * 0.33, 1.15, 0.42, ['#f0b41e', '#24b6d8', '#d32a20'][i % 3])
      for (let i = 0; i < 5; i++) battery(f, 1.72 + (i % 2) * 0.17 + Math.floor(i / 2) * 0.05, i < 2 ? 1.15 : 0.58, 0.4, i % 2 ? '#f0b41e' : '#24b6d8')
      for (let i = 0; i < 3; i++) toolbox(f, -1.5 + i * 0.95, 0.58, 0.42, 0.24)
      for (let i = 0; i < 3; i++) hammer(f, -0.55 + i * 0.3, 1.69, 0.42, ['#f0b41e', '#24b6d8', '#d32a20'][i])
    },
  })
  neonPad(b, pads.upgrades, C.neonYellow)

  // EQUIPMENT: west wall, facing east.
  const eq = frame(b, d, -12.85, pads.equipment.z, Math.PI / 2)
  stall(eq, colliders, {
    w: 4.6, main: C.teal, dark: '#24332e', sign: 'equipment', signW: 3.4, plankTone: '#148a70', under: '#1ea888',
    goods(f, D, hw) {
      const top = 1.02
      const rope = (a, y, c, color) => {
        for (let i = 0; i < 4; i++) f.b.arc(f.at(a, y + 0.05 + i * 0.055, c), f.R, f.F, 0.1, 0.17, 0.028, 0, Math.PI * 2, 12, { color })
      }
      const glove = (a, y, c, color) => {
        f.box(a, y + 0.14, c, 0.09, 0.14, 0.05, { color })
        f.box(a, y + 0.31, c, 0.1, 0.05, 0.055, { color: '#f1ead8' })
        f.box(a + 0.11, y + 0.13, c, 0.035, 0.07, 0.04, { color })
      }
      const lantern = (a, y, c) => {
        f.tube([a, y, c], [a, y + 0.06, c], 0.12, { sides: 8, caps: 'b', color: '#2b2b2b' })
        f.tube([a, y + 0.06, c], [a, y + 0.26, c], 0.085, { sides: 8, color: '#ffe9a0', glow: 1.7 })
        f.tube([a, y + 0.26, c], [a, y + 0.36, c], 0.12, { r1: 0.03, sides: 8, color: '#2b2b2b' })
        f.arc([a, y + 0.36, c], 0.07, 0.09, 0.01, 0, Math.PI, 6, { color: '#2b2b2b' })
      }
      const rocks = (a, y, c) => {
        for (const [i, [p, q, r]] of [[-0.12, 0, 0.1], [0.1, 0.02, 0.11], [0, 0.12, 0.09], [0.02, -0.1, 0.08]].entries()) f.ball([a + p, y + r * 0.6 + (i === 2 ? 0.1 : 0), c + q * 0.6], r, { color: ['#7c7f82', '#93969a', '#6a6d70'][i % 3], sides: 6, stacks: 4, sy: 0.8 })
      }
      rocks(-1.6, top, D - 0.4)
      rocks(-1.15, top, D - 0.48)
      rope(-0.45, top, D - 0.42, '#d9b36a')
      lantern(0.15, top, D - 0.4)
      lantern(0.55, top, D - 0.46)
      glove(1.05, top, D - 0.4, '#24b6d8')
      glove(1.4, top, D - 0.4, '#e8801c')
      for (let i = 0; i < 5; i++) glove(-hw + 0.45 + i * 0.36, 1.69, 0.42, ['#e8801c', '#24b6d8', '#d32a20'][i % 3])
      for (let i = 0; i < 4; i++) rope(0.4 + i * 0.44, 1.69, 0.42, ['#d9b36a', '#e9e4d6', '#c98a2e'][i % 3])
      for (let i = 0; i < 4; i++) rocks(-hw + 0.5 + i * 0.5, 1.15, 0.42)
      for (let i = 0; i < 4; i++) lantern(0.45 + i * 0.42, 1.15, 0.42)
      for (let i = 0; i < 5; i++) toolbox(f, -1.7 + i * 0.85, 0.58, 0.42, 0.22)
    },
  })
  neonPad(b, pads.equipment, C.neonCyan)

  // 3RD PERSON sign behind its pad.
  const s = frame(b, d, pads.view.x - 0.2, pads.view.z - pads.view.hz - 0.55, 0)
  const board = { color: C.black }
  for (const k of [-1, 1]) {
    s.box(k * 1.42, 1.5, 0, 0.16, 1.5, 0.12, board)
    s.box(k * 1.42, 0.05, 0, 0.2, 0.05, 0.16, board)
  }
  s.box(0, 2.62, 0.05, 1.95, 0.52, 0.12, board)
  s.box(0, 1.02, 0.05, 1.85, 0.34, 0.12, board)
  const flat = s.tilt(0)
  s.sign('person', s.at(0, 2.62, 0.18), 3.55, flat, { glow: 1.0 })
  s.sign('step', s.at(0, 1.02, 0.18), 3.4, flat, { glow: 0.92 })
  // Camera with a blue lens between two curved arrows.
  s.box(0, 1.74, 0.02, 0.42, 0.25, 0.14, { color: '#2a2a2c' })
  s.box(-0.1, 2.02, 0.02, 0.17, 0.07, 0.11, { color: '#3a3a3d' })
  s.box(0.3, 1.93, 0.17, 0.09, 0.05, 0.02, { color: '#fdf7e4', glow: 1.2 })
  s.tube([0, 1.72, 0.14], [0, 1.72, 0.3], 0.23, { sides: 18, caps: 'b', color: '#efe9da' })
  s.tube([0, 1.72, 0.3], [0, 1.72, 0.32], 0.185, { sides: 18, caps: 'b', color: '#242426' })
  s.tube([0, 1.72, 0.32], [0, 1.72, 0.335], 0.15, { sides: 18, caps: 'b', color: '#2f8fd0' })
  s.tube([-0.04, 1.77, 0.335], [-0.04, 1.77, 0.342], 0.045, { sides: 8, caps: 'b', color: '#bfeaff', glow: 1.1 })
  s.tube([0, 1.35, 0.02], [0, 1.5, 0.02], 0.07, { sides: 8, color: '#cfc9ba' })
  const blue = { color: '#4fb4dc', glow: 1.0 }
  const mint = { color: '#3fd9b0', glow: 1.0 }
  s.arc([-0.42, 1.72, 0.1], 0.32, 0.43, 0.05, Math.PI * 0.62, Math.PI * 1.42, 9, blue)
  s.arc([0.42, 1.72, 0.1], 0.32, 0.43, 0.05, -Math.PI * 0.42, Math.PI * 0.38, 9, blue)
  const tip = (a, y, w) => {
    const p = [s.at(a, y, 0.15), s.at(a + Math.cos(w) * 0.34, y + Math.sin(w) * 0.34, 0.15), s.at(a + Math.cos(w + 1.05) * 0.34, y + Math.sin(w + 1.05) * 0.34, 0.15)]
    for (const nz of [1, -1]) b.quad(p[0], p[1], p[2], p[2], [0, 0, nz], mint)
  }
  tip(-0.7, 1.36, -0.5)
  tip(0.72, 2.12, 2.6)
  neonPad(b, pads.view, C.neonCyan, 0.03, 0.14)
  colliders.push(boxC(pads.view.x - 0.2, 1.5, pads.view.z - pads.view.hz - 0.5, 1.95, 1.5, 0.2))
}
