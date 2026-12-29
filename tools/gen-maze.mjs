// Generates src/shared/mazes.js. Deterministic: same SPECS, same file.
//   node tools/gen-maze.mjs            search the seeds and write the file
// Layout constants (pitch, rows, pillars) come from src/shared/layout.js.
import { writeFileSync } from 'node:fs'
import { HALL, gridX, gridZ } from '../src/shared/layout.js'
import { mulberry32 } from '../src/shared/rules.js'

const C = HALL.cols
const R = HALL.rows
const LEVELS = [2.65, 3.1, 3.55]
const isPillar = (i, j) => i % 3 === 1 && j % 3 === 1
const id = (i, j) => j * C + i
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]]

const SPECS = [
  { title: 'PILLAR HALL', tip: 'Jump from pipe to pipe. Stay above the floor.', seed: 1000, route: [80, 85], straight: 0.46, loops: 2, gaps: 8, branchGaps: 7, gap: [2.5, 2.8], levelChance: 0.4, arrows: 0.95, prune: 0.32, entries: 4 },
  { title: 'THE DEEP HALL', tip: 'Longer gaps. Fewer arrows. Same hungry floor.', seed: 5000, route: [78, 88], straight: 0.4, loops: 1, gaps: 13, branchGaps: 9, gap: [2.8, 3.15], levelChance: 0.62, arrows: 0.72, prune: 0.22, entries: 3 },
]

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

function attempt(spec, seed) {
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
  const used = new Set()
  const canGap = (a, b) => level.get(a) === level.get(b) && !used.has(a) && !used.has(b)
  const addGap = (a, b) => (gapLinks.add(key(a, b)), used.add(a), used.add(b))
  const steps = path.slice(1).map((v, k) => [path[k], v])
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
  for (const [a, b] of links) {
    if (!gapLinks.has(key(a, b))) { pipes.push([at.get(a), at.get(b)]); continue }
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

  // Stubs into pillars: at most two per pillar, on opposite sides (dead ends, monster climbs).
  const pillars = []
  for (let j = 1; j < R; j += 3) for (let i = 1; i < C; i += 3) pillars.push([i, j])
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

  return { title: spec.title, tip: spec.tip, seed, nodes, pipes, jumps, pillars, arrows, exit: exitEnd, exitCol: exit % C, route: path.map((c) => at.get(c)), quality: path.length }
}

const mazes = SPECS.map((spec) => {
  let best = null
  for (let s = 0; s < 6000; s++) {
    const m = attempt(spec, spec.seed + s)
    if (!m) continue
    // Prefer winding routes that cross the hall and leave the exit away from the middle.
    const xs = m.route.map((n) => m.nodes[n][0])
    let sweep = 0
    for (let k = 1; k < xs.length; k++) sweep += Math.abs(xs[k] - xs[k - 1])
    const score = sweep / 10 + Math.min(m.arrows.length, 30)
    if (!best || score > best.score) best = { ...m, score }
  }
  if (!best) throw new Error(`no maze found for ${spec.title}`)
  const { score, quality, ...data } = best
  console.log(`${spec.title}: seed ${data.seed}, route ${quality} nodes, ${data.pipes.length} pipes, ${data.jumps.length} gaps, ${data.arrows.length} arrows (score ${score.toFixed(1)})`)
  return data
})

const row = (a) => JSON.stringify(a)
const text = mazes
  .map((m) => `  {\n    title: ${row(m.title)},\n    tip: ${row(m.tip)},\n    seed: ${m.seed},\n    nodes: ${row(m.nodes)},\n    pipes: ${row(m.pipes)},\n    jumps: ${row(m.jumps)},\n    pillars: ${row(m.pillars)},\n    arrows: ${row(m.arrows)},\n    exit: ${m.exit},\n    route: ${row(m.route)},\n  },`)
  .join('\n')
writeFileSync(
  new URL('../src/shared/mazes.js', import.meta.url),
  `// Generated by tools/gen-maze.mjs -- edit the SPECS there, or replace a hall with hand-made data.
// Hall-local metres: x across, z from 0 (entrance wall) going negative, y above the platform.
//   nodes  [x, z, y, type]  j = joint, g = gap end, e = open end, p = ends in a pillar
//   pipes  [nodeA, nodeB]   always along x or z; a height difference is drawn as a Z bend
//   jumps  [nodeA, nodeB]   gaps meant to be jumped
//   pillars [col, row]      grid cells holding a pillar
//   arrows [col, row, faceX, faceZ, dirX, dirZ]  painted arrow: pillar, side it is on, way it points
//   exit   node over the far platform; route = main route (node ids), for the checker only
export const MAZES = [\n${text}\n]\n`,
)
