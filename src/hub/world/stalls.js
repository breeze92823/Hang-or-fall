// The two market stalls: yellow Upgrades and teal Equipment, with everything on their shelves.
import { MeshBasicMaterial, Mesh, PlaneGeometry } from 'three'
import { HALL, STALLS } from '../shared/layout.js'
import { plain } from './kit.js'
import { sign } from './paint.js'

const LOOK = {
  upgrades: { main: '#ffc91f', dark: '#d9860a', sign: ['#ffd42a', '#f2b200'], text: 'UPGRADES', slant: 0 },
  equipment: { main: '#1fd6c4', dark: '#0d8f8c', sign: ['#27e0ce', '#12bfb4'], text: 'EQUIPMENT', slant: -0.22 },
}
const L = { light: plain }

export function buildStalls(b, glow, group, own) {
  for (const s of STALLS) {
    const k = LOOK[s.id]
    // Local space: +z towards the hall, x to the right as the player sees it.
    for (const q of [b, glow]) q.push(s.x, 0, s.z, Math.PI)
    const W = s.hw
    // Counter of planks.
    b.rbox(0, 0.1, 0.55, W * 2 - 0.1, 0.2, 0.95, '#17191a', L)
    const n = 9
    for (let i = 0; i < n; i++) b.rbox(-W + 0.05 + (i + 0.5) * ((W * 2 - 0.1) / n), 0.62, 0.55, (W * 2 - 0.1) / n - 0.045, 0.9, 0.9, [k.dark, k.main], { r: 0.03, light: plain })
    b.box(0, 0.62, 0.53, W * 2 - 0.14, 0.88, 0.88, k.dark, L)
    b.rbox(0, 1.15, 0.55, W * 2 + 0.16, 0.17, 1.16, '#2a2f31', { r: 0.05, light: plain })
    // Posts.
    for (const x of [-W, W]) for (const z of [0.98, -2.2]) { b.cyl(x, 1.75, z, 0.1, 0.1, 3.5, '#f1f0ea', { seg: 14, light: plain }); b.cyl(x, 0.05, z, 0.16, 0.14, 0.1, '#d5d4cc', { seg: 14, light: plain }) }
    // Awning: stripes with a scalloped edge.
    const N = 9
    const w = (W * 2 + 0.5) / N
    for (let i = 0; i < N; i++) {
      const x = -W - 0.25 + (i + 0.5) * w
      const c = i % 2 ? k.main : '#fbfaf4'
      const c2 = i % 2 ? k.dark : '#cfcdc2'
      b.box(x, 3.62, -0.55, w, 0.07, 3.55, c, { rx: 0.16, light: plain })
      b.box(x, 3.3, 1.2, w, 0.16, 0.06, c, L)
      b.cyl(x, 3.22, 1.2, w / 2, w / 2, 0.06, c, { rx: Math.PI / 2, seg: 18, light: plain })
      b.box(x, 3.56, -0.55, w * 0.98, 0.03, 3.5, c2, { rx: 0.16, light: plain })
    }
    glow.box(0, 3.32, 0.5, W * 1.6, 0.07, 0.12, '#fffbe0')
    // Sign, leaning towards the reader.
    const sw = W * 1.72
    b.rbox(0, 4.16, 1.06, sw + 0.12, sw * 0.292 + 0.12, 0.14, '#f7f5ee', { rx: 0.09, r: 0.03, light: plain })
    const m = new Mesh(own(new PlaneGeometry(sw, sw * 0.292)), own(new MeshBasicMaterial({ map: own(sign(k.text, k.sign, k.slant)) })))
    // Same place in world space (the stall is turned round).
    m.position.set(s.x, 4.16 - 0.006, s.z - 1.145)
    m.rotation.set(-0.09, Math.PI, 0, 'YXZ')
    m.rotation.x = 0.09
    group.add(m)
    for (const x of [-W * 0.6, W * 0.6]) b.box(x, 3.55, 1.0, 0.1, 0.5, 0.1, '#d5d4cc', L)

    // Shelves at the back.
    const wood = '#5b3219'
    b.box(0, 1.75, -1.5, W * 1.76, 2.5, 0.08, ['#3c1f0f', '#54301a'], L)
    for (const x of [-W * 0.9, W * 0.9]) b.rbox(x, 1.72, -1.2, 0.14, 2.7, 0.66, '#241a16', { light: plain })
    b.rbox(0, 3.03, -1.2, W * 1.86, 0.14, 0.68, '#241a16', { light: plain })
    for (const y of [1.28, 2.12]) b.rbox(0, y, -1.2, W * 1.76, 0.09, 0.58, wood, { r: 0.02, light: plain })

    if (s.id === 'upgrades') {
      // Top shelf: gears and hammers on the wall.
      gear(b, -1.45, 2.58, -1.16, 0.3, '#aebac2')
      gear(b, -0.75, 2.45, -1.16, 0.2, '#e2a51d')
      gear(b, -0.1, 2.6, -1.16, 0.29, '#aebac2')
      hammer(b, 0.72, 2.2, -1.12, '#f0b020')
      hammer(b, 1.18, 2.2, -1.12, '#2f9fd8')
      hammer(b, 1.64, 2.2, -1.12, '#d8452a')
      // Middle: toolbox, small gears, batteries.
      toolbox(b, -1.5, 1.33, -1.12, 0.78)
      gear(b, -0.5, 1.58, -1.05, 0.21, '#e2a51d')
      gear(b, -0.03, 1.56, -1.0, 0.2, '#e2a51d')
      gear(b, 0.42, 1.55, -1.1, 0.18, '#aebac2')
      ;['#2f9fd8', '#2f9fd8', '#f0b020', '#f0b020', '#2f9fd8'].forEach((c, i) => battery(b, 0.86 + i * 0.25, 1.33, -1.05, c))
      // Counter.
      hammer(b, -1.95, 1.24, 0.5, '#2f9fd8', 1.15)
      toolbox(b, -0.55, 1.24, 0.5, 1.12)
      gear(b, 0.72, 1.62, 0.42, 0.37, '#aebac2')
      gear(b, 1.32, 1.48, 0.66, 0.24, '#e2a51d')
      gear(b, 1.95, 1.27, 0.5, 0.26, '#aebac2', true)
    } else {
      for (const x of [-1.95, -1.68, -1.41]) bottle(b, x, 2.17, -1.1)
      hook(b, -0.62, 2.5, -1.05)
      hook(b, -0.12, 2.5, -1.05)
      ringRope(b, 0.98, 2.54, -1.05)
      ringRope(b, 1.58, 2.54, -1.0)
      horn(b, -1.85, 1.33, -1.05, 0.8)
      horn(b, -1.35, 1.33, -1.05, 0.8)
      robot(b, -0.55, 1.33, -1.0, 0.72)
      car(b, 0.12, 1.33, -0.98, 0.62, 0.4)
      for (const x of [0.72, 0.96, 1.2]) bottle(b, x, 1.33, -1.0)
      horn(b, 1.7, 1.33, -1.0, 0.8)
      robot(b, -1.35, 1.24, 0.6, 1)
      car(b, -0.35, 1.24, 0.55, 0.95, 0.35)
      horn(b, 0.62, 1.24, 0.5, 1.05)
      // Tray of pebbles.
      b.rbox(1.6, 1.27, 0.55, 1.15, 0.07, 0.62, '#a4501f', { r: 0.02, light: plain })
      for (const s2 of [-1, 1]) b.rbox(1.6, 1.33, 0.55 + s2 * 0.3, 1.15, 0.1, 0.05, '#8a3f16', { r: 0.02, light: plain })
      for (let i = 0; i < 9; i++) b.ball(1.18 + (i % 5) * 0.21, 1.38 + (i > 4 ? 0.07 : 0), 0.45 + (i > 4 ? 0.1 : (i % 2) * 0.18), 0.115, ['#4a5054', '#6b7277', '#383d40'][i % 3], { sx: 1.15, sy: 0.72, seg: 8, ry: i, light: plain })
    }
    for (const q of [b, glow]) q.pop()
  }
  void HALL
}

