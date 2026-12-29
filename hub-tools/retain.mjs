// Finds what keeps an old hub alive: visits twice, takes a heap snapshot, prints the shortest path
// from the roots to every instance of the given class names.
import { launch, open, sleep } from './lib.mjs'
const names = process.argv.slice(2)
const b = await launch()
const p = await open(b, { w: 640, h: 360, query: 'game=stub' })
for (let i = 0; i < 2; i++) {
  await p.evaluate(() => { __hub.leave({ run: { map: 'pillars', stage: 1, mode: 'standard', difficulty: 'easy', monsters: 1 }, address: 'x' }) })
  await p.waitForFunction(() => window.__stub, { timeout: 15000 })
  await p.evaluate(() => document.querySelector('[data-r="caught"]').click())
  await p.waitForFunction(() => window.__hub?.net.status === 'online', { timeout: 15000 })
}
await sleep(1500)
const c = await p.createCDPSession()
const parts = []
c.on('HeapProfiler.addHeapSnapshotChunk', (e) => parts.push(e.chunk))
await c.send('HeapProfiler.collectGarbage')
await c.send('HeapProfiler.takeHeapSnapshot', { reportProgress: false })
const s = JSON.parse(parts.join(''))
await b.close()
const { node_fields: nf, edge_fields: ef, node_types: nt, edge_types: et } = s.snapshot.meta
const N = nf.length, E = ef.length, n = s.nodes, e = s.edges
const [ty, nm, , , ec] = ['type', 'name', 'id', 'self_size', 'edge_count'].map((k) => nf.indexOf(k))
const count = n.length / N
const first = new Uint32Array(count + 1)
for (let i = 0, k = 0; i < count; i++) { first[i] = k; k += n[i * N + ec]; first[i + 1] = k }
const from = new Int32Array(count).fill(-1), via = new Int32Array(count)
let q = [0]; from[0] = 0
while (q.length) { const next = []; for (const i of q) for (let k = first[i]; k < first[i + 1]; k++) { const t = et[0][e[k * E]]; if (t === 'weak') continue; const to = e[k * E + 2] / N; if (from[to] < 0) { from[to] = i; via[to] = k; next.push(to) } } q = next }
const label = (i) => `${s.strings[n[i * N + nm]].slice(0, 50)}`
// The biggest single things alive and who holds them.
const self = nf.indexOf('self_size')
const big = []
for (let i = 0; i < count; i++) if (from[i] >= 0 && n[i * N + self] > 400000) big.push(i)
big.sort((x, y) => n[y * N + self] - n[x * N + self])
for (const h of big.slice(0, 10)) { const path = []; for (let i = h; i; i = from[i]) { const k = via[i]; const t = et[0][e[k * E]]; path.push(`${label(i)}<-[${t === 'element' || t === 'hidden' ? e[k * E + 1] : s.strings[e[k * E + 1]].slice(0, 30)}]`) } console.log((n[h * N + self] / 1e6).toFixed(2), path.slice(0, 13).join(' ')) }
for (const want of names) {
  const hits = []
  for (let i = 0; i < count; i++) if (s.strings[n[i * N + nm]] === want && nt[0][n[i * N + ty]] === 'object' && from[i] >= 0) hits.push(i)
  console.log(`${want}: ${hits.length}`)
  for (const h of hits.slice(0, 4)) { const path = []; for (let i = h; i; i = from[i]) { const k = via[i]; const t = et[0][e[k * E]]; path.push(`${label(i)}<-[${t === 'element' || t === 'hidden' ? e[k * E + 1] : s.strings[e[k * E + 1]].slice(0, 30)}]`) } console.log('  ', path.slice(0, 16).join(' ')) }
}
