// One big hall (images 6 to 14, 19, 20): two platforms, the monster pit, pillars with
// painted arrows, ceiling lamps, ladders and the pipe network.
import { COLORS as C, LOOK } from '../config.js'
import { HALL, layout, gridX, gridZ, laddersOf, openingOf, pillarsOf, pitEnd, pitStart } from '../shared/layout.js'
import { PipeNet } from '../shared/pipes.js'
import { mulberry32 } from '../shared/rules.js'
import { bakeLoose, createHazardView, pipeTint } from './hazardView.js'
import { Baker } from './baker.js'
import { archColliders, archPanel, boxC, cylC, tubeLamp } from './shapes.js'
import { LAYER } from './textures.js'

const R = 0.16 // pipe radius
export const PIPE_RADIUS = R

export function hallLamps(section) {
  const rnd = mulberry32(299 + (layout.maze.lampSeed ?? 1))
  const out = []
  const xs = [-30.5, -16.5, 0, 16.5, 30.5]
  const zs = [-5.5]
  for (let j = 2.5; j < section.rows; j += 3) zs.push(gridZ(j))
  zs.push(-(section.length - 5))
  zs.forEach((z, row) => {
    for (const x of xs) {
      const shift = row % 2 ? 2.7 : -2.7
      const px = Math.abs(x) > 30 ? x : x + shift
      out.push({ x: px, y: HALL.height, z: section.z0 + z + (rnd() - 0.5) * 2, along: rnd() < 0.6 ? 'x' : 'z', flicker: rnd() < 0.16, off: rnd() > (LOOK.hall.lit ?? 1) })
    }
  })
  return out
}

export function* buildHall(ctx, section) {
  const { group, colliders, materials } = ctx
  const { maze } = layout
  const net = new PipeNet(maze, section.z0, ctx.gapRule)
  const X = HALL.halfX
  const H = HALL.height
  const F = HALL.floorY
  const { z0, z1 } = section
  const p0 = pitStart(section)
  const p1 = pitEnd(section)
  const pillars = pillarsOf(section)
  const lamps = hallLamps(section)
  const env = {
    ambient: LOOK.hall.ambient,
    up: LOOK.hall.up,
    lamps: lamps.filter((l) => !l.off).map((l) => ({ x: l.x, y: l.y - 0.75, z: l.z, color: LOOK.hall.lamp, power: LOOK.hall.lampPower, reach: 4.7, max: 21, flicker: l.flicker })),
    ao: (x, y, z, nx, ny, nz) => {
      const near = (d, f) => (f > 0.8 ? 1 : 0.66 + 0.34 * Math.min(1, Math.max(0, d) / 2.4))
      const inside = z < p0 + 0.01 && z > p1 - 0.01
      let k = near(X - x, -nx) * near(X + x, nx) * near(H - y, Math.abs(ny))
      if (inside && y < -0.3) k *= near(p0 - z, -nz) * near(z - p1, nz) * near(y - F, ny)
      else k *= near(z0 - z, -nz) * near(z - z1, nz)
      return k
    },
  }
  const b = new Baker([17.2, 15.1], env)
  const concrete = { layer: LAYER.concrete, color: C.concrete, step: 2.2 }
  const tile = { layer: LAYER.tile, color: C.tileHall, step: 1.7 }

  // Floor of the pit, ceiling.
  b.quad([-X, F, p0], [X, F, p0], [X, F, p1], [-X, F, p1], [0, 1, 0], { layer: LAYER.panel, color: C.floorPanel, step: 2 })
  yield
  b.quad([-X, H, z0], [X, H, z0], [X, H, z1], [-X, H, z1], [0, -1, 0], { ...concrete, color: C.ceilingHall, step: 1.9 })
  yield
  // Platforms: grating, edge beam, concrete side down to the floor.
  for (const [a, e, s] of [[z0, p0, -1], [z1, p1, 1]]) {
    b.quad([-X, 0, a], [X, 0, a], [X, 0, e], [-X, 0, e], [0, 1, 0], { layer: LAYER.grate, color: C.grate, step: 2 })
    for (let k = 0; k < 4; k++) {
      const w = X / 4
      b.box(-X + w + k * w * 2, -0.1, e - s * 0.16, w, 0.13, 0.17, { color: C.edge, layer: LAYER.metal, step: 2.2 })
      b.quad([-X + k * w * 2, F, e], [-X + (k + 1) * w * 2, F, e], [-X + (k + 1) * w * 2, -0.2, e], [-X + k * w * 2, -0.2, e], [0, 0, s], concrete)
    }
    // End wall with the arch, tiled.
    const open = openingOf(section.index + (s < 0 ? 0 : 1))
    archPanel(b, { z: a, nz: s, x0: -4.4, x1: 4.4, top: H, ...open, opt: tile })
    for (const q of [-1, 1]) b.quad([q * 4.4, 0, a], [q * X, 0, a], [q * X, H, a], [q * 4.4, H, a], [0, 0, s], tile)
    archColliders(colliders, { z: a - s * 0.3, t: 0.6, x0: -X - 0.5, x1: X + 0.5, top: H, ...open })
    colliders.push(boxC(0, F / 2 - 0.02, (a + e) / 2, X + 0.5, -F / 2, HALL.platform / 2))
  }
  yield
  // Side walls: plain concrete down to the floor, tiled next to the platforms.
  for (const s of [-1, 1]) {
    b.quad([s * X, F, p0], [s * X, H, p0], [s * X, H, p1], [s * X, F, p1], [-s, 0, 0], concrete)
    b.quad([s * X, 0, z0], [s * X, H, z0], [s * X, H, p0], [s * X, 0, p0], [-s, 0, 0], tile)
    b.quad([s * X, 0, p1], [s * X, H, p1], [s * X, H, z1], [s * X, 0, z1], [-s, 0, 0], tile)
    b.box(s * (X - 0.08), F + 0.2, (p0 + p1) / 2, 0.08, 0.2, (p0 - p1) / 2, { color: C.curb, layer: LAYER.metal, step: 12 })
    colliders.push(boxC(s * (X + 0.5), (H + F) / 2, (z0 + z1) / 2, 0.5, (H - F) / 2 + 0.5, section.length / 2))
  }
  colliders.push(boxC(0, F - 0.5, (p0 + p1) / 2, X + 0.5, 0.5, section.pit / 2 + 0.2), boxC(0, H + 0.5, (z0 + z1) / 2, X + 0.5, 0.5, section.length / 2))
  yield

  // Pillars and arrows.
  const r = HALL.pillarRadius
  for (const [k, p] of pillars.entries()) {
    if (k % 4 === 3) yield
    b.tube([p.x, F, p.z], [p.x, H, p.z], r, { sides: 28, rings: 8, layer: LAYER.tile, color: C.tileHall })
    b.tube([p.x, F, p.z], [p.x, F + 0.28, p.z], r + 0.07, { sides: 28, layer: LAYER.metal, color: C.curb })
    colliders.push(cylC(p.x, (H + F) / 2, p.z, r, (H - F) / 2))
  }
  for (const [i, j, fx, fz, tx, tz] of maze.arrows) arrow(b, gridX(i), z0 + gridZ(j), Math.atan2(fz, fx), tx * -fz + tz * fx, r + 0.012)
  yield

  for (const l of lamps) tubeLamp(b, l.x, l.y, l.z, l.along, l.off)

  yield* buildPipes(b, net, maze)
  for (const l of laddersOf(section)) ladder(b, l, colliders)
  bakeLoose(b, net, R)
  yield* b.finish(group, materials.world)
  ctx.net = net
  ctx.lamps = lamps.filter((l) => !l.off)
  ctx.hazards = createHazardView(ctx, net, maze, section)
}

