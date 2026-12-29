// The starting room (images 1 to 5).
import { COLORS as C, LOOK } from '../config.js'
import { PADS, ROOM } from '../shared/layout.js'
import { Baker } from './baker.js'
import { archColliders, archPanel, archRim, boxC, boxLamp, decal } from './shapes.js'
import { buildStalls } from './stalls.js'
import { LAYER } from './textures.js'

export const ROOM_LAMPS = []
for (const z of [2.7, 7.9, 13.1, 18.3]) for (const x of [-8.8, -2.9, 2.9, 8.8]) ROOM_LAMPS.push({ x, y: ROOM.height - 0.55, z, color: '#fff6e2', power: 0.74, reach: 3.6 })

export function* buildRoom(ctx) {
  const { group, colliders, materials } = ctx
  const X = ROOM.halfX
  const Z = ROOM.depth
  const H = ROOM.height
  const env = {
    ambient: LOOK.room.ambient,
    up: LOOK.room.up,
    lamps: [
      ...ROOM_LAMPS,
      { x: 0, y: 2, z: Z - 0.6, color: '#8cffd0', power: 1.7, reach: 2.8 }, // lobby door
      { x: -12, y: 3.4, z: 10, color: '#ffc85a', power: 0.55, reach: 3 }, // warm stall light
      { x: -8, y: 3.4, z: 2, color: '#ffc040', power: 0.5, reach: 2.6 },
      { x: 0, y: 3, z: -5, color: '#ffd27a', power: 0.8, reach: 3 }, // spill from the hall
    ],
    ao: (x, y, z, nx, ny, nz) => {
      const near = (d, f) => (f > 0.8 ? 1 : 0.62 + 0.38 * Math.min(1, Math.max(0, d) / 1.6))
      return near(X - x, -nx) * near(X + x, nx) * near(H - y, -ny) * near(y, ny) * near(z, nz) * near(Z - z, -nz)
    },
  }
  const b = new Baker([13, 11], env)
  const d = new Baker([99, 99], env)
  d.fixedCell = 'decals'
  const tile = { layer: LAYER.tile, color: C.tile, step: 1.1 }
  const dark = { color: C.beam, layer: LAYER.metal, step: 1.6 }

  // Floor, ceiling, side walls, back wall.
  b.quad([-X, 0, 0], [X, 0, 0], [X, 0, Z], [-X, 0, Z], [0, 1, 0], { layer: LAYER.slab, color: C.floorRoom, step: 1.1 })
  b.quad([-X, H, 0], [X, H, 0], [X, H, Z], [-X, H, Z], [0, -1, 0], { layer: LAYER.mottle, color: C.ceilingRoom, step: 1.1 })
  for (const s of [-1, 1]) b.quad([s * X, 0, 0], [s * X, H, 0], [s * X, H, Z], [s * X, 0, Z], [-s, 0, 0], tile)
  yield
  const { width: dw, height: dh } = ROOM.door
  b.quad([-X, 0, Z], [-dw / 2, 0, Z], [-dw / 2, H, Z], [-X, H, Z], [0, 0, -1], tile)
  b.quad([dw / 2, 0, Z], [X, 0, Z], [X, H, Z], [dw / 2, H, Z], [0, 0, -1], tile)
  b.quad([-dw / 2, dh, Z], [dw / 2, dh, Z], [dw / 2, H, Z], [-dw / 2, H, Z], [0, 0, -1], tile)

  // Arch wall and its thick tiled surround with stepped shoulders.
  const { width, spring, block } = ROOM.arch
  const half = width / 2
  const bw = half + 1.35
  const bh = spring + half + 0.28
  b.quad([-X, 0, 0], [-bw, 0, 0], [-bw, H, 0], [-X, H, 0], [0, 0, 1], tile)
  b.quad([bw, 0, 0], [X, 0, 0], [X, H, 0], [bw, H, 0], [0, 0, 1], tile)
  b.quad([-bw, bh, 0], [bw, bh, 0], [bw, H, 0], [-bw, H, 0], [0, 0, 1], tile)
  archPanel(b, { z: block, nz: 1, x0: -bw, x1: bw, top: bh, half, spring, opt: tile })
  for (const s of [-1, 1]) b.quad([s * bw, 0, 0], [s * bw, 0, block], [s * bw, bh, block], [s * bw, bh, 0], [s, 0, 0], tile)
  b.quad([-bw, bh, 0], [bw, bh, 0], [bw, bh, block], [-bw, bh, block], [0, 1, 0], tile)
  archRim(b, { z0: block, z1: -ROOM.wall, half, spring, opt: { layer: LAYER.tile, color: C.tileRim, step: 1.1 } })
  // Raised inner ring that follows the curve.
  archPanel(b, { z: block + 0.07, nz: 1, x0: -half - 0.42, x1: half + 0.42, top: spring + half + 0.27, half, spring, opt: { ...tile, color: '#d2bb62' } })
  yield

  // Skirting, beams with lamps.
  const skirt = { ...dark, color: C.beam }
  b.box(-X + 0.1, 0.17, Z / 2, 0.1, 0.17, Z / 2, skirt)
  b.box(X - 0.1, 0.17, Z / 2, 0.1, 0.17, Z / 2, skirt)
  for (const s of [-1, 1]) {
    b.box((s * (X + dw / 2)) / 2, 0.1, Z - 0.06, (X - dw / 2) / 2, 0.1, 0.06, skirt)
    b.box((s * (X + bw)) / 2, 0.06, 0.06, (X - bw) / 2, 0.06, 0.06, skirt)
  }
  for (const z of [2.7, 7.9, 13.1, 18.3]) b.box(0, H - 0.2, z, X - 0.5, 0.2, 0.22, dark)
  for (const l of ROOM_LAMPS) boxLamp(b, l.x, H - 0.48, l.z, 1.2, 0.45)

  // Wall pipes with ring couplings, square columns with black feet.
  const pipe = { color: C.pipeRoom, sides: 10 }
  for (const s of [-1, 1]) {
    for (const [y, end] of [[H - 1.25, 1], [H - 1.95, 0.7]]) {
      b.tube([s * (X - 0.42), y, 0.9], [s * (X - 0.42), y, Z - end], 0.15, { ...pipe, rings: 9, caps: 'ab' })
      for (let z = 2.4; z < Z - 1; z += 3.6) b.tube([s * (X - 0.42), y, z - 0.09], [s * (X - 0.42), y, z + 0.09], 0.205, { ...pipe, color: '#241d16', caps: 'ab' })
    }
    for (const z of s < 0 ? [4.6, 13.4, 16.2, 19.2] : [1.2, 19.4]) {
      b.box(s * (X - 0.2), H / 2, z, 0.2, H / 2, 0.24, dark)
      b.box(s * (X - 0.24), 0.3, z, 0.26, 0.3, 0.32, { color: C.columnFoot, layer: LAYER.metal })
      colliders.push(boxC(s * (X - 0.24), H / 2, z, 0.26, H / 2, 0.32))
    }
  }

  // Lobby door: white light in a black frame with teal strips.
  const frameC = { color: '#16181a' }
  for (const s of [-1, 1]) {
    b.box(s * (dw / 2 + 0.22), dh / 2, Z - 0.12, 0.22, dh / 2, 0.14, frameC)
    b.box(s * (dw / 2 + 0.03), dh / 2 - 0.05, Z - 0.24, 0.07, dh / 2 - 0.05, 0.05, { color: C.neonCyan, glow: 2.0 })
  }
  b.box(0, dh + 0.4, Z - 0.14, dw / 2 + 0.62, 0.42, 0.18, frameC)
  b.quad([-dw / 2, 0, Z - 0.05], [dw / 2, 0, Z - 0.05], [dw / 2, dh, Z - 0.05], [-dw / 2, dh, Z - 0.05], [0, 0, -1], { color: '#fffdf4', glow: 2.6 })
  decal(d, 'lobby', [0, dh + 0.4, Z - 0.33], [-1, 0, 0], [0, 1, 0], 5.6, 5.6 / 7.5, { glow: 1.0 })

  // The wall drawing.
  decal(d, 'drawing', [X - 0.02, 2.75, 11.4], [0, 0, 1], [0, 1, 0], 6.4, 6.4 / (1200 / 560), { color: C.inkRoom })
  yield
  buildStalls(b, d, colliders, PADS)
  yield
  yield* b.finish(group, materials.world)
  yield* d.finish(group, materials.decal)

  colliders.push(
    boxC(0, -0.5, Z / 2, X + 1, 0.5, Z / 2 + 1),
    boxC(0, H + 0.5, Z / 2, X + 1, 0.5, Z / 2 + 1),
    boxC(-X - 0.5, H / 2, Z / 2, 0.5, H / 2 + 1, Z / 2 + 1),
    boxC(X + 0.5, H / 2, Z / 2, 0.5, H / 2 + 1, Z / 2 + 1),
    boxC(0, H / 2, Z + 0.4, X + 1, H / 2 + 1, 0.5),
  )
  archColliders(colliders, { z: (block - ROOM.wall) / 2, t: block + ROOM.wall, x0: -bw, x1: bw, top: H, half, spring })
  for (const s of [-1, 1]) colliders.push(boxC((s * (X + bw)) / 2, H / 2, -ROOM.wall / 2, (X - bw) / 2 + 0.05, H / 2, ROOM.wall / 2))
}
