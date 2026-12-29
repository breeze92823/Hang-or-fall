// One picture per world, at one of its dangers, with the cost of drawing it:
//   node tools/worlds.mjs <dir> [stages...] [--mobile]
import { launch, open, sleep } from './lib.mjs'
const args = process.argv.slice(2)
const mobile = args.includes('--mobile')
const [dir, ...list] = args.filter((a) => !a.startsWith('--'))
const b = await launch()
const p = await open(b, mobile ? { w: 844, h: 390, mobile: true, dpr: 2 } : { w: 1280, h: 720 })
await p.evaluate(() => { __game.quality.auto = false; document.querySelector('.hud').style.opacity = 0 })
for (const n of (list.length ? list.map(Number) : [1, 7, 13, 19, 25, 31, 37, 43])) {
  await p.evaluate(async (n) => {
    const g = __game
    await g.setStage(n)
    await g.loadAround(-60)
    const { maze, hall } = g.layout
    const net = g.netAt(-60)
    const id = maze.movers?.[0][0] ?? maze.steam?.[1]?.[0] ?? maze.rust?.[2] ?? maze.ice?.[3] ?? net.pipes.findIndex((q) => q.len > 5 && q.A.z < hall.z0 - 40)
    const q = net.pipes[id]
    const m = net.pointAt(q, q.len / 2)
    g.control.teleport({ x: m.x + q.dz * 4 - q.dx * 5, y: 0, z: m.z + q.dx * 4 - q.dz * 5 }, 0, { look: false })
    Object.assign(g.cam, { x: m.x + q.dz * 3.4 - q.dx * 5.5, y: 1.2, z: m.z + q.dx * 3.4 - q.dz * 5.5 })
    g.cam.yaw = Math.atan2(-(m.x - g.cam.x), -(m.z - g.cam.z))
    g.cam.pitch = 0.12
    await g.loadAround(m.z)
    const jet = maze.steam?.find((s) => s[0] === id) ?? maze.steam?.[0]
    if (jet) { let t = 1000; while (g.hazards.steamPhase(jet, t) !== 2) t += 0.1; g.hazards.manual = t + 0.8 } else g.hazards.manual = null
  }, n)
  await sleep(1500)
  const s = await p.evaluate(() => ({ fps: Math.round(__game.perf.fps), calls: __game.perf.calls, tris: __game.perf.tris, geos: __game.perf.geos }))
  await p.screenshot({ path: `${dir}/world-${n}${mobile ? '-m' : ''}.jpg`, type: 'jpeg', quality: 78 })
  console.log(n, JSON.stringify(s))
}
console.log('errors', p.errors.length, p.errors.slice(0, 2))
await b.close()