// Painted arrow that follows the round pillar. `turn` = +1/-1: which way round it points.
function arrow(b, px, pz, face, turn, r) {
  const y = 1.45
  const at = (s, h) => {
    const w = face + (s * turn) / r
    return [px + Math.cos(w) * r, y + h, pz + Math.sin(w) * r]
  }
  const S = 3.3
  const opt = { layer: LAYER.tile, color: C.arrow }
  const patch = (s0, h0, s1, h1, s2, h2, s3, h3) => {
    const m = face + (((s0 + s1 + s2 + s3) / 4) * turn) / r
    b.quad(at(s0, h0), at(s1, h1), at(s2, h2), at(s3, h3), [Math.cos(m), 0, Math.sin(m)], { ...opt, uv: [[s0 / S, h0 / S], [s1 / S, h1 / S], [s2 / S, h2 / S], [s3 / S, h3 / S]] })
  }
  const w = 0.15
  for (let k = 0; k < 7; k++) {
    const s = -1.15 + k * 0.3
    patch(s, -w, s + 0.3, -w, s + 0.3, w, s, w)
  }
  for (const q of [-1, 1]) for (let k = 0; k < 3; k++) {
    const a = k / 3
    const c = (k + 1) / 3
    const P = (t, o) => [1.18 - t * 0.72 - o * 0.21, q * (t * 0.62 - o * 0.21 + 0.06)]
    patch(...P(a, 0), ...P(c, 0), ...P(c, 1), ...P(a, 1))
  }
}

const metal = (color) => ({ color, layer: LAYER.metal })

function hanger(b, x, y, z) {
  b.box(x, (y + HALL.height) / 2 + 0.05, z, 0.05, (HALL.height - y) / 2 - 0.05, 0.05, { ...metal(C.pipeDark), skip: '+y-y' })
  b.box(x, HALL.height - 0.03, z, 0.27, 0.035, 0.17, { ...metal(C.pipeDark), skip: '+y' })
}

