// Tunnels between areas (images 15 to 18): faceted concrete vault, grate floor, curbs,
// lamp strips, painted floor arrow, checkpoint line, wall arrow and the red drawing.
import { Mesh, BoxGeometry, MeshBasicMaterial, Color } from 'three'
import { COLORS as C, LOOK } from '../config.js'
import { ROOM, TUNNEL, openingOf } from '../shared/layout.js'
import { Baker } from './baker.js'
import { withHallFog } from './material.js'
import { archColliders, archPanel, archRim, boxC, decal } from './shapes.js'
import { LAYER } from './textures.js'

export function* buildTunnel(ctx, section) {
  const { group, colliders, materials } = ctx
  const first = section.index === 0
  const { z0, z1 } = section
  const X = first ? 3.7 : TUNNEL.halfX
  const spring = first ? 3 : TUNNEL.spring
  const top = first ? 6.5 : TUNNEL.height
  const rise = top - spring
  const start = first ? z0 - ROOM.wall : z0
  const len = start - z1
  const half = TUNNEL.archWidth / 2
  const ring = 1.15 // thickness of the end arches
  const lamps = []
  if (first) lamps.push({ x: 0, y: 5.6, z: (start + z1) / 2, color: '#ffd98a', power: 1.5, reach: 3 })
  else for (let z = start - 4; z > z1 + 2; z -= 6.4) lamps.push({ x: 0, y: top - 0.35, z, color: '#fff0d2', power: 1.15, reach: 3.8 })
  const env = {
    ambient: '#b9a883',
    up: 0.05,
    lamps,
    ao: (x, y, z, nx, ny, nz) => {
      const e = Math.min(start - z, z - z1)
      const side = ny > 0.9 ? 0.72 + 0.28 * Math.min(1, (X - Math.abs(x)) / 1.2) : 1
      const foot = Math.abs(nx) > 0.5 ? 0.78 + 0.22 * Math.min(1, y / 1.2) : 1
      return side * foot * (Math.abs(nz) > 0.8 ? 1 : 0.84 + 0.16 * Math.min(1, Math.max(0, e) / 1.5))
    },
  }
  const b = new Baker([99, 14], env)
  const d = new Baker([99, 99], env)
  d.fixedCell = 'decals'
  const wall = { layer: LAYER.concrete, color: C.concreteLit, step: 1.4 }
  const ringOpt = { layer: LAYER.concrete, color: '#dcbc6c', step: 1.2 }

  archRim(b, { z0: start, z1, half: X, spring, rise, segs: 10, smooth: true, opt: wall })
  b.quad([-X, 0, start], [X, 0, start], [X, 0, z1], [-X, 0, z1], [0, 1, 0], { layer: LAYER.grate, color: C.grate, step: 1.4 })
  for (const s of [-1, 1]) b.box(s * (X - 0.15), 0.14, (start + z1) / 2, 0.15, 0.14, len / 2, { color: C.curb, layer: LAYER.metal, step: 1.6 })
  yield

  // End arches: a ring standing inside the tunnel, its opening leading into the hall.
  const ends = section.sealed ? [[start, -1]] : first ? [] : [[start, -1], [z1, 1]]
  for (const [z, s] of ends) {
    const inner = z + s * ring
    archPanel(b, { z: inner, nz: s, x0: -X, x1: X, top: top + 0.05, half: half + 0.55, spring: TUNNEL.spring, rise: half + 0.4, opt: ringOpt })
    archRim(b, { z0: inner, z1: z + s * 0.62, half: half + 0.55, spring: TUNNEL.spring, rise: half + 0.4, opt: ringOpt })
    archPanel(b, { z: z + s * 0.62, nz: s, x0: -half - 0.7, x1: half + 0.7, top: TUNNEL.spring + half + 0.5, half, spring: TUNNEL.spring, opt: wall })
    archRim(b, { z0: z + s * 0.62, z1: z - s * 0.02, half, spring: TUNNEL.spring, opt: wall })
    archColliders(colliders, { z: z + s * (ring / 2), t: ring, x0: -X - 0.3, x1: X + 0.3, top: top + 0.4, half, spring: TUNNEL.spring })
  }
  yield

  if (first) {
    const open = openingOf(0)
    archPanel(b, { z: z1 + 0.6, nz: 1, x0: -X, x1: X, top: top + 0.05, ...open, opt: ringOpt })
    archRim(b, { z0: z1 + 0.6, z1: z1 - 0.02, ...open, opt: wall })
    archColliders(colliders, { z: z1 + 0.3, t: 0.6, x0: -X - 0.3, x1: X + 0.3, top: top + 0.4, ...open })
    // The room arch seen from the hall side.
    archPanel(b, { z: start + 0.01, nz: -1, x0: -X, x1: X, top: top + 0.05, half: ROOM.arch.width / 2, spring: ROOM.arch.spring, opt: ringOpt })
    b.box(0, 5.9, (start + z1) / 2, 1.1, 0.05, 0.14, { color: '#fff3bd', glow: 2.3 })
    archRim(b, { z0: z0, z1: start, half: ROOM.arch.width / 2, spring: ROOM.arch.spring, opt: { layer: LAYER.tile, color: C.tileRim, step: 1.2 } })
    b.quad([-3, 0.002, z0], [3, 0.002, z0], [3, 0.002, start], [-3, 0.002, start], [0, 1, 0], { layer: LAYER.grate, color: C.grate, step: 1.2 })
  } else {
    for (const l of lamps) b.box(0, l.y + 0.1, l.z, 1.35, 0.05, 0.2, { color: '#fff6c8', glow: 2.5 })
    // Glowing floor arrow pointing the way.
    const az = start - 7.2
    const paint = { color: '#ffeFA8'.toLowerCase(), glow: 1.35 }
    const y = 0.02
    b.quad([-0.34, y, az + 2.1], [0.34, y, az + 2.1], [0.34, y, az + 1.35], [-0.34, y, az + 1.35], [0, 1, 0], paint)
    b.quad([-0.34, y, az + 1.0], [0.34, y, az + 1.0], [0.34, y, az + 0.25], [-0.34, y, az + 0.25], [0, 1, 0], paint)
    for (const s of [-1, 1]) b.quad([0, y, az - 0.55], [0, y, az - 0.05], [s * 1.75, y, az + 0.85], [s * 1.75, y, az + 0.35], [0, 1, 0], paint)
    // Dark arrow and drawing on the right wall.
    const wx = X - 0.015
    const wz = start - 8.2
    const ink = { color: C.arrow, layer: LAYER.concrete }
    if (!section.sealed) {
      b.quad([wx, 1.35, wz + 1.7], [wx, 1.35, wz - 0.75], [wx, 1.68, wz - 0.75], [wx, 1.68, wz + 1.7], [-1, 0, 0], ink)
      for (const s of [-1, 1]) b.quad([wx - 0.004, 1.515 - s * 0.03, wz - 1.05], [wx - 0.004, 1.515 + s * 0.3, wz - 1.0], [wx - 0.004, 1.515 + s * 0.95, wz - 0.25], [wx - 0.004, 1.515 + s * 0.75, wz - 0.02], [-1, 0, 0], ink)
      decal(d, 'drawing', [X - 0.02, 1.62, start - 13.5], [0, 0, 1], [0, 1, 0], 4.6, 4.6 / (1200 / 560), { color: C.inkTunnel })
    }
  }

  if (section.sealed) {
    // Bricked-up arch with a sign: later areas start here.
    archPanel(b, { z: z1 + ring, nz: 1, x0: -X, x1: X, top: top + 0.05, half, spring: TUNNEL.spring, opt: ringOpt })
    archRim(b, { z0: z1 + ring, z1: z1 + 0.3, half, spring: TUNNEL.spring, opt: wall })
    for (let r = 0; r < 12; r++) for (let k = -4; k <= 4; k++) {
      const x = k * 0.62 + (r % 2 ? 0.31 : 0)
      if (Math.abs(x) < half + 0.3) b.box(x, r * 0.42 + 0.21, z1 + 0.28, 0.295, 0.195, 0.1, { color: r % 3 === k % 2 ? '#a98a4c' : '#b99a58', layer: LAYER.concrete, skip: '-z' })
    }
    b.quad([-half, 0, z1 + 0.3], [half, 0, z1 + 0.3], [half, 5, z1 + 0.3], [-half, 5, z1 + 0.3], [0, 0, 1], { color: '#5b4826' })
    b.box(0, 2.35, z1 + 0.55, 2.2, 0.5, 0.06, { color: '#2a1f12', layer: LAYER.planks })
    for (const s of [-1, 1]) b.tube([s * 1.6, 2.8, z1 + 0.55], [s * 1.2, 4.4, z1 + 0.5], 0.03, { sides: 5, color: '#2a1f12' })
    decal(d, 'soon', [0, 2.35, z1 + 0.62], [1, 0, 0], [0, 1, 0], 3.7, 3.7 / (820 / 160), { glow: 1.0 })
    colliders.push(boxC(0, 2.5, z1 + 0.2, X, 2.5, 0.35))
  }
  yield* b.finish(group, materials.world)
  yield* d.finish(group, materials.decal)

  // The checkpoint line changes colour when crossed, so it is a mesh of its own.
  if (section.line !== null) {
    const m = new Mesh(new BoxGeometry(X * 2 - 0.8, 0.04, 0.3), withHallFog(new MeshBasicMaterial({ color: new Color('#5a3d17') })))
    m.position.set(0, 0.03, section.line)
    group.add(m)
    ctx.line = m
    ctx.setLine = (on) => m.material.color.set(on ? C.neonGreen : '#5a3d17').multiplyScalar(on ? 1.5 : 1)
    ctx.setLine(false)
  }

  const mid = (start + z1) / 2
  colliders.push(
    boxC(0, -0.5, (z0 + z1) / 2, X + 0.6, 0.5, (z0 - z1) / 2 + 0.1),
    boxC(-X - 0.5, top / 2, mid, 0.5, top / 2 + 0.5, len / 2),
    boxC(X + 0.5, top / 2, mid, 0.5, top / 2 + 0.5, len / 2),
    boxC(0, top + 0.45, mid, X + 0.6, 0.5, len / 2),
  )
}
