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
    while (t < 600) {
      const target = points[i]
      const pos = p.position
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
        if (pos.y < -1) { falls++; log.push(`fell near point ${i} at ${pos.x.toFixed(1)},${pos.z.toFixed(1)}`); const q = points[Math.max(0, i - 2)]; g.control.teleport({ x: q.x, y: 0, z: q.z }, 0, { look: false }); i = Math.max(0, i - 2); g.control.place(q.x, q.y - 2.1, q.z); g.control.resumeFall() }
        else if (d < 1.2) g.input.jump = true
      } else if (p.state === g.ST.hang) {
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
      g.stepPhysics(1 / 60)
      t += 1 / 60
      maxDip = Math.min(maxDip, pos.y)
      if (Math.round(t * 60) % 6000 === 0) await new Promise((r) => setTimeout(r))
    }
    return { stage: index, done: t < 600, time: +t.toFixed(1), falls, jumps, catches, points: points.length, at: i, pos: { ...p.position }, log, move: MOVE.walkSpeed }
  }, index)
  console.log(JSON.stringify(r))
  if (!r.done || r.falls) bad++
}
await browser.close()
console.log(bad ? 'FAILED' : 'route test passed')
process.exit(bad ? 1 : 0)
