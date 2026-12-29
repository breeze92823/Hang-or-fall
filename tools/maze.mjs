// The hall generator: a winding maze of pipes with one way out. Deterministic: same spec and seed,
// same hall. Used by gen-stages.mjs, which picks the best of many seeds.
//
// What a stage file (src/shared/stages/NN.js) holds. Hall-local metres: x across, z from 0
// (entrance wall) going negative, y above the platform.
//   rows   how deep the hall is, in pipe rows
//   nodes  [x, z, y, type]  j = joint, g = gap end, e = open end, p = ends in a pillar
//   pipes  [nodeA, nodeB]   always along x or z; a height difference is drawn as a Z bend
//   jumps  [nodeA, nodeB]   gaps meant to be jumped
//   pillars [col, row]      grid cells holding a pillar
//   arrows [col, row, faceX, faceZ, dirX, dirZ]  painted arrow: pillar, side it is on, way it points
//   exit   node over the far platform; route = main route (node ids), for the checker only
//   rust   [pipe]           break under anybody who hangs on them too long
//   ice    [pipe]           hands slip off when you stop
//   steam  [pipe, metres along it, phase 0..1]
//   movers [pipe, dirX, dirZ, swing, period, phase]   pipes that shuttle back and forth
import { HALL, gridX, gridZ } from '../src/shared/layout.js'
import { SHUTTLE } from '../src/shared/hazards.js'
import { mulberry32 } from '../src/shared/rules.js'

const C = HALL.cols
const PITCH = HALL.pitch
const LEVELS = [2.65, 3.1, 3.55]
export const PILLARS = {
  grid: (i, j) => i % 3 === 1 && j % 3 === 1,
  stagger: (i, j) => j % 3 === 1 && i % 3 === (Math.floor(j / 3) % 2 ? 2 : 1) && i < C - 1,
  sparse: (i, j) => j % 3 === 1 && i % 6 === (Math.floor(j / 3) % 2 ? 4 : 1),
  wide: (i, j) => i % 4 === 1 && j % 4 === 2,
}
const id = (i, j) => j * C + i
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]]

function bfs(adj, sources, target) {
  const dist = new Map(sources.map((s) => [s, 0]))
  const prev = new Map()
  const q = [...sources]
  for (let k = 0; k < q.length; k++) {
    const u = q[k]
    if (u === target) break
    for (const v of adj.get(u)) if (!dist.has(v)) (dist.set(v, dist.get(u) + 1), prev.set(v, u), q.push(v))
  }
  if (!dist.has(target)) return null
  const path = [target]
  while (prev.has(path[0])) path.unshift(prev.get(path[0]))
  return path
}

