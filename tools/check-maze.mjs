// The automatic route check: `npm run check:maze`. Fails (exit 1) when a hall breaks a rule.
//  - the exit pipe can be reached from the start platform
//  - every jump the route needs is possible, with room to spare, in the real jump physics
//  - dead ends are real: no jump from one skips a meaningful part of the route
//  - at least one alternative route exists
//  - the expert / first-time estimates meet the targets
// Prints a top-down sketch of each hall.
import { MAZES } from '../src/shared/mazes.js'
import { HALL, gridX, gridZ } from '../src/shared/layout.js'
import { HANG, MOVE, MONSTER, mulberry32 } from '../src/shared/rules.js'
import { DIFFICULTY } from '../src/shared/run.js'
import { PipeNet, hangJumpReach, pillarHit } from '../src/shared/pipes.js'

const TARGET = [
  { expert: [175, 250], novice: [540, 780] }, // seconds: area 1 aims at 3-4 min and about 10 min
  { expert: [175, 270], novice: [600, 900] }, // area 2 is a little harder
]
const COMFORT = 0.8 // required jumps may use at most this share of the full reach
let failed = false
const check = (ok, text) => {
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${text}`)
  if (!ok) failed = true
}

// Numeric check of the closed formula: fly the real 60 Hz integration.
let grab = 1 // hands are less forgiving on harder runs
function flies(gap, dy) {
  let x = 0
  let y = 0
  let v = HANG.jumpUp
  for (let t = 0; t < 2; t += 1 / 60) {
    v -= MOVE.gravity / 60
    y += v / 60
    x += HANG.jumpForward / 60
    if (Math.abs(gap - x) <= HANG.grabRadius * grab && dy - y <= HANG.grabUp * grab && dy - y >= -HANG.grabDown * grab) return true
  }
  return false
}

function dijkstra(adj, sources, target, banned = null) {
  const cost = new Map(sources.map((s) => [s, 0]))
  const prev = new Map()
  const open = new Set(sources)
  const done = new Set()
  while (open.size) {
    let u = null
    for (const n of open) if (u === null || cost.get(n) < cost.get(u)) u = n
    open.delete(u)
    done.add(u)
    if (u === target) break
    for (const e of adj.get(u) ?? []) {
      if (done.has(e.to) || (banned && banned(u, e))) continue
      const c = cost.get(u) + e.cost
      if (c < (cost.get(e.to) ?? Infinity)) (cost.set(e.to, c), prev.set(e.to, [u, e]), open.add(e.to))
    }
  }
  if (!cost.has(target)) return null
  const path = []
  let n = target
  while (prev.has(n)) {
    const [u, e] = prev.get(n)
    path.unshift({ from: u, to: n, ...e })
    n = u
  }
  return { cost: cost.get(target), path }
}

const EXPERT = { speed: (HANG.speed + HANG.rushSpeed) / 2 - 0.1, corner: 0.22, bend: 0.12, jump: 0.95 }

function buildGraph(net, maze, withJumps = []) {
  const adj = new Map(net.nodes.map((n) => [n.id, []]))
  const cut = new Map() // pipe id -> extra points [{ s, id }]
  let next = net.nodes.length
  for (const j of withJumps) for (const side of ['a', 'b']) {
    const { pipe, s } = j[side]
    const node = next++
    adj.set(node, [])
    ;(cut.get(pipe.id) ?? cut.set(pipe.id, []).get(pipe.id)).push({ s, id: node })
    j[side].node = node
  }
  const both = (a, b, e) => (adj.get(a).push({ to: b, ...e }), adj.get(b).push({ to: a, ...e }))
  for (const p of net.pipes) {
    const pts = [{ s: 0, id: p.a }, ...(cut.get(p.id) ?? []).sort((x, y) => x.s - y.s), { s: p.len, id: p.b }]
    for (let k = 1; k < pts.length; k++) {
      const len = pts[k].s - pts[k - 1].s
      both(pts[k - 1].id, pts[k].id, { len, cost: len / EXPERT.speed + 0.08 + (p.bend ? EXPERT.bend : 0), axis: Math.abs(p.dx) > 0.5 ? 'x' : 'z', kind: 'pipe' })
    }
  }
  for (const [a, b] of maze.jumps) both(a, b, { len: gapOf(net, a, b), cost: EXPERT.jump, kind: 'jump' })
  for (const j of withJumps) both(j.a.node, j.b.node, { len: j.dist, cost: EXPERT.jump + 0.3, kind: 'shortcut' })
  return adj
}
const gapOf = (net, a, b) => Math.hypot(net.nodes[a].x - net.nodes[b].x, net.nodes[a].z - net.nodes[b].z)

// Closest points of two pipes, and whether a jump between them could work at all.
function unintendedJumps(net, maze, pillars) {
  const out = []
  const meant = new Set(maze.jumps.flatMap(([a, b]) => [`${a},${b}`, `${b},${a}`]))
  const nodesOf = (p) => [p.a, p.b]
  for (const P of net.pipes) for (const Q of net.pipes) {
    if (Q.id <= P.id || nodesOf(P).some((n) => nodesOf(Q).includes(n))) continue
    if (nodesOf(P).some((a) => nodesOf(Q).some((b) => meant.has(`${a},${b}`)))) continue
    let best = null
    for (let s = P.minS; s <= P.maxS + 1e-6; s += Math.max(0.25, (P.maxS - P.minS) / 24)) {
      const a = net.pointAt(P, s)
      const t = Math.min(Q.maxS, Math.max(Q.minS, (a.x - Q.A.x) * Q.dx + (a.z - Q.A.z) * Q.dz))
      const b = net.pointAt(Q, t)
      const d = Math.hypot(a.x - b.x, a.z - b.z)
      if (!best || d < best.dist) best = { a: { pipe: P, s }, b: { pipe: Q, s: t }, dist: d, dy: b.y - a.y, ends: [a.x, a.z, b.x, b.z] }
    }
    if (best.dist < 0.6 || !flies(best.dist, Math.abs(best.dy) < 0.01 ? 0 : -Math.abs(best.dy))) continue
    if (pillarHit(pillars, ...best.ends)) continue
    out.push(best)
  }
  return out
}

// A first-time player: follows arrows sometimes, prefers new pipes and "forward", turns back
// at dead ends, misses jumps, falls, and is either caught (restart) or climbs a ladder.
function novice(net, maze, seed, pillars) {
  const rnd = mulberry32(seed)
  const SPEED = 2.35
  const adj = buildGraph(net, maze)
  const routeNext = new Map(maze.route.slice(0, -1).map((n, k) => [n, maze.route[k + 1]]))
  const arrowNear = new Set()
  for (const [i, j, fx, fz] of maze.arrows) {
    const x = gridX(i) + fx * HALL.pitch
    const z = gridZ(j) + fz * HALL.pitch
    for (const n of net.nodes) if (Math.hypot(n.x - x, n.z - z) < 1) arrowNear.add(n.id)
  }
  const entries = net.nodes.filter((n) => n.type === 'e' && n.id !== maze.exit).map((n) => n.id)
  const visits = new Map()
  const parentOf = new Map()
  let time = 12 // reading the room, the tunnel
  let skill = 0.2 // chance to miss a jump
  let at = entries[Math.floor(rnd() * entries.length)]
  let from = -1
  let runs = 1
  let falls = 0
  const best = { z: 0 }
  for (let guard = 0; guard < 6000 && time < 3600; guard++) {
    if (at === maze.exit) return { time, runs, falls }
    visits.set(at, (visits.get(at) ?? 0) + 1)
    best.z = Math.min(best.z, net.nodes[at].z)
    const edges = adj.get(at)
    // Where does the route lead from here? Known only next to an arrow that is noticed.
    let choice = null
    if (arrowNear.has(at) && rnd() < 0.7) {
      const want = net.nodes[routeNext.get(at)]
      const here = net.nodes[at]
      if (want) choice = edges.find((e) => { const b = net.nodes[e.to]; return (b.x - here.x) * (want.x - here.x) + (b.z - here.z) * (want.z - here.z) > 0.1 })
    }
    if (!choice) {
      let total = 0
      const w = edges.map((e) => {
        const n = net.nodes[e.to]
        const v = visits.get(e.to) ?? 0
        // Pipe ends in sight are not explored on purpose.
        const deadTip = (n.type === 'p' || n.type === 'e') && e.to !== maze.exit
        let k = (deadTip ? 0.03 : 1) / (1 + v * v * 3)
        if (e.to === from) k *= 0.12
        if (n.z < net.nodes[at].z - 0.1) k *= 1.35
        total += k
        return k
      })
      let r = rnd() * total
      choice = edges[edges.length - 1]
      for (let k = 0; k < edges.length; k++) if ((r -= w[k]) <= 0) { choice = edges[k]; break }
    }
    time += choice.kind === 'jump' ? 2.2 : choice.len / SPEED + (edges.length > 2 ? 0.7 : 0.15)
    if (choice.kind === 'jump' && rnd() < skill) {
      falls++
      skill = Math.max(0.05, skill * 0.72)
      const z = net.nodes[at].z
      const run = Math.abs(z + HALL.platform) / MOVE.walkSpeed
      const caught = rnd() < Math.min(0.85, 0.2 + run * 0.06)
      time += caught ? 14 : run + 6
      if (caught) runs++
      // Back to the furthest known pipe: retrace the visited part of the maze.
      const known = (u, e) => !visits.has(e.to)
      const back = dijkstra(adj, entries, at, known)
      time += back ? back.cost * 1.2 : 25
      from = -1
      parentOf.clear()
      continue
    }
    from = at
    at = choice.to
  }
  return { time, runs, falls }
}

function sketch(net, maze) {
  const W = (HALL.cols - 1) * 4 + 5
  const H = (HALL.rows - 1) * 2 + 7
  const g = Array.from({ length: H }, () => Array(W).fill(' '))
  const cx = (x) => Math.round(((x - gridX(0)) / HALL.pitch) * 4) + 2
  const cy = (z) => H - 4 - Math.round(((gridZ(0) - z) / HALL.pitch) * 2)
  const route = new Set()
  for (let k = 1; k < maze.route.length; k++) route.add([maze.route[k - 1], maze.route[k]].sort((a, b) => a - b).join())
  const gaps = new Map(maze.jumps.flatMap(([a, b]) => [[a, b], [b, a]]))
  const put = (x, y, c) => { if (g[y] && x >= 0 && x < W) g[y][x] = c }
  for (const p of net.pipes) {
    const h = Math.abs(p.dx) > 0.5
    const far = (n) => (n.type === 'g' ? net.nodes[gaps.get(n.id)].pipes[0].other ?? null : null)
    void far
    const outer = (n) => { if (n.type !== 'g') return n.id; const q = net.nodes[gaps.get(n.id)]; const pp = q.pipes[0]; return pp.A === q ? pp.b : pp.a }
    const main = route.has([outer(p.A), outer(p.B)].sort((a, b) => a - b).join())
    const n = 12
    for (let k = 0; k <= n; k++) put(cx(p.A.x + ((p.B.x - p.A.x) * k) / n), cy(p.A.z + ((p.B.z - p.A.z) * k) / n), h ? (main ? '=' : '-') : main ? '#' : '|')
  }
  for (const n of net.nodes) put(cx(n.x), cy(n.z), n.type === 'j' ? '+' : n.type === 'g' ? '.' : n.type === 'p' ? ',' : n.id === maze.exit ? 'E' : 'S')
  for (const [i, j] of maze.pillars) put(cx(gridX(i)), cy(gridZ(j)), 'O')
  const bar = '~'.repeat(W)
  return [`${bar}  far platform (exit E)`, ...g.map((r) => r.join('').trimEnd()), `${bar}  start platform (entries S)`].join('\n')
}

const report = []
for (const [level, difficulty] of Object.entries(DIFFICULTY)) for (const [index, maze] of MAZES.entries()) {
  const target = TARGET[index] ?? TARGET.at(-1)
  grab = difficulty.grab
  console.log(`\n${maze.title}, ${level}`)
  const net = new PipeNet(maze, 0, difficulty)
  const pillars = maze.pillars.map(([i, j]) => ({ x: gridX(i), z: gridZ(j) }))
  const entries = net.nodes.filter((n) => n.type === 'e' && n.id !== maze.exit).map((n) => n.id)
  // Row-0 pipes can be caught straight from the platform edge too.
  const row0 = net.nodes.filter((n) => n.type === 'j' && Math.abs(n.z - gridZ(0)) < 0.1).map((n) => n.id)
  const sources = [...entries, ...row0]

  const adj = buildGraph(net, maze)
  const main = dijkstra(adj, sources, maze.exit)
  check(!!main, 'exit reachable from the start platform')
  if (!main) continue

  const worst = Math.max(...maze.jumps.map(([a, b]) => gapOf(net, a, b)))
  const reach = hangJumpReach(0, MOVE.gravity)
  check(maze.jumps.every(([a, b]) => flies(gapOf(net, a, b), net.nodes[b].y - net.nodes[a].y) && flies(gapOf(net, a, b), net.nodes[a].y - net.nodes[b].y)), `every gap can be jumped both ways (widest ${worst.toFixed(2)} m, reach ${reach.toFixed(2)} m)`)
  check(worst <= reach * COMFORT, `widest gap uses ${((worst / reach) * 100).toFixed(0)} % of the reach (limit ${COMFORT * 100} %)`)
  check(maze.jumps.every(([a, b]) => !pillarHit(pillars, net.nodes[a].x, net.nodes[a].z, net.nodes[b].x, net.nodes[b].z, HALL.pillarRadius + MOVE.radius)), 'no pillar in the way of a gap')

  // Entry and exit.
  const apex = (MOVE.jumpSpeed ** 2) / (2 * MOVE.gravity)
  check(entries.every((n) => net.nodes[n].y <= HANG.reach + apex + HANG.grabUp - 0.3), 'entry pipes can be caught with a standing jump')
  check(net.nodes[maze.exit].z < -(HALL.platform + HALL.pitLength), 'the exit pipe ends above the far platform')
  const topY = Math.max(...net.nodes.map((n) => n.y))
  const tLand = (HANG.jumpUp + Math.sqrt(HANG.jumpUp ** 2 + 2 * MOVE.gravity * (topY - HANG.reach))) / MOVE.gravity
  check(HANG.jumpForward * tLand < HALL.exitGap - 0.5, `the far platform cannot be jumped to from the last row (${(HANG.jumpForward * tLand).toFixed(1)} m of ${HALL.exitGap} m)`)

  // Shortcuts: jumps nobody planned.
  const loose = unintendedJumps(net, maze, pillars)
  const fast = dijkstra(buildGraph(net, maze, loose), sources, maze.exit)
  check(fast.cost > main.cost * 0.85, `unplanned jumps (${loose.length}) save ${(100 - (fast.cost / main.cost) * 100).toFixed(0)} % at most`)
  const tips = net.nodes.filter((n) => n.pipes.length === 1 && n.type !== 'g' && n.id !== maze.exit && !entries.includes(n.id))
  check(tips.length >= 20, `${tips.length} dead ends, none of them a way out`)

  // Alternative routes: drop each route link and look for another way through.
  const alts = new Set()
  const mainKeys = new Set(main.path.map((e) => `${Math.min(e.from, e.to)},${Math.max(e.from, e.to)}`))
  for (const cut of main.path) {
    const alt = dijkstra(adj, sources, maze.exit, (u, e) => (u === cut.from && e.to === cut.to) || (u === cut.to && e.to === cut.from))
    if (!alt || alt.cost > main.cost * 1.35) continue
    const own = alt.path.filter((e) => !mainKeys.has(`${Math.min(e.from, e.to)},${Math.max(e.from, e.to)}`))
    if (own.length >= 5) alts.add(own.map((e) => e.to).sort((a, b) => a - b).join())
  }
  check(alts.size >= 1, `${alts.size} alternative stretch(es) next to the main route`)

  const metres = main.path.filter((e) => e.kind === 'pipe').reduce((n, e) => n + e.len, 0)
  const jumps = main.path.filter((e) => e.kind === 'jump').length
  let corners = 0
  let last = null
  for (const e of main.path) if (e.kind === 'pipe') { if (last && e.axis !== last) corners++; last = e.axis }
  const expert = main.cost + corners * EXPERT.corner + 6
  const runs = Array.from({ length: 400 }, (_, k) => novice(net, maze, k + 1, pillars)).sort((a, b) => a.time - b.time)
  const med = runs[200]
  const q = (f) => runs[Math.floor(f * 400)].time
  const mmss = (t) => `${Math.floor(t / 60)}:${String(Math.round(t % 60)).padStart(2, '0')}`
  console.log(`  route ${metres.toFixed(0)} m of pipe + ${jumps} jumps, ${corners} corners; all pipes ${net.pipes.reduce((n, p) => n + p.len, 0).toFixed(0)} m`)
  console.log(`  estimate: expert ${mmss(expert)}, first time ${mmss(med.time)} median (${mmss(q(0.2))} to ${mmss(q(0.8))}), ${(runs.reduce((n, r) => n + r.falls, 0) / 400).toFixed(1)} falls, ${(runs.reduce((n, r) => n + r.runs, 0) / 400).toFixed(1)} runs on average`)
  if (level === 'easy') check(expert >= target.expert[0] && expert <= target.expert[1], `expert time within ${mmss(target.expert[0])} to ${mmss(target.expert[1])}`)
  if (level === 'easy') check(med.time >= target.novice[0] && med.time <= target.novice[1], `first-time estimate within ${mmss(target.novice[0])} to ${mmss(target.novice[1])}`)
  // Floor shortcut: straight run against a monster that is faster.
  const run = HALL.pitLength / MOVE.walkSpeed
  check(MONSTER.chaseSpeed > MOVE.walkSpeed * 1.2, `floor run takes ${run.toFixed(0)} s, monsters are ${((MONSTER.chaseSpeed / MOVE.walkSpeed - 1) * 100).toFixed(0)} % faster`)
  report.push(sketch(net, maze))
  if (process.argv.includes('--sketch')) console.log(`\n${report.at(-1)}`)
}
export { report }
if (failed) process.exitCode = 1
