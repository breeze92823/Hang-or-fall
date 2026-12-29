// The rules every hall must keep, and how long it takes. Used by gen-stages.mjs to choose halls and
// by check-stages.mjs (`npm run check:maze`) to check what is there.
//  - the exit pipe can be reached from the start platform, on every difficulty
//  - every jump the route needs is possible, with room to spare, in the real jump physics
//  - dead ends are real: no jump from one skips a meaningful part of the route
//  - at least one alternative route exists
import { HALL, gridX, gridZ } from '../src/shared/layout.js'
import { HANG, MOVE, MONSTER, mulberry32 } from '../src/shared/rules.js'
import { RUST, SHUTTLE, STEAM } from '../src/shared/hazards.js'
import { DIFFICULTY } from '../src/shared/run.js'
import { PipeNet, hangJumpReach, pillarHit } from '../src/shared/pipes.js'

const COMFORT = 0.8 // required jumps may use at most this share of the full reach

// Numeric check of the closed formula: fly the real 60 Hz integration.
function flies(gap, dy, grab = 1) {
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

// Seconds an expert loses to each danger, and how likely a beginner falls to it.
const DANGER = { steam: { wait: 0.7, fall: 0.07 }, rust: { wait: 0, fall: 0.05 }, ice: { wait: 0, fall: 0.045 }, mover: { wait: 3.1, fall: 0.13 } }
export const dangersOf = (maze) => new Map([...(maze.rust ?? []).map((p) => [p, 'rust']), ...(maze.steam ?? []).map(([p]) => [p, 'steam']), ...(maze.ice ?? []).map((p) => [p, 'ice'])])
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
  const danger = dangersOf(maze)
  const both = (a, b, e) => (adj.get(a).push({ to: b, ...e }), adj.get(b).push({ to: a, ...e }))
  for (const p of net.pipes) {
    const pts = [{ s: 0, id: p.a }, ...(cut.get(p.id) ?? []).sort((x, y) => x.s - y.s), { s: p.len, id: p.b }]
    for (let k = 1; k < pts.length; k++) {
      const len = pts[k].s - pts[k - 1].s
      both(pts[k - 1].id, pts[k].id, { len, cost: len / EXPERT.speed + 0.08 + (p.bend ? EXPERT.bend : 0) + (k === 1 ? DANGER[danger.get(p.id)]?.wait ?? 0 : 0), danger: danger.get(p.id), axis: Math.abs(p.dx) > 0.5 ? 'x' : 'z', kind: 'pipe' })
    }
  }
  for (const [a, b] of maze.jumps) both(a, b, { len: gapOf(net, a, b), cost: EXPERT.jump, kind: 'jump' })
  // A moving pipe: wait, jump, ride, wait, jump.
  for (const [id, dx, dz] of maze.movers ?? []) {
    const p = net.pipes[id]
    for (const [near, far] of [[p.a, -1], [p.b, 1]]) {
      const here = net.nodes[near]
      const side = net.nodes.find((n) => n.type === 'g' && n.id !== near && Math.abs(n.x - here.x - far * dx * SHUTTLE_GAP) < 0.05 && Math.abs(n.z - here.z - far * dz * SHUTTLE_GAP) < 0.05)
      if (side) both(near, side.id, { len: SHUTTLE_GAP, cost: EXPERT.jump + DANGER.mover.wait, kind: 'jump', danger: 'mover' })
    }
  }
  for (const j of withJumps) both(j.a.node, j.b.node, { len: j.dist, cost: EXPERT.jump + 0.3, kind: 'shortcut' })
  return adj
}
// Between a stub's end and the shuttle in its middle position.
export const SHUTTLE_GAP = Math.round((HALL.pitch - SHUTTLE.half - SHUTTLE.stub) * 1000) / 1000
const gapOf = (net, a, b) => Math.hypot(net.nodes[a].x - net.nodes[b].x, net.nodes[a].z - net.nodes[b].z)

