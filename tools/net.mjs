// Bad connections: `npm run test:net` (game server with HOF_TEST=1 and the dev server running).
// One player watches another through a proxy that delays, jitters and stalls, then loses the
// connection for a few seconds.
import net from 'node:net'
import { launch, open, sleep } from './lib.mjs'
const mode = { delay: 0, jitter: 0, stall: 0 }
const socks = new Set()
let refuse = false
const proxy = net.createServer((c) => {
  if (refuse) return c.destroy()
  const s = net.connect(2567, '127.0.0.1')
  socks.add(c).add(s)
  const pipe = (from, to) => {
    let free = 0 // keeps the order, like TCP does
    from.on('data', (d) => {
      let at = Date.now() + mode.delay + Math.random() * mode.jitter
      if (mode.stall && Math.random() < mode.stall) at += 350
      free = Math.max(free, at)
      setTimeout(() => to.writable && to.write(d), Math.max(0, free - Date.now()))
    })
    from.on('close', () => { to.destroy(); socks.delete(from) })
    from.on('error', () => {})
  }
  pipe(c, s)
  pipe(s, c)
})
await new Promise((r) => proxy.listen(2571, r))
const b = await launch()
const A = await open(b, { w: 640, h: 360, query: 'server=ws://localhost:2571' })
const B = await open(b, { w: 640, h: 360 })
for (const p of [A, B]) { await p.waitForFunction("__game.net.status==='online'", { timeout: 20000 }); await p.evaluate(() => { __game.quality.auto = false }) }
await A.waitForFunction('__game.others.size === 1', { timeout: 8000 })
// A long straight pipe run for B; A hangs nearby.
const run = await B.evaluate(async () => {
  await __game.loadAround(-60)
  const n = __game.netAt(-60)
  let best = []
  for (const p of n.pipes) for (const s of [1, -1]) {
    const chain = [p]
    let q = p
    let node = s > 0 ? p.B : p.A
    for (;;) {
      const next = node.pipes.find((r) => r !== q && Math.abs(r.dx * p.dx + r.dz * p.dz) > 0.9)
      if (!next || chain.length > 6) break
      chain.push(next)
      node = n.other(next, node)
      q = next
    }
    if (chain.length > best.length) best = Object.assign(chain, { sign: s })
  }
  const p = best[0]
  const s = best.sign > 0 ? 0.6 : p.len - 0.6
  const at = n.pointAt(p, s, {})
  return { id: p.id, s, at, dir: [p.dx * best.sign, p.dz * best.sign], len: best.length * 5.5 }
})
const put = (p, at, extra = {}) => p.evaluate(async ([at, e]) => { __game.send('test', { place: [at.x, at.y - 2.05, at.z], st: 2, park: true }); await __game.teleport(at.x, at.y - 2.05, at.z); if (e.id !== undefined) __game.control.hangAt(__game.netAt(at.z).pipes[e.id], e.s) }, [at, extra])
let bad = 0
for (const [name, m, limit] of [['good line', { delay: 15, jitter: 5, stall: 0 }, 0.55], ['mobile, 120 ms +- 80', { delay: 80, jitter: 80, stall: 0 }, 0.8], ['poor, 200 ms + stalls', { delay: 120, jitter: 120, stall: 0.03 }, 1.4]]) {
  Object.assign(mode, { delay: 0, jitter: 0, stall: 0 })
  await put(B, run.at, { id: run.id, s: run.s })
  await A.evaluate(async ([x, z]) => { __game.send('test', { place: [x, 0, -14], park: true }); await __game.teleport(x, 0, -14); await __game.loadAround(z) }, [0, run.at.z])
  Object.assign(mode, m)
  await sleep(1500)
  await B.evaluate(([dx, dz]) => { __game.view.syncYaw(Math.atan2(dx, dz)); __game.input.move.z = 1 }, run.dir)
  await sleep(1900) // up to speed, also in the delayed picture
  const r = await A.evaluate(async ([dx, dz]) => {
    const o = [...__game.others.values()][0]
    const v = []
    let last = null
    let t0 = performance.now()
    await new Promise((done) => {
      const f = () => {
        const t = performance.now()
        const s = o.track.x * dx + o.track.z * dz
        if (last !== null) v.push([(s - last) / ((t - t0) / 1000), t - t0])
        last = s
        t0 = t
        if (v.length < 150) requestAnimationFrame(f)
        else done()
      }
      requestAnimationFrame(f)
    })
    const mean = v.reduce((a, [x]) => a + x, 0) / v.length
    return { mean, dev: Math.sqrt(v.reduce((a, [x]) => a + (x - mean) ** 2, 0) / v.length), back: v.filter(([x]) => x < -0.3).length, frozen: v.filter(([x]) => Math.abs(x) < 0.15).length, delay: o.track.delay }
  }, run.dir)
  await B.evaluate(() => { __game.input.move.z = 0 })
  const ok = r.dev < limit && r.back <= 2
  if (!ok) bad++
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}: speed ${r.mean.toFixed(2)} m/s, deviation ${r.dev.toFixed(2)}, ${r.back} backward and ${r.frozen} frozen of 150 frames, drawn ${(r.delay * 1000).toFixed(0)} ms behind`)
}
// Connection lost for 5 seconds: the same player comes back in the same place.
Object.assign(mode, { delay: 20, jitter: 0, stall: 0 })
const before = await A.evaluate(() => ({ id: __game.net.id, x: __game.player.position.x, z: __game.player.position.z }))
refuse = true
for (const s of socks) s.destroy()
await sleep(1200)
const seen = await B.evaluate(() => [...__game.others.values()].map((o) => o.p.away))
await sleep(3800)
refuse = false
await A.waitForFunction("__game.net.status==='online'", { timeout: 20000 })
await sleep(500)
const after = await A.evaluate(() => ({ id: __game.net.id, x: __game.player.position.x, z: __game.player.position.z, others: __game.others.size }))
const same = after.id === before.id && Math.hypot(after.x - before.x, after.z - before.z) < 0.5 && after.others === 1 && seen[0] === true
if (!same) bad++
console.log(`${same ? 'ok  ' : 'FAIL'} 5 s without a connection: marked away, back with the same place`, JSON.stringify({ before, after, seen }))
await b.close()
proxy.close()
process.exit(bad ? 1 : 0)