function gear(b, x, y, z, r, c, flat = false) {
  b.push(x, y, z, 0, flat ? 0 : Math.PI / 2, 0.2)
  const t = r * 0.42
  b.cyl(0, 0, 0, r * 0.8, r * 0.8, t, c, { seg: 22, light: plain })
  for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2; b.rbox(Math.sin(a) * r * 0.88, 0, Math.cos(a) * r * 0.88, r * 0.34, t, r * 0.34, c, { ry: a, r: r * 0.05, light: plain }) }
  b.cyl(0, 0, 0, r * 0.52, r * 0.52, t * 1.16, '#3a3f42', { seg: 18, light: plain })
  b.cyl(0, 0, 0, r * 0.4, r * 0.4, t * 1.3, c, { seg: 18, light: plain })
  b.cyl(0, 0, 0, r * 0.17, r * 0.17, t * 1.42, '#1d2022', { seg: 12, light: plain })
  b.pop()
}
function hammer(b, x, y, z, c, k = 1) {
  b.push(x, y, z, 0, 0.06, 0.05, k)
  b.cyl(0, 0.2, 0, 0.045, 0.052, 0.4, c, { seg: 10, ...L })
  b.cyl(0, 0.42, 0, 0.03, 0.03, 0.16, '#d9c9a2', { seg: 8, ...L })
  b.rbox(0, 0.54, 0, 0.36, 0.15, 0.15, ['#7d868c', '#c9d1d6'], { r: 0.03, light: plain })
  b.cyl(0.2, 0.54, 0, 0.09, 0.09, 0.07, '#dfe5e8', { rz: Math.PI / 2, seg: 14, ...L })
  b.pop()
}
function toolbox(b, x, y, z, k) {
  b.push(x, y, z, 0, 0, 0, k)
  b.rbox(0, 0.17, 0, 0.98, 0.34, 0.46, ['#a81712', '#e8372c'], { r: 0.04, light: plain })
  b.rbox(0, 0.41, 0, 1.02, 0.15, 0.5, ['#d42a20', '#ff5a48'], { r: 0.05, light: plain })
  b.box(0, 0.34, 0, 1.0, 0.025, 0.48, '#6d0f0b', L)
  for (const s of [-1, 1]) { b.rbox(s * 0.3, 0.33, 0.25, 0.1, 0.13, 0.04, '#e9edf0', { r: 0.02, light: plain }); b.box(s * 0.2, 0.53, 0, 0.05, 0.11, 0.07, '#23272a', L) }
  b.rbox(0, 0.59, 0, 0.5, 0.06, 0.1, '#2f3538', { r: 0.025, light: plain })
  b.pop()
}
function battery(b, x, y, z, c) {
  b.cyl(x, y + 0.17, z, 0.09, 0.09, 0.34, '#1c2022', { seg: 14, light: plain })
  b.cyl(x, y + 0.27, z, 0.093, 0.093, 0.17, c, { seg: 14, light: plain })
  b.cyl(x, y + 0.37, z, 0.04, 0.04, 0.06, '#e6ebee', { seg: 10, light: plain })
}
function bottle(b, x, y, z) {
  b.cyl(x, y + 0.15, z, 0.09, 0.09, 0.3, ['#0f5a24', '#2f9d45'], { seg: 14, light: plain })
  b.cyl(x, y + 0.36, z, 0.09, 0.034, 0.12, '#2f9d45', { seg: 14, light: plain })
  b.cyl(x, y + 0.47, z, 0.034, 0.034, 0.12, '#1f7a34', { seg: 10, light: plain })
  b.cyl(x, y + 0.54, z, 0.04, 0.04, 0.05, '#c9a066', { seg: 10, light: plain })
  b.cyl(x, y + 0.16, z, 0.094, 0.094, 0.13, '#f1e6c4', { seg: 14, light: plain })
  b.cyl(x, y + 0.17, z, 0.096, 0.096, 0.035, '#d8452a', { seg: 14, light: plain })
}
function hook(b, x, y, z) {
  b.ring(x, y, z, 0.17, 0.042, '#c4ccd1', { sy: 1.65, seg: 26, light: plain })
  b.rod([x + 0.16, y - 0.16, z + 0.01], [x + 0.13, y + 0.2, z + 0.01], 0.05, '#f0a51f', { light: plain })
}
function ringRope(b, x, y, z) {
  b.ring(x, y, z, 0.24, 0.085, '#e9a32a', { seg: 28, light: plain })
  for (let i = 0; i < 4; i++) { const a = i * 1.57 + 0.6; b.ring(x + Math.cos(a) * 0.24, y + Math.sin(a) * 0.24, z, 0.09, 0.028, '#c43a22', { ry: Math.PI / 2, rx: -a, seg: 12, light: plain }) }
}
function horn(b, x, y, z, k) {
  b.push(x, y, z, 0.35, 0, 0, k)
  b.cyl(0, 0.17, 0, 0.115, 0.115, 0.34, ['#a51d14', '#e8402f'], { seg: 16, ...L })
  b.cyl(0, 0.17, 0, 0.119, 0.119, 0.11, '#f3eee2', { seg: 16, ...L })
  b.cyl(0, 0.38, 0, 0.115, 0.05, 0.08, '#cfd6da', { seg: 14, ...L })
  b.cyl(0, 0.46, 0, 0.06, 0.06, 0.1, '#2a2e31', { seg: 12, ...L })
  b.cyl(0.02, 0.5, 0.14, 0.05, 0.17, 0.3, ['#c32a1c', '#ff5a45'], { rx: Math.PI / 2, seg: 18, ...L })
  b.cyl(0.02, 0.5, 0.285, 0.145, 0.145, 0.02, '#4f0d08', { rx: Math.PI / 2, seg: 18, ...L })
  b.pop()
}
function robot(b, x, y, z, k) {
  b.push(x, y, z, 0.15, 0, 0, k)
  for (const s of [-1, 1]) {
    b.rbox(s * 0.1, 0.09, 0.01, 0.13, 0.18, 0.17, '#9aa5ac', { r: 0.02, ...L })
    b.rbox(s * 0.1, 0.03, 0.04, 0.16, 0.07, 0.24, '#c2352a', { r: 0.02, ...L })
    b.rod([s * 0.2, 0.42, 0], [s * 0.31, 0.27, 0.06], 0.04, '#aab4ba', L)
    b.ball(s * 0.32, 0.25, 0.07, 0.055, '#c2352a', { seg: 10, ...L })
    b.ball(s * 0.09, 0.67, 0.155, 0.058, '#fdfdfd', { seg: 10, ...L })
    b.ball(s * 0.09, 0.67, 0.2, 0.026, '#15181a', { seg: 8, ...L })
  }
  b.rbox(0, 0.34, 0, 0.36, 0.33, 0.26, ['#a81f17', '#ec4a39'], { r: 0.035, ...L })
  b.rbox(0, 0.36, 0.13, 0.22, 0.16, 0.03, '#dfe5e8', { r: 0.02, ...L })
  ;['#ffd23f', '#5ae06a', '#4cc3ff'].forEach((c, i) => b.ball(-0.06 + i * 0.06, 0.37, 0.15, 0.022, c, { seg: 8, ...L }))
  b.rbox(0, 0.64, 0, 0.36, 0.26, 0.28, ['#8a959c', '#cdd6db'], { r: 0.045, ...L })
  b.box(0, 0.56, 0.143, 0.18, 0.03, 0.01, '#30363a', L)
  b.cyl(0, 0.81, 0, 0.012, 0.012, 0.1, '#5c666c', { seg: 6, ...L })
  b.ball(0, 0.88, 0, 0.038, '#ffcf33', { seg: 10, ...L })
  b.pop()
}
function car(b, x, y, z, k, ry) {
  b.push(x, y, z, ry, 0, 0, k)
  b.rbox(0, 0.19, 0, 0.86, 0.19, 0.42, ['#d98a08', '#ffbe2b'], { r: 0.05, ...L })
  b.rbox(-0.04, 0.35, 0, 0.46, 0.18, 0.37, ['#8fd6f2', '#d9f4ff'], { r: 0.05, ...L })
  b.rbox(-0.04, 0.45, 0, 0.42, 0.045, 0.36, '#ffc93a', { r: 0.02, ...L })
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    b.cyl(sx * 0.26, 0.1, sz * 0.2, 0.1, 0.1, 0.09, '#1c1f21', { rx: Math.PI / 2, seg: 16, ...L })
    b.cyl(sx * 0.26, 0.1, sz * 0.245, 0.05, 0.05, 0.02, '#dfe5e8', { rx: Math.PI / 2, seg: 12, ...L })
  }
  for (const sz of [-1, 1]) { b.ball(0.43, 0.2, sz * 0.13, 0.04, '#fff6c9', { seg: 8, ...L }); b.box(-0.43, 0.2, sz * 0.13, 0.02, 0.05, 0.08, '#d8321f', L) }
  b.box(0, 0.12, 0, 0.88, 0.04, 0.43, '#3a3f42', L)
  b.pop()
}
