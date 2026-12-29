// Long session: `npm run test:soak [minutes]` (dev server and game server running). One real
// browser played by an autopilot plus nine scripted players in the same room. Logs frames,
// memory, GPU objects, voices and the loudness after the limiter.
import { Client } from '@colyseus/sdk'
import { launch, open, sleep } from './lib.mjs'
import { Layout } from '../src/shared/layout.js'
import { loadStage } from '../src/shared/stages.js'
import { packPose } from '../src/shared/protocol.js'
import { HANG, POSE_HZ, ST } from '../src/shared/rules.js'
const minutes = Number(process.argv[2] ?? 15)
const mobile = process.argv.includes('--mobile')
const b = await launch()
const p = await open(b, { w: mobile ? 844 : 1280, h: mobile ? 390 : 720, mobile, dpr: mobile ? 2 : 1 })
await p.waitForFunction("__game.net.status === 'online'")
const roomId = await p.evaluate(() => __game.net.room.roomId)

// Nine others climbing the route back and forth.
const maze = await loadStage(1)
const { hall } = new Layout(maze)
const pts = maze.route.map((n) => maze.nodes[n]).map(([x, z, y]) => ({ x, y: y - HANG.reach, z: z + hall.z0 }))
const bots = []
for (let i = 0; i < 9; i++) {
  const room = await new Client('ws://localhost:2567').joinById(roomId, { name: `Climber ${i + 1}` })
  room.onMessage('*', () => {})
  const o = { room, seg: i * 8, dir: 1, at: { ...pts[i * 8] } }
  room.send('test', { place: [o.at.x, o.at.y, o.at.z], st: 2 })
  o.timer = setInterval(() => {
    const st = room.state.players?.get(room.sessionId)?.st
    if (st === ST.dead) {
      room.send('respawn', {})
      setTimeout(() => { o.at = { ...pts[o.seg] }; room.send('test', { place: [o.at.x, o.at.y, o.at.z], st: 2 }) }, 400)
      return
    }
    const to = pts[o.seg]
    const d = Math.hypot(to.x - o.at.x, to.z - o.at.z)
    if (d < 0.1) {
      if (!pts[o.seg + o.dir]) o.dir *= -1
      o.seg += o.dir
    } else {
      const m = Math.min(d, 2.8 / POSE_HZ)
      o.at.x += ((to.x - o.at.x) / d) * m
      o.at.z += ((to.z - o.at.z) / d) * m
    }
    o.at.y = to.y
    room.send('p', packPose(o.at, Math.atan2(to.x - o.at.x, to.z - o.at.z), ST.hang, 2.8, performance.now()))
  }, 1000 / POSE_HZ)
  bots.push(o)
}