// One try at a hall. Null when it does not work out: the caller tries the next seed.
export function attempt(spec, seed) {
  const R = spec.rows
  const isPillar = PILLARS[spec.pillars ?? 'grid']
  const rnd = mulberry32(seed)
  const pick = (a) => a[Math.floor(rnd() * a.length)]
  const cells = []
  for (let j = 0; j < R; j++) for (let i = 0; i < C; i++) if (!isPillar(i, j)) cells.push(id(i, j))
  const valid = new Set(cells)
  const nbrs = (u) => {
    const i = u % C
    const j = (u - i) / C
    return DIRS.map(([a, b]) => [i + a, j + b]).filter(([a, b]) => a >= 0 && b >= 0 && a < C && b < R && valid.has(id(a, b))).map(([a, b]) => id(a, b))
  }
  const adj = new Map(cells.map((c) => [c, new Set()]))
  const link = (a, b) => (adj.get(a).add(b), adj.get(b).add(a))
  const unlink = (a, b) => (adj.get(a).delete(b), adj.get(b).delete(a))

  // Depth-first maze (long winding corridors), preferring to run straight on.
  const start = id(pick([5, 6]), 0)
  const seen = new Set([start])
  const stack = [[start, 0]]
  while (stack.length) {
    const [u, d] = stack[stack.length - 1]
    // Row 0 is walkable from the platform anywhere, so runs along it are kept short.
    const free = nbrs(u).filter((v) => !seen.has(v))
    if (!free.length) { stack.pop(); continue }
    const ahead = free.find((v) => v - u === d)
    const v = ahead !== undefined && rnd() < spec.straight ? ahead : pick(free)
    link(u, v)
    seen.add(v)
    stack.push([v, v - u])
  }
  if (seen.size !== cells.length) return null

  // Any row-0 pipe can be caught from the platform.
  const row0 = cells.filter((c) => c < C)
  const lastRow = cells.filter((c) => c >= (R - 1) * C)
  let best = null
  for (const exit of lastRow) {
    const path = bfs(adj, row0, exit)
    if (path && path.length >= spec.route[0] && path.length <= spec.route[1] && (!best || path.length > best.path.length)) best = { exit, path }
  }
  if (!best) return null
  const { exit } = best

  // Loops: extra links that make a second way round without shortening the run much.
  const extra = []
  for (let k = 0; k < 4000 && extra.length < spec.loops; k++) {
    const u = pick(cells)
    const v = pick(nbrs(u))
    if (adj.get(u).has(v)) continue
    link(u, v)
    const main = bfs(adj, row0, exit)
    // The longest detour that uses the new link and shares under 80 % of the main route:
    // drop each main link in turn and see whether there still is a way through.
    let alt = 0
    if (main.length >= spec.route[0]) {
      for (let q = 1; q < main.length; q++) {
        unlink(main[q - 1], main[q])
        const p = bfs(adj, row0, exit)
        link(main[q - 1], main[q])
        if (p && p.length <= main.length * 1.3) {
          const inMain = new Set(main)
          const own = p.filter((n) => !inMain.has(n)).length
          if (own >= 7) alt = Math.max(alt, own)
        }
      }
    }
    if (alt) extra.push([u, v, alt])
    else unlink(u, v)
  }
  if (extra.length < spec.loops) return null
  // Small loops off the route, for confusion only.
  for (let k = 0, n = 0; k < 3000 && n < 7; k++) {
    const u = pick(cells)
    const v = pick(nbrs(u))
    if (adj.get(u).has(v)) continue
    const before = bfs(adj, row0, exit).length
    link(u, v)
    if (bfs(adj, row0, exit).length < before) unlink(u, v)
    else n++
  }
  const path = bfs(adj, row0, exit)
  const keep = new Set(path)
  for (const [u, v] of extra) keep.add(u), keep.add(v)

  // Prune some dead-end tips so the ceiling is not a full grid.
  let prune = Math.round(cells.length * spec.prune)
  for (let k = 0; k < 6000 && prune > 0; k++) {
    const u = pick(cells)
    if (!valid.has(u) || keep.has(u) || adj.get(u).size !== 1) continue
    unlink(u, [...adj.get(u)][0])
    adj.delete(u)
    valid.delete(u)
    prune--
  }

  // Moving pipes: two straight links of the route become one wide gap with a piece shuttling in it.
  const shuttles = []
  const busy = new Set()
  if (spec.movers) {
    const stride = path.length / spec.movers
    for (let g = 0; g < spec.movers; g++) for (let k = Math.max(3, Math.floor(g * stride + rnd() * stride * 0.5)); k < Math.min(path.length - 4, (g + 1) * stride); k++) {
      const [a, m, b] = [path[k - 1], path[k], path[k + 1]]
      if (m - a !== b - m || adj.get(m).size !== 2 || busy.has(a) || busy.has(b) || busy.has(m)) continue
      for (const q of [a, m, b]) busy.add(q)
      shuttles.push([a, m, b])
      break
    }
    if (shuttles.length < spec.movers) return null
    for (const [a, m, b] of shuttles) {
      unlink(a, m)
      unlink(m, b)
      adj.delete(m)
      valid.delete(m)
      path.splice(path.indexOf(m), 1)
    }
  }
  const nodesLeft = cells.filter((c) => valid.has(c))

  // Heights: a few patches of high and low pipes; neighbours differ by one level at most.
  const level = new Map(nodesLeft.map((c) => [c, 1]))
  const fixed = (c) => c < C || c === exit
  for (let k = 0; k < 9; k++) {
    if (rnd() > spec.levelChance * 1.6) continue
    const seedNode = pick(nodesLeft)
    const l = rnd() < 0.5 ? 0 : 2
    const r = 1.5 + rnd() * 2
    for (const c of nodesLeft) {
      const di = (c % C) - (seedNode % C)
      const dj = Math.floor(c / C) - Math.floor(seedNode / C)
      if (Math.hypot(di, dj) <= r && !fixed(c)) level.set(c, l)
    }
  }
  for (const [a, , b] of shuttles) level.set(a, 1), level.set(b, 1)
  for (let pass = 0; pass < 4; pass++) for (const c of nodesLeft) for (const n of adj.get(c)) if (Math.abs(level.get(c) - level.get(n)) > 1) level.set(c, 1)

  // --- Emit nodes and pipes -------------------------------------------------------------
  const nodes = []
  const pipes = []
  const jumps = []
  const at = new Map()
  const round = (v) => Math.round(v * 1000) / 1000
  const add = (x, z, y, t) => nodes.push([round(x), round(z), round(y), t]) - 1
  const pos = (c) => [gridX(c % C), gridZ(Math.floor(c / C))]
  for (const c of nodesLeft) at.set(c, add(...pos(c), LEVELS[level.get(c)], 'j'))

  // Gaps: straight links broken in the middle, never next to each other.
  const gapLinks = new Set()
  const key = (a, b) => (a < b ? `${a},${b}` : `${b},${a}`)
  const used = new Set(busy) // no gap next to a moving pipe
  const canGap = (a, b) => level.get(a) === level.get(b) && !used.has(a) && !used.has(b)
  const addGap = (a, b) => (gapLinks.add(key(a, b)), used.add(a), used.add(b))
  const steps = path.slice(1).map((v, k) => [path[k], v]).filter(([a, b]) => adj.get(a).has(b))
  const stride = steps.length / spec.gaps
  let made = 0
  for (let g = 0; g < spec.gaps; g++) {
    const from = Math.floor(g * stride + (g === 0 ? 4 : 0))
    for (let k = from; k < Math.min(steps.length - 2, from + stride); k++) if (canGap(...steps[k])) { addGap(...steps[k]); made++; break }
  }
  if (made < spec.gaps - 1) return null
  const links = []
  for (const c of nodesLeft) for (const n of adj.get(c)) if (c < n) links.push([c, n])
  const routeSet = new Set(steps.map(([a, b]) => key(a, b)))
  for (let k = 0, n = 0; k < 2000 && n < spec.branchGaps; k++) {
    const [a, b] = pick(links)
    if (routeSet.has(key(a, b)) || gapLinks.has(key(a, b)) || !canGap(a, b)) continue
    addGap(a, b)
    n++
  }
  const linkPipe = new Map()
  for (const [a, b] of links) {
    if (!gapLinks.has(key(a, b))) { linkPipe.set(key(a, b), pipes.push([at.get(a), at.get(b)]) - 1); continue }
    const w = spec.gap[0] + rnd() * (spec.gap[1] - spec.gap[0])
    const [ax, az] = pos(a)
    const [bx, bz] = pos(b)
    const y = LEVELS[level.get(a)]
    const stub = (HALL.pitch - w) / 2 / HALL.pitch
    const g1 = add(ax + (bx - ax) * stub, az + (bz - az) * stub, y, 'g')
    const g2 = add(bx - (bx - ax) * stub, bz - (bz - az) * stub, y, 'g')
    pipes.push([at.get(a), g1], [g2, at.get(b)])
    jumps.push([g1, g2])
  }

  const movers = []
  for (const [a, , b] of shuttles) {
    const [ax, az] = pos(a)
    const [bx, bz] = pos(b)
    const len = Math.hypot(bx - ax, bz - az)
    const [ux, uz] = [(bx - ax) / len, (bz - az) / len]
    const mid = len / 2
    const P = (s, t) => add(ax + ux * s, az + uz * s, LEVELS[1], t)
    pipes.push([at.get(a), P(SHUTTLE.stub, 'g')], [P(len - SHUTTLE.stub, 'g'), at.get(b)])
    const id = pipes.push([P(mid - SHUTTLE.half, 'g'), P(mid + SHUTTLE.half, 'g')]) - 1
    movers.push([id, round(ux), round(uz), SHUTTLE.swing, round(SHUTTLE.period * (0.92 + rnd() * 0.16)), round(rnd())])
  }

  // What makes a pipe dangerous: most of it on the way through, some of it elsewhere.
  const onRoute = steps.map(([a, b]) => linkPipe.get(key(a, b))).filter((id, k) => id !== undefined && k > 2)
  const offRoute = [...linkPipe.values()].filter((id) => !onRoute.includes(id))
  const taken = new Set()
  const spread = (list, n) => {
    const out = []
    for (let g = 0; g < n; g++) {
      const from = Math.floor((g * list.length) / n)
      const to = Math.floor(((g + 1) * list.length) / n)
      for (let k = 0; k < 14; k++) {
        const id = list[from + Math.floor(rnd() * (to - from))]
        if (id === undefined || taken.has(id)) continue
        taken.add(id)
        out.push(id)
        break
      }
    }
    return out
  }
  const flat = (id) => nodes[pipes[id][0]][2] === nodes[pipes[id][1]][2]
  const both = (n) => [...spread(onRoute, n), ...spread(offRoute, Math.round(n * 0.7))].sort((x, y) => x - y)
  const rust = both(spec.rust ?? 0)
  const steam = both(spec.steam ?? 0).filter(flat).map((id) => [id, round(PITCH * (0.38 + rnd() * 0.24)), round(rnd())])
  const ice = both(spec.ice ?? 0)

  // Stubs into pillars: at most two per pillar, on opposite sides (dead ends, monster climbs).
  const pillars = []
  for (let j = 0; j < R; j++) for (let i = 0; i < C; i++) if (isPillar(i, j)) pillars.push([i, j])
  for (const [i, j] of pillars) {
    const axis = rnd() < 0.5 ? 0 : 2
    for (const [di, dj] of [DIRS[axis], DIRS[axis + 1]]) {
      const c = id(i + di, j + dj)
      if (!valid.has(c) || rnd() < 0.12) continue
      const reach = (HALL.pitch - HALL.pillarRadius) / HALL.pitch
      const [x, z] = pos(c)
      pipes.push([at.get(c), add(x - di * HALL.pitch * reach, z + dj * HALL.pitch * reach, LEVELS[level.get(c)], 'p')])
    }
  }

  // Entry stubs over the start platform, and the one exit pipe over the far platform.
  const entryCols = new Set([path[0] % C])
  const free0 = row0.filter((c) => valid.has(c)).map((c) => c % C)
  for (let k = 0; k < 200 && entryCols.size < spec.entries; k++) {
    const c = pick(free0)
    if ([...entryCols].every((e) => Math.abs(e - c) >= 2)) entryCols.add(c)
  }
  for (const c of entryCols) pipes.push([at.get(id(c, 0)), add(gridX(c), -(HALL.platform - 1.6), LEVELS[1], 'e')])
  const exitEnd = add(gridX(exit % C), gridZ(R - 1) - HALL.exitGap - 1.8, LEVELS[1], 'e')
  pipes.push([at.get(exit), exitEnd])

  // Arrows: on a pillar next to the route, facing the route, pointing the way it goes there.
  const arrows = []
  const cand = []
  for (let k = 1; k < path.length; k++) {
    const u = path[k]
    const i = u % C
    const j = Math.floor(u / C)
    for (const [di, dj] of DIRS) {
      if (!isPillar(i + di, j + dj) || i + di < 0 || j + dj < 0 || i + di >= C || j + dj >= R) continue
      const nx = path[k + 1] ?? null
      if (nx === null) continue
      const tx = (nx % C) - i
      const tz = -(Math.floor(nx / C) - j)
      // Side of the pillar that faces the route; only passing directions read as an arrow.
      const fx = -di
      const fz = dj
      if (tx * fx + tz * fz !== 0) continue
      cand.push({ p: [i + di, j + dj], f: [fx, fz], t: [tx, tz] })
    }
  }
  const perPillar = new Map()
  for (const c of cand) {
    const k = c.p.join()
    const list = perPillar.get(k) ?? perPillar.set(k, []).get(k)
    if (list.some((o) => o.f.join() === c.f.join())) continue
    list.push(c)
  }
  for (const list of perPillar.values()) for (const c of list) if (rnd() < spec.arrows) arrows.push([...c.p, ...c.f, ...c.t])

  return { rows: R, title: spec.title, tip: spec.tip, seed, ...(movers.length && { movers }), ...(rust.length && { rust }), ...(steam.length && { steam }), ...(ice.length && { ice }), nodes, pipes, jumps, pillars, arrows, exit: exitEnd, exitCol: exit % C, route: path.map((c) => at.get(c)) }
}