// Closest points of two pipes, and whether a jump between them could work at all.
function unintendedJumps(net, maze, pillars) {
  const out = []
  const moving = new Set((maze.movers ?? []).map(([id]) => id))
  const meant = new Set(maze.jumps.flatMap(([a, b]) => [`${a},${b}`, `${b},${a}`]))
  const nodesOf = (p) => [p.a, p.b]
  for (const P of net.pipes) for (const Q of net.pipes) {
    if (moving.has(P.id) || moving.has(Q.id)) continue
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
function novice(net, maze, adj, seed, level, monsters) {
  const rnd = mulberry32(seed)
  const reach = hangJumpReach(0, MOVE.gravity) - HANG.grabRadius * (1 - level.grab)
  // More and faster monsters below: a fall ends worse.
  const hunted = level.monster.speed * (0.8 + 0.2 * monsters)
  const SPEED = 2.35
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
    const danger = choice.danger ? DANGER[choice.danger] : null
    if (danger) time += danger.wait * 1.6
    // Wide gaps miss more often; learning helps with everything.
    const risk = (choice.kind === 'jump' && choice.danger !== 'mover' ? skill * (1 + Math.max(0, choice.len / reach - 0.6) * 4) * (1 + (1 - level.grab) * 2) : 0) + (danger ? danger.fall * (0.4 + skill * 3) * (2 - level.grab) : 0)
    if (rnd() < risk) {
      falls++
      skill = Math.max(0.05, skill * 0.72)
      const z = net.nodes[at].z
      const run = Math.abs(z + HALL.platform) / MOVE.walkSpeed
      const caught = rnd() < Math.min(0.9, (0.2 + run * 0.06) * hunted)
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

export function sketch(net, maze) {
  const W = (HALL.cols - 1) * 4 + 5
  const H = (maze.rows - 1) * 2 + 7
  const g = Array.from({ length: H }, () => Array(W).fill(' '))
  const cx = (x) => Math.round(((x - gridX(0)) / HALL.pitch) * 4) + 2
  const cy = (z) => H - 4 - Math.round(((gridZ(0) - z) / HALL.pitch) * 2)
  const route = new Set()
  for (let k = 1; k < maze.route.length; k++) route.add([maze.route[k - 1], maze.route[k]].sort((a, b) => a - b).join())
  const gaps = new Map(maze.jumps.flatMap(([a, b]) => [[a, b], [b, a]]))
  const danger = dangersOf(maze)
  const moving = new Set((maze.movers ?? []).map(([id]) => id))
  const put = (x, y, c) => { if (g[y] && x >= 0 && x < W) g[y][x] = c }
  for (const p of net.pipes) {
    const h = Math.abs(p.dx) > 0.5
    const outer = (n) => { if (n.type !== 'g') return n.id; const q = net.nodes[gaps.get(n.id)]; if (!q) return n.id; const pp = q.pipes[0]; return pp.A === q ? pp.b : pp.a }
    const main = route.has([outer(p.A), outer(p.B)].sort((a, b) => a - b).join())
    const n = 12
    for (let k = 0; k <= n; k++) put(cx(p.A.x + ((p.B.x - p.A.x) * k) / n), cy(p.A.z + ((p.B.z - p.A.z) * k) / n), { rust: 'r', steam: 's', ice: 'i' }[danger.get(p.id)] ?? (moving.has(p.id) ? 'M' : h ? (main ? '=' : '-') : main ? '#' : '|'))
  }
  for (const n of net.nodes) put(cx(n.x), cy(n.z), n.type === 'j' ? '+' : n.type === 'g' ? '.' : n.type === 'p' ? ',' : n.id === maze.exit ? 'E' : 'S')
  for (const [i, j] of maze.pillars) put(cx(gridX(i)), cy(gridZ(j)), 'O')
  const bar = '~'.repeat(W)
  return [`${bar}  far platform (exit E)`, ...g.map((r) => r.join('').trimEnd()), `${bar}  start platform (entries S)`].join('\n')
}

// Everything about one hall on one difficulty: { problems: [], expert, first, falls, tries, ... }.
// `quick` stops at the first problem and simulates fewer beginners.
export function examine(maze, levelId = 'easy', { quick = false, monsters = 1 } = {}) {
  const level = DIFFICULTY[levelId]
  const { grab } = level
  const problems = []
  const check = (ok, text) => { if (!ok) problems.push(text) }
  const net = new PipeNet(maze, 0, level)
  const pillars = maze.pillars.map(([i, j]) => ({ x: gridX(i), z: gridZ(j) }))
  const entries = net.nodes.filter((n) => n.type === 'e' && n.id !== maze.exit).map((n) => n.id)
  // Row-0 pipes can be caught straight from the platform edge too.
  const row0 = net.nodes.filter((n) => n.type === 'j' && Math.abs(n.z - gridZ(0)) < 0.1).map((n) => n.id)
  const sources = [...entries, ...row0]
  const adj = buildGraph(net, maze)
  const main = dijkstra(adj, sources, maze.exit)
  if (!main) return { problems: ['exit cannot be reached'] }

  const jumps = maze.jumps.map(([a, b]) => ({ w: gapOf(net, a, b), dy: net.nodes[b].y - net.nodes[a].y, a: net.nodes[a], b: net.nodes[b] }))
  const worst = Math.max(0, ...jumps.map((j) => j.w))
  const reach = hangJumpReach(0, MOVE.gravity)
  check(jumps.every((j) => flies(j.w, j.dy, grab) && flies(j.w, -j.dy, grab)), `a gap of ${worst.toFixed(2)} m cannot be jumped`)
  check(worst <= reach * COMFORT, `a gap uses ${((worst / reach) * 100).toFixed(0)} % of the reach`)
  check(jumps.every((j) => !pillarHit(pillars, j.a.x, j.a.z, j.b.x, j.b.z, HALL.pillarRadius + MOVE.radius)), 'a pillar stands in a gap')
  // Moving pipes: at their nearest an easy jump, and never standing in a pillar.
  for (const [id] of maze.movers ?? []) {
    const p = net.pipes[id]
    check(flies(SHUTTLE_GAP - SHUTTLE.swing, 0, grab) && flies(Math.min(3.3, SHUTTLE_GAP), 0, grab), 'a moving pipe is out of reach')
    const e = SHUTTLE.half + SHUTTLE.swing + SHUTTLE_GAP
    const c = net.pointAt(p, p.len / 2)
    check(!pillarHit(pillars, c.x - p.dx * e, c.z - p.dz * e, c.x + p.dx * e, c.z + p.dz * e, HALL.pillarRadius + MOVE.radius), 'a pillar stands in the way of a moving pipe')
    check(net.nodes.filter((n) => n.type === 'g').filter((n) => Math.abs(Math.hypot(n.x - p.A.x, n.z - p.A.z) - SHUTTLE_GAP) < 0.05 || Math.abs(Math.hypot(n.x - p.B.x, n.z - p.B.z) - SHUTTLE_GAP) < 0.05).length >= 2, 'a moving pipe leads nowhere')
  }
  // Rust must hold long enough to cross at a normal pace, steam must leave time to pass.
  for (const id of maze.rust ?? []) check(net.pipes[id].len / HANG.speed + 0.35 < RUST.hold, 'a rusty pipe is too long to cross')
  check(STEAM.period - STEAM.on - STEAM.warn > (STEAM.reach * 2) / HANG.speed + 1, 'steam leaves no time')

  const apex = MOVE.jumpSpeed ** 2 / (2 * MOVE.gravity)
  check(entries.length && entries.every((n) => net.nodes[n].y <= HANG.reach + apex + HANG.grabUp * grab - 0.1), 'an entry pipe is too high')
  check(net.nodes[maze.exit].z < gridZ(maze.rows - 1) - HALL.exitGap, 'the exit pipe ends before the far platform')
  const topY = Math.max(...net.nodes.map((n) => n.y))
  const tLand = (HANG.jumpUp + Math.sqrt(HANG.jumpUp ** 2 + 2 * MOVE.gravity * (topY - HANG.reach))) / MOVE.gravity
  check(HANG.jumpForward * tLand < HALL.exitGap - 0.5, 'the far platform can be jumped to')
  check(MONSTER.chaseSpeed > MOVE.walkSpeed * 1.2, 'monsters are too slow: the floor is a shortcut')
  if (quick && problems.length) return { problems }

  const loose = unintendedJumps(net, maze, pillars)
  const fast = dijkstra(buildGraph(net, maze, loose), sources, maze.exit)
  check(fast.cost > main.cost * 0.85, `unplanned jumps save ${(100 - (fast.cost / main.cost) * 100).toFixed(0)} %`)
  const tips = net.nodes.filter((n) => n.pipes.length === 1 && n.type !== 'g' && n.id !== maze.exit && !entries.includes(n.id))
  check(tips.length >= maze.rows * 0.75, `only ${tips.length} dead ends`)
  if (quick && problems.length) return { problems }

  // Alternative routes: drop each route link and look for another way through.
  const alts = new Set()
  const mainKeys = new Set(main.path.map((e) => `${Math.min(e.from, e.to)},${Math.max(e.from, e.to)}`))
  for (const cut of main.path) {
    const alt = dijkstra(adj, sources, maze.exit, (u, e) => (u === cut.from && e.to === cut.to) || (u === cut.to && e.to === cut.from))
    if (!alt || alt.cost > main.cost * 1.35) continue
    const own = alt.path.filter((e) => !mainKeys.has(`${Math.min(e.from, e.to)},${Math.max(e.from, e.to)}`))
    if (own.length >= 5) alts.add(own.map((e) => e.to).sort((a, b) => a - b).join())
    if (quick && alts.size) break
  }
  check(alts.size >= 1, 'no second way next to the main route')
  if (quick && problems.length) return { problems }

  let corners = 0
  let last = null
  for (const e of main.path) if (e.kind === 'pipe') { if (last && e.axis !== last) corners++; last = e.axis }
  const N = quick ? 60 : 300
  const runs = Array.from({ length: N }, (_, k) => novice(net, maze, adj, k + 1, level, monsters)).sort((a, b) => a.time - b.time)
  const avg = (f) => runs.reduce((n, r) => n + f(r), 0) / N
  return {
    problems, worst, corners, jumps: main.path.filter((e) => e.kind === 'jump').length, alts: alts.size, tips: tips.length,
    metres: main.path.filter((e) => e.kind === 'pipe').reduce((n, e) => n + e.len, 0),
    expert: Math.round(main.cost + corners * EXPERT.corner + 6), first: Math.round(runs[N >> 1].time), low: runs[Math.floor(N * 0.2)].time, high: runs[Math.floor(N * 0.8)].time,
    falls: avg((r) => r.falls), tries: avg((r) => r.runs), net,
  }
}