await p.evaluate(async () => {
  const g = __game
  g.audio.start()
  const { MAZES } = await import('/src/shared/mazes.js')
  const { hallOf, HALL, SECTIONS } = await import('/src/shared/layout.js')
  const log = (window.__soak = { frames: [], long: 0, catches: 0, runs: 0, peak: 0, clipped: 0, tracks: {}, voices: 0 })
  // Loudness after the limiter.
  await new Promise((r) => setTimeout(r, 1500))
  const { ctx, limiter } = g.audio.tap()
  const an = ctx.createAnalyser()
  an.fftSize = 2048
  limiter.connect(an)
  const buf = new Float32Array(2048)
  // The autopilot: real stick, camera and buttons.
  const plan = (index) => {
    const hall = hallOf(index)
    const maze = MAZES[index]
    const nodes = maze.nodes.map(([x, z, y, type]) => ({ x, z: z + hall.z0, type }))
    const pipes = maze.pipes
    const joined = (a, c) => pipes.some(([q, w]) => (q === a && w === c) || (q === c && w === a))
    const out = []
    const first = maze.route[0]
    const entry = pipes.flat().length && maze.nodes.findIndex((n, i) => n[3] === 'e' && i !== maze.exit && joined(i, first))
    if (entry >= 0) out.push({ ...nodes[entry], walk: true })
    maze.route.forEach((n, k) => {
      const q = maze.route[k - 1]
      if (k && !joined(q, n)) {
        const [a, c] = maze.jumps.find(([a, c]) => (joined(q, a) && joined(c, n)) || (joined(q, c) && joined(a, n)))
        const from = joined(q, a) ? a : c
        out.push({ ...nodes[from], leap: true }, { ...nodes[from === a ? c : a] })
      }
      out.push(nodes[n])
    })
    out.push({ ...nodes[maze.exit], last: true })
    return { out, hall }
  }
  let area = 0
  let route = plan(0)
  let i = 0
  let wait = 0
  let last = performance.now()
  let lost = 0
  let before = 0
  const again = () => { area = 0; route = plan(0); i = 0; lost = 0 }
  const tick = () => {
    const now = performance.now()
    const ms = now - last
    last = now
    log.frames.push(ms)
    if (ms > 50) log.long++
    an.getFloatTimeDomainData(buf)
    for (const v of buf) { const a = Math.abs(v); if (a > log.peak) log.peak = a; if (a >= 1) log.clipped++ }
    const d = g.audio.debug()
    log.tracks[d.track] = (log.tracks[d.track] ?? 0) + ms / 1000
    log.voices = Math.max(log.voices, d.voices)
    const pl = g.player
    const pos = pl.position
    const btn = document.querySelector('.again:not([disabled])')
    if (btn) { btn.click(); log.catches++; again(); wait = now + 2500 }
    if (now > wait && !g.run.dead) {
      const { out, hall } = route
      const t = out[i]
      let tx = t.x
      let tz = t.z
      const S = g.ST
      if (pl.state === S.ground && pos.y < -2) { g.send('respawn'); again(); wait = now + 2500; return requestAnimationFrame(tick) }
      const outside = pos.z > hall.z0 - 3
      if (outside) { tx = 0; tz = pos.z > hall.z0 + 1 && Math.abs(pos.x) > 1.5 && pos.z > 2 ? pos.z - 0.6 : hall.z0 - 4 }
      const done = t.last && pl.state === S.ground && pos.z < hall.z1 + HALL.platform
      if (done || route.leaving) {
        route.leaving = true
        tx = 0
        tz = Math.abs(pos.x) > 1 && pos.z > hall.z1 + 2 ? pos.z : hall.z1 - 40
        const end = SECTIONS.find((s) => s.kind === 'tunnel' && s.index === area + 1)
        if (pos.z < end.line - 2) {
          if (area === 0) { area = 1; route = plan(1); i = 0 } else { log.runs++; g.send('respawn'); again(); wait = now + 2500 }
        }
      }
      const dx = tx - pos.x
      const dz = tz - pos.z
      const dist = Math.hypot(dx, dz)
      const want = Math.atan2(-dx, -dz)
      const err = Math.atan2(Math.sin(want - g.view.getYaw()), Math.cos(want - g.view.getYaw()))
      if (dist > 0.1) g.input.look.dx -= err / 0.0024 * Math.min(1, ms / 90)
      g.input.move.x = 0
      g.input.move.z = Math.abs(err) > 0.7 ? 0 : 1
      if (!route.leaving && !outside) {
        if (pl.state === S.ground && dist < 1.1) g.input.jump = true
        if (pl.state === S.hang) {
          if (dist < (t.type === 'j' ? 0.34 : 0.45)) {
            if (t.leap && Math.abs(pl.along) < 9) {
              const n = out[i + 1]
              g.view.syncYaw(Math.atan2(n.x - pos.x, n.z - pos.z))
              g.input.jump = true
              i += 2
            } else if (t.last) g.input.drop = true
            else i++
          }
          // Stuck for long: give up this run.
          lost = i === before ? lost + ms : 0
          before = i
          if (lost > 12000) { g.send('respawn'); again(); wait = now + 2500 }
        }
      }
    } else g.input.move.z = 0
    requestAnimationFrame(tick)
  }
  tick()
})
const read = () => p.evaluate(() => {
  const s = __soak
  const f = s.frames.splice(0).sort((a, b) => a - b)
  const q = (k) => +(f[Math.floor((f.length - 1) * k)] ?? 0).toFixed(1)
  const P = __game.perf
  const pos = __game.player.position
  return { fps: +(1000 / (f.reduce((a, b) => a + b, 0) / f.length)).toFixed(0), p50: q(0.5), p95: q(0.95), p99: q(0.99), max: q(1), long: s.long, calls: P.calls, ktris: +(P.tris / 1000).toFixed(0), geos: P.geos, texs: P.texs, heap: +(performance.memory.usedJSHeapSize / 1048576).toFixed(0), level: `${__game.quality.level}x${__game.quality.dprScale.toFixed(1)}`, players: __game.others.size + 1, z: +pos.z.toFixed(0), deaths: s.catches, runs: s.runs, sound: __game.audio.debug().state, maxVoices: s.voices, peak: +s.peak.toFixed(2), clipped: s.clipped, tracks: Object.fromEntries(Object.entries(s.tracks).map(([k, v]) => [k, Math.round(v)])) }
})
const cdp = await p.createCDPSession()
const rows = []
for (let m = 1; m <= minutes; m++) {
  await sleep(60000)
  if (m === 2 || m === minutes) await cdp.send('HeapProfiler.collectGarbage')
  const r = await read()
  rows.push(r)
  console.log(`min ${m}`, JSON.stringify(r))
}
const first = rows[1] ?? rows[0]
const end = rows.at(-1)
const ok = end.heap < first.heap * 1.35 + 12 && end.geos < first.geos + 60 && end.clipped === 0 && p.errors.length === 0
console.log(ok ? 'soak passed' : 'soak FAILED', 'heap', first.heap, '->', end.heap, 'MB, errors', p.errors.length)
bots.forEach((o) => { clearInterval(o.timer); void o.room.leave() })
await b.close()
process.exit(ok ? 0 : 1)
