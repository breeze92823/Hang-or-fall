// Plays the main route of a hall with the real controller (stick, camera, jump button),
// stepping the physics faster than real time.
// `npm run test:route -- [easy|normal|hard] [stages...]`; without stages: all of them.
import { launch, open } from './lib.mjs'
import { STAGES } from '../src/shared/stages.js'
const browser = await launch()
const page = await open(browser, { w: 640, h: 360 })
await page.evaluate(() => { __game.quality.auto = false; __game.renderer.setAnimationLoop(null) })
let bad = 0
// Easy by default; `node tools/bot.mjs hard` plays the wider gaps.
const level = process.argv[2] ?? 'easy'
const list = process.argv.length > 3 ? process.argv.slice(3).map(Number) : STAGES.map((s) => s.n)
await page.evaluate(async (difficulty) => {
  const { setRun } = await import('/src/game/tune.js')
  const { setGapRule } = await import('/src/world/world.js')
  setRun({ difficulty })
  if (setGapRule(__game.tune)) await __game.loadAround(0)
}, level)
console.log(`difficulty: ${level}`)
for (const index of list) {
  const r = await page.evaluate(async (index) => {
    const g = __game
    await g.setStage(index)
    const { HALL } = await import('/src/shared/layout.js')
    const { MOVE } = await import('/src/shared/rules.js')
    const { hall, maze } = g.layout
    for (let z = hall.z0; z > hall.z1; z -= 40) await g.loadAround(z)
    await g.loadAround(hall.z0 - 40)
    const net = g.netAt(hall.z0 - 5)
    // Way points: entry stub (or first joint), the route's joints, gap ends, exit.
    const gap = new Map(maze.jumps.flatMap(([a, b]) => [[a, b], [b, a]]))
    const H = g.hazards
    // Moving pipes: which stub ends belong to which shuttle.
    const shuttles = net.movers.map((m) => ({ ...m, near: (n) => Math.abs(Math.hypot(n.x - m.ends[0][1], n.z - m.ends[0][2]) - 3.4) < 0.06 || Math.abs(Math.hypot(n.x - m.ends[1][1], n.z - m.ends[1][2]) - 3.4) < 0.06 }))
    const path = [...maze.route]
    const points = []
    const first = net.nodes[path[0]]
    const entry = first.pipes.map((p) => net.other(p, first)).find((n) => n.type === 'e')
    if (entry) points.push(entry)
    for (let k = 0; k < path.length; k++) {
      const a = net.nodes[path[k]]
      if (k) {
        const b = net.nodes[path[k - 1]]
        if (!b.pipes.some((p) => net.other(p, b) === a)) {
          const ends = (n) => n.pipes.map((p) => net.other(p, n)).filter((q) => q.type === 'g')
          const ride = shuttles.find((m) => ends(b).some(m.near) && ends(a).some(m.near))
          if (ride) {
            points.push(ends(b).find(ride.near), Object.assign(Object.create(ends(a).find(ride.near)), { ride }))
            points.push(a)
            continue
          }
          const e = b.pipes.map((p) => net.other(p, b)).find((n) => n.type === 'g' && net.nodes[gap.get(n.id)].pipes.some((p) => net.other(p, net.nodes[gap.get(n.id)]) === a))
          points.push(e, Object.assign(Object.create(net.nodes[gap.get(e.id)]), { jumpTo: true }))
        }
      }
      points.push(a)
    }
    points.push(net.nodes[maze.exit])
    const start = points[0]
    g.control.teleport({ x: start.x, y: 0, z: hall.z0 - 3 }, Math.PI)
    let i = 0
    let t = 0
    let falls = 0
    let jumps = 0
    let catches = 0
    let maxDip = 0
    const p = g.player
    g.control.on('grab', () => catches++)
    const log = []
    const slips = []
    let clock = 1000
    let onRust = 0
    let maxRust = 0
    let rides = 0
    g.hazards.manual = clock
    // Offline there is no server to break the pipe: count instead.
const jetAhead = (from, dir) => { const j = g.player.pipe?.steam; if (!j || !dir) return false; const d = (j[1] - from) * dir; return d > 0.76 && d < 1.5 && [0, 0.3, 0.6, 0.9, 1.2].some((k) => H.steamPhase(j, clock + k) === 2) }
    while (t < 600 && falls < 8) {
      let target = points[i]
      const pos = p.position
      if (target.ride && p.state === g.ST.hang) {
        // On the stub: wait until the shuttle is near. On the shuttle: go to its far end and wait again.
        const m = target.ride.pipe
        const on = p.pipe === m
        const goal = on ? target : [m.A, m.B].sort((q, r) => Math.hypot(q.x - pos.x, q.z - pos.z) - Math.hypot(r.x - pos.x, r.z - pos.z))[0]
        const ends = on ? [m.A, m.B].sort((q, r) => Math.hypot(q.x - target.x, q.z - target.z) - Math.hypot(r.x - target.x, r.z - target.z)) : null
        const gap = Math.hypot(goal.x - (on ? ends[0].x : pos.x), goal.z - (on ? ends[0].z : pos.z))
        const yaw = Math.atan2(-(target.x - pos.x), -(target.z - pos.z))
        g.view.syncYaw(yaw - Math.PI)
        g.input.move.x = 0
        const atEnd = on ? Math.hypot(ends[0].x - pos.x, ends[0].z - pos.z) < 0.45 : true
        g.input.move.z = atEnd ? 0 : 1
        if (atEnd && Math.abs(p.along) < 0.1 && gap < 2.35) { g.input.jump = true; g.input.move.z = 1; if (on) { rides++; i++ } }
        clock += 1 / 60; t += 1 / 60; g.hazards.manual = clock; g.hazards.before(); g.stepPhysics(1 / 60); g.hazards.after(1 / 60, t)
        continue
      }
      if (target.ride && p.state === g.ST.air) { clock += 1 / 60; t += 1 / 60; g.hazards.manual = clock; g.hazards.before(); g.stepPhysics(1 / 60); continue }
      const dx = target.x - pos.x
      const dz = target.z - pos.z
      const d = Math.hypot(dx, dz)
      // Look where we are going and push the stick forward, like a player.
      const want = Math.atan2(-dx, -dz)
      const err = Math.atan2(Math.sin(want - g.view.getYaw()), Math.cos(want - g.view.getYaw()))
      g.view.syncYaw(g.view.getYaw() + Math.max(-0.14, Math.min(0.14, err)) - Math.PI)
      g.input.move.x = 0
      g.input.move.z = d < 0.05 ? 0 : 1
      if (p.state === g.ST.ground) {
        if (i === points.length - 1 && pos.z < hall.z1 + HALL.platform) break
        if (pos.y < -1) { falls++; log.length < 6 && log.push(`fell near point ${i} at ${pos.x.toFixed(1)},${pos.z.toFixed(1)}`); const q = points[Math.max(0, i - 2)]; g.control.teleport({ x: q.x, y: 0, z: q.z }, 0, { look: false }); i = Math.max(0, i - 2); g.control.place(q.x, q.y - 2.1, q.z); g.control.resumeFall() }
        else if (d < 1.2) g.input.jump = true
      } else if (p.state === g.ST.hang) {
        if (p.pipe.steam && jetAhead(p.s, Math.sign(Math.round((dx * p.pipe.dx + dz * p.pipe.dz) * 10)))) g.input.move.z = 0
        onRust = p.pipe.rust ? onRust + 1 / 60 : 0
        maxRust = Math.max(maxRust, onRust)
        const next = points[i + 1]
        if (d < (target.type === 'j' ? 0.32 : 0.25) || (target.type !== 'j' && Math.abs(p.along) < 0.05 && d < 0.4)) {
          if (next?.jumpTo) {
            const jd = Math.atan2(-(next.x - pos.x), -(next.z - pos.z))
            g.view.syncYaw(jd - Math.PI)
            g.input.jump = true
            jumps++
            i += 2
          } else if (next) i++
          else { g.input.drop = true }
        }
      }
      clock += 1 / 60
      g.hazards.manual = clock
      g.hazards.before()
      g.stepPhysics(1 / 60)
      const was = p.state
      g.hazards.after(1 / 60, t)
      if (was === g.ST.hang && p.state !== was) slips.length < 6 && slips.push(`${i}@${pos.x.toFixed(0)},${pos.z.toFixed(0)}`)
      t += 1 / 60
      maxDip = Math.min(maxDip, pos.y)
      if (Math.round(t * 60) % 6000 === 0) await new Promise((r) => setTimeout(r))
    }
    return { stage: index, done: t < 600 && falls < 8, time: +t.toFixed(1), falls, slips, rides, of: net.movers.length, maxRust: +maxRust.toFixed(2), jumps, catches, points: points.length, at: i, pos: { ...p.position }, log, move: MOVE.walkSpeed }
  }, index)
  const good = r.done && !r.falls && r.rides === r.of && r.maxRust < 2.7
  console.log(good ? `ok   ${r.stage}: ${r.time} s, ${r.jumps} jumps, ${r.rides} rides, longest on rust ${r.maxRust} s` : `FAIL ${JSON.stringify(r)}`)
  if (!good) bad++
}
await browser.close()
console.log(bad ? 'FAILED' : 'route test passed')
process.exit(bad ? 1 : 0)