function* buildPipes(b, net, maze) {
  const rnd = mulberry32(maze.seed)
  const plainPipe = { ...metal(C.pipe), sides: 10 }
  const joint = { ...metal(C.joint), sides: 12 }
  const cuff = (p, q, r = R + 0.045) => b.tube(p, q, r, { ...joint, caps: 'ab' })
  for (const p of net.pipes) {
    if (p.id % 12 === 11) yield
    const { A, B, dx, dz } = p
    if (p.rust || p.mover) continue // meshes of their own (hazardView.js)
    const tint = pipeTint(p)
    const pipe = tint ? { ...plainPipe, color: tint } : plainPipe
    if (p.steam) {
      // The vent: a red wheel and a nozzle.
      const v = net.pointAt(p, p.steam[1])
      b.box(v.x, v.y - 0.2, v.z, 0.1, 0.09, 0.1, metal('#8f2a1c'))
      b.tube([v.x, v.y - 0.28, v.z], [v.x, v.y - 0.4, v.z], 0.05, { ...metal('#3a3a38'), r1: 0.11, sides: 8 })
      cuff([v.x - dx * 0.16, v.y, v.z - dz * 0.16], [v.x + dx * 0.16, v.y, v.z + dz * 0.16], R + 0.06)
    }
    if (!p.bend) b.tube([A.x, A.y, A.z], [B.x, B.y, B.z], R, { ...pipe, rings: Math.max(1, Math.round(p.len / 1.9)) })
    else {
      // Z bend: two level runs joined by a riser with elbows and flanges.
      const mx = (A.x + B.x) / 2
      const mz = (A.z + B.z) / 2
      b.tube([A.x, A.y, A.z], [mx, A.y, mz], R, { ...pipe, rings: 2 })
      b.tube([mx, B.y, mz], [B.x, B.y, B.z], R, { ...pipe, rings: 2 })
      b.tube([mx, A.y, mz], [mx, B.y, mz], R, pipe)
      for (const [y, s] of [[A.y, -1], [B.y, 1]]) {
        b.sphere([mx, y, mz], R + 0.05, joint)
        cuff([mx + dx * s * 0.2, y, mz + dz * s * 0.2], [mx + dx * s * 0.3, y, mz + dz * s * 0.3])
      }
      const lo = Math.min(A.y, B.y)
      const hi = Math.max(A.y, B.y)
      cuff([mx, lo + 0.17, mz], [mx, lo + 0.23, mz])
      cuff([mx, hi - 0.23, mz], [mx, hi - 0.17, mz])
    }
    // A support in the middle of some long runs.
    if (!p.bend && p.len > 5 && rnd() < 0.45) {
      const s = p.len * (0.4 + rnd() * 0.2)
      const x = A.x + dx * s
      const z = A.z + dz * s
      hanger(b, x, A.y, z)
      cuff([x - dx * 0.09, A.y, z - dz * 0.09], [x + dx * 0.09, A.y, z + dz * 0.09])
    }
  }
  const moving = new Set(net.movers.flatMap((m) => m.ends.map(([n]) => n)))
  for (const n of net.nodes) {
    if (moving.has(n)) continue
    if (n.id % 20 === 19) yield
    const dirs = n.pipes.map((p) => (p.A === n ? [p.dx, p.dz] : [-p.dx, -p.dz]))
    const [d] = dirs
    if (n.type === 'j') {
      const straight = dirs.length === 2 && dirs[0][0] === -dirs[1][0] && dirs[0][1] === -dirs[1][1]
      if (dirs.length >= 3) b.box(n.x, n.y, n.z, 0.25, 0.22, 0.25, metal(C.joint))
      else if (straight) cuff([n.x - d[0] * 0.14, n.y, n.z - d[1] * 0.14], [n.x + d[0] * 0.14, n.y, n.z + d[1] * 0.14])
      else {
        b.sphere([n.x, n.y, n.z], R + 0.055, joint)
        for (const [dx, dz] of dirs) cuff([n.x + dx * 0.2, n.y, n.z + dz * 0.2], [n.x + dx * 0.32, n.y, n.z + dz * 0.32])
      }
      hanger(b, n.x, n.y, n.z)
    } else if (n.type === 'p') {
      // Flange on the pillar face.
      cuff([n.x + d[0] * -0.02, n.y, n.z + d[1] * -0.02], [n.x + d[0] * 0.09, n.y, n.z + d[1] * 0.09], R + 0.12)
    } else {
      // Open end: a round cap you can see from far away.
      cuff([n.x, n.y, n.z], [n.x + d[0] * 0.13, n.y, n.z + d[1] * 0.13], R + 0.075)
      if (n.type === 'e') hanger(b, n.x + d[0] * 0.9, n.y, n.z + d[1] * 0.9)
    }
  }
}

function ladder(b, { x, z, out }, colliders) {
  const w = HALL.ladderHalf
  const F = HALL.floorY
  const c = z + out * 0.2
  const rail = metal('#8a6430')
  for (const s of [-1, 1]) {
    b.box(x + s * w, (F + 1) / 2, c, 0.045, (1 - F) / 2, 0.045, rail)
    b.box(x + s * w, 1.0, c - out * 0.45, 0.045, 0.045, 0.45, rail)
    b.box(x + s * w, 0.5, c - out * 0.9, 0.045, 0.5, 0.045, rail)
  }
  for (let y = F + 0.3; y < 0.05; y += 0.33) b.tube([x - w, y, c], [x + w, y, c], 0.032, { ...metal('#c08f45'), sides: 6 })
  void colliders
}
