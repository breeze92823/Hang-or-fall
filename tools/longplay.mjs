// A very long evening: one player, one page, one server room, every stage one after the other
// (clear, results, vote, next hall), `laps` times. More hall changes than 20 hours of real play.
// Watches memory, GPU objects and errors. Needs the servers of hub-tools/lib.mjs with HOF_TEST=1.
//   node tools/longplay.mjs [laps, default 2] [first stage to stop at]
import { launch, open, go, sleep } from '../hub-tools/lib.mjs'
const laps = Number(process.argv[2] ?? 2)
const upTo = Number(process.argv[3] ?? 48)
const b = await launch(['--js-flags=--expose-gc'])
const p = await open(b, { w: 640, h: 360 })
await p.evaluate(() => __hub.quality.choose('Low'))
await go(p, -4, -12); await go(p, -7.6, -12)
await p.waitForFunction("window.__game?.net?.status === 'online' && __game.run.hub", { timeout: 40000 })
const cdp = await p.createCDPSession()
const rows = []
let bad = 0
for (let k = 0; k < laps * upTo; k++) {
  const r = await p.evaluate(async () => {
    const g = __game
    const wait = async (fn, ms = 9000) => { const t = performance.now(); while (!fn()) { if (performance.now() - t > ms) return false; await new Promise((r) => setTimeout(r, 25)) } return true }
    const state = () => g.net.room.state
    const n = state().stage
    const fail = (why) => ({ n, why, note: document.querySelector('.notes')?.innerText, window: document.querySelector('.window')?.innerText, z: g.player.position.z, state: g.player.state, black: !!document.querySelector('.black.on'), loaded: [...g.loaded].map(([k, c]) => `${k}:${c.ready}`).join(), title: g.layout.maze.title, floor: state().players.get(g.net.id).toJSON() })
    if (!(await wait(() => !document.querySelector('.black.on') && g.player.state === g.ST.ground && g.player.position.z > 0 && g.loaded.get('hall')?.ready))) return fail('did not start')
    const { line } = g.layout.finish
    await g.loadAround(line)
    g.send('test', { place: [0, 0, line + 0.5], st: g.ST.ground })
    await new Promise((r) => setTimeout(r, 70))
    g.control.teleport({ x: 0, y: 0, z: line + 0.5 }, 0, { look: false })
    await new Promise((r) => setTimeout(r, 90))
    g.view.syncYaw(-Math.PI)
    g.input.move.z = 1
    const done = await wait(() => document.querySelector('.window.done'), 5000)
    g.input.move.z = 0
    if (!done) return fail('no results')
    const next = document.querySelector('.window .next') ?? document.querySelector('.window .ok')
    const stars = document.querySelectorAll('.stars3 .on').length
    next.click()
    if (!(await wait(() => state().stage !== n || !document.querySelector('.window')))) return fail('stayed')
    return { n, to: state().stage, stars, monsters: g.monsters.length }
  })
  if (r.why || r.stars !== 3) { bad++; console.log('FAIL', JSON.stringify(r)); if (bad > 3) break }
  // Last stage: back to the first one, as a player would through the hub's picker.
  if (r.n >= upTo && k + 1 < laps * upTo) await p.evaluate(() => __game.send('test', { stage: 1 }))
  if (k % 12 === 11 || k === 2) {
    await sleep(400)
    await cdp.send('HeapProfiler.collectGarbage')
    const m = await p.evaluate(() => ({ heap: Math.round(performance.memory.usedJSHeapSize / 1048576), geos: __game.renderer.info.memory.geometries, tex: __game.renderer.info.memory.textures, colliders: __game.colliders(), nodes: document.querySelectorAll('*').length, objects: __game.scene.children.length }))
    rows.push(m)
    console.log(`${k + 1} halls`, JSON.stringify(m))
  }
}
const [a, z] = [rows[1] ?? rows[0], rows.at(-1)]
const ok = (name, v, x) => { if (!v) bad++; console.log(`${v ? 'ok  ' : 'FAIL'} ${name}`, v ? '' : JSON.stringify(x)) }
ok('memory does not grow', z.heap <= a.heap + 12, rows)
ok('GPU objects do not pile up', z.geos <= Math.max(...rows.slice(0, 5).map((r) => r.geos)) + 25 && z.tex <= a.tex + 3, rows)
ok('page and scene stay the same size', z.nodes <= a.nodes + 15 && z.objects <= a.objects + 6, rows)
ok('no errors', !p.errors.length, p.errors.slice(0, 4))
const save = await p.evaluate(() => __game.run.coins)
console.log(`coins at the end: ${save}`)
await b.close()
console.log(bad ? `${bad} FAILED` : 'long play passed')
process.exit(bad ? 1 : 0)
