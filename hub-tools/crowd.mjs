// Ten players in one hub (one browser drawing, nine bots walking) and an eleventh: rooms, frame
// rate, draw calls. node hub-tools/crowd.mjs [desktop|phone] [outDir]
import { Client } from '@colyseus/sdk'
import { launch, open, sleep, SERVER } from './lib.mjs'
import { packPose } from '../src/shared/protocol.js'
const [mode = 'desktop', out] = process.argv.slice(2)
const b = await launch()
const phone = mode === 'phone'
const p = await open(b, phone ? { w: 390, h: 844, mobile: true, dpr: 3 } : { w: 1920, h: 991 })
const roomId = await p.evaluate(() => __hub.net.room.roomId)
const bots = []
for (let i = 0; i < 9; i++) bots.push(await new Client(SERVER).joinById(roomId, { name: `Bot ${i + 1}` }))
bots.forEach((r) => r.onMessage('*', () => {}))
const extra = await new Client(SERVER).joinOrCreate('hub', { name: 'Eleventh' })
extra.onMessage('*', () => {})
console.log(`${extra.roomId !== roomId ? 'ok  ' : 'FAIL'} the 11th player goes to another room`)
let t = 0
const walk = setInterval(() => { t += 0.083; bots.forEach((r, i) => { const a = t * 0.5 + i * 0.7; const R = 2.5 + (i % 4); r.send('p', packPose({ x: Math.cos(a) * R, y: 0, z: Math.sin(a) * R - 4 }, -a, 0, R * 0.5, performance.now())) }) }, 83)
await sleep(2500)
await p.evaluate(() => { __hub.quality.hold(99) })
const m = await p.evaluate(async () => {
  const f = []
  let last = performance.now()
  await new Promise((d) => { const go = (n) => { f.push(n - last); last = n; f.length < 360 ? requestAnimationFrame(go) : d() }; requestAnimationFrame(go) })
  f.shift(); f.sort((a, b) => a - b)
  // CPU work of one frame, without waiting for the screen.
  return { fps: Math.round(1000 / (f.reduce((a, b) => a + b) / f.length)), p99ms: +f[Math.floor(f.length * 0.99)].toFixed(1), calls: __hub.perf.calls, tris: __hub.perf.tris, players: __hub.players.list.length + 1, level: __hub.quality.level, ratio: __hub.quality.ratio(), heap: +(performance.memory.usedJSHeapSize / 1e6).toFixed(0) }
})
console.log(mode, JSON.stringify(m))
if (phone) {
  // A slow phone, roughly: the processor at a quarter and a sixth of its speed.
  const c = await p.createCDPSession()
  for (const rate of [4, 6]) {
    await c.send('Emulation.setCPUThrottlingRate', { rate })
    await sleep(700)
    console.log(`cpu / ${rate}`, await p.evaluate(async () => { let n = 0; const t0 = performance.now(); await new Promise((d) => { const go = () => { n++; performance.now() - t0 < 4000 ? requestAnimationFrame(go) : d() }; go() }); return `${Math.round(n / 4)} fps at ${__hub.quality.level}` }))
  }
  await c.send('Emulation.setCPUThrottlingRate', { rate: 1 })
}
if (out) await p.screenshot({ path: `${out}/crowd-${mode}.jpg`, type: 'jpeg', quality: 80 })
clearInterval(walk)
for (const r of [...bots, extra]) await r.leave()
console.log('errors', p.errors.length)
await b.close()
process.exit(0)
