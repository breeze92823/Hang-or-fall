// Phone-like load: small screen at 3x density, CPU slowed down, eight others in the room.
//   node tools/phone.mjs [cpu slowdown, default 4]
// This is emulation on a PC: it says something about CPU work, draw calls and memory, not
// about a real phone's GPU or heat.
import { Client } from '@colyseus/sdk'
import { launch, open, sleep } from './lib.mjs'
import { Layout } from '../src/shared/layout.js'
import { loadStage } from '../src/shared/stages.js'
import { packPose } from '../src/shared/protocol.js'
import { HANG } from '../src/shared/rules.js'
const slow = Number(process.argv[2] ?? 4)
const b = await launch(['--js-flags=--expose-gc'])
const t0 = Date.now()
const p = await open(b, { w: 844, h: 390, mobile: true, dpr: 3 })
const loadMs = Date.now() - t0
await p.waitForFunction("__game.net.status === 'online'")
const roomId = await p.evaluate(() => __game.net.room.roomId)
const maze = await loadStage(1)
const { hall } = new Layout(maze)
const pts = maze.route.map((n) => maze.nodes[n]).map(([x, z, y]) => ({ x, y: y - HANG.reach, z: z + hall.z0 }))
const at = pts[20]
const bots = []
for (let i = 0; i < 9; i++) {
  const room = await new Client('ws://localhost:2567').joinById(roomId, { name: `Climber ${i + 1}` })
  room.onMessage('*', () => {})
  const q = pts[21 + (i % 6)]
  room.send('test', { place: [q.x, q.y, q.z], st: 2 })
  let k = 0
  const c = pts[22 + (i % 6)]
  bots.push([room, setInterval(() => { k = (k + 0.02) % 2; const f = k < 1 ? k : 2 - k; room.send('p', packPose({ x: q.x + (c.x - q.x) * f, y: q.y, z: q.z + (c.z - q.z) * f }, 0, 2, 2.6, performance.now())) }, 83)])
}
await p.evaluate(async ([x, y, z]) => { __game.send('test', { place: [x, y, z], st: 2 }); await __game.teleport(x, y, z); const n = __game.netAt(z); const h = n.nearest(x, y + 2.05, z, 1, 1, 1); __game.control.hangAt(h.pipe, h.s); __game.audio.start() }, [at.x, at.y, at.z])
await p.evaluate(([x, z]) => { const v = __game.player.position; __game.view.syncYaw(Math.atan2(x - v.x, z - v.z)); __game.send('test', { monster: 0, at: [v.x + 3, v.z - 6], state: 0, goal: [v.x - 6, v.z - 8] }) }, [pts[24].x, pts[24].z])
await sleep(4000)
const cdp = await p.createCDPSession()
await cdp.send('Emulation.setCPUThrottlingRate', { rate: slow })
for (const level of process.argv.includes('--walk') ? [] : ['Medium', 'Low']) {
  const r = await p.evaluate(async (level) => {
    const g = __game
    g.quality.auto = false
    g.setQuality(level)
    await new Promise((r) => setTimeout(r, 2500))
    const f = []
    let last = performance.now()
    await new Promise((done) => { const t = () => { const n = performance.now(); f.push(n - last); last = n; f.length < 300 ? requestAnimationFrame(t) : done() }; requestAnimationFrame(t) })
    f.sort((a, b) => a - b)
    // Pure script time of a frame.
    let js = 0
    for (let i = 0; i < 40; i++) { const t = performance.now(); g.frame(performance.now()); js += performance.now() - t }
    return { level, fps: +(1000 / (f.reduce((a, b) => a + b) / f.length)).toFixed(0), p95: +f[285].toFixed(1), worst: +f[299].toFixed(1), frameScriptMs: +(js / 40).toFixed(1), calls: g.perf.calls, ktris: +(g.perf.tris / 1000).toFixed(0), heapMB: +(performance.memory.usedJSHeapSize / 1048576).toFixed(0), players: g.others.size + 1 }
  }, level)
  console.log(JSON.stringify(r))
}
// Running into the next section while it is being built.
const walk = await p.evaluate(async () => {
  const g = __game
  g.setQuality('Medium')
  g.quality.auto = false
  g.send('test', { place: [0, 0, -121], st: 0 })
  await g.teleport(0, 0, -121, Math.PI)
  g.input.move.z = 1
  const f = []
  let last = performance.now()
  await new Promise((done) => { const t = () => { const n = performance.now(); f.push(n - last); last = n; g.player.position.z > -152 && f.length < 1500 ? requestAnimationFrame(t) : done() }; requestAnimationFrame(t) })
  g.input.move.z = 0
  f.sort((a, b) => a - b)
  return { frames: f.length, p95: +f[Math.floor(f.length * 0.95)].toFixed(1), worst: f.slice(-3).map((v) => +v.toFixed(0)), at: +g.player.position.z.toFixed(0) }
})
console.log('through the tunnel, next hall loading:', JSON.stringify(walk))
console.log('loading to playable, not slowed:', loadMs, 'ms')
bots.forEach(([r, t]) => { clearInterval(t); void r.leave() })
await sleep(300)
await b.close()
process.exit(p.errors.length ? 1 : 0)
