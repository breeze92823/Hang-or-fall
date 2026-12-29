// Generates the halls: `npm run gen:stages -- [stages...]` (without numbers: all but the first two).
// For every stage it tries many seeds, keeps the halls that pass every rule in check.mjs and takes
// the one whose first-time estimate is nearest to the target. Writes src/shared/stages/NN.js and
// stages/index.js. Deterministic. Stages 1 and 2 are the original halls and stay as they are.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { fileURLToPath } from 'node:url'
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'
import { examine } from './check.mjs'
import { attempt } from './maze.mjs'

// --- The 48 stages --------------------------------------------------------------------------------
// [title, tip]. Six per world, the last one is the finale.
const NAMES = [
  ['PILLAR HALL', ''], ['THE DEEP HALL', ''], ['CROOKED ROWS', 'The pillars moved. So must you.'], ['LONG WAY ROUND', 'The straight way is never the way.'], ['NARROW NERVES', 'Fewer arrows. Trust your eyes.'], ['THE PILLAR GATE', 'Everything you learned, in one hall.'],
  ['RUST WORKS', 'Red pipes break. Do not rest on them.'], ['FLAKING LINES', 'Hear it creak? Move on.'], ['BRITTLE BRIDGE', 'Plan the next grip before this one.'], ['SCRAP LOFT', 'What broke comes back. Wait for it.'], ['CORRODED CROSSING', 'One at a time on the red ones.'], ['THE RUST HEART', 'Nothing here holds for long.'],
  ['STEAM PLANT', 'Wait for the hiss to end, then go.'], ['PRESSURE LINES', 'White clouds burn your grip away.'], ['WHISTLING HALL', 'Count between the blasts.'], ['BOILER ROW', 'Rust and steam. Do not stop on red.'], ['VENT MAZE', 'A quiet vent is not a dead one.'], ['THE GREAT BOILER', 'Read the rhythm.'],
  ['FLOODED CISTERN', 'Water below: you are slow, and it hears every splash.'], ['DRIP GALLERY', 'Do not fall. Really.'], ['SUNKEN ROWS', 'They hunt better in the wet.'], ['OVERFLOW', 'Steam above, water below.'], ['UNDERTOW', 'A long way back to the ladder.'], ['THE DROWNED HALL', 'Stay dry.'],
  ['COLD STORAGE', 'Ice: keep moving or your hands slip.'], ['FROSTED PIPES', 'You slide before you stop.'], ['WHITE BREATH', 'Never rest on blue.'], ['FREEZER MAZE', 'Decide first, then climb on.'], ['BLACK ICE', 'Ice and rust. Keep going.'], ['THE ICE VAULT', 'Cold hands, clear head.'],
  ['BLACKOUT WING', 'The lamps are dead. Listen.'], ['LAST LAMP', 'Your own light reaches nine metres.'], ['HOLLOW DARK', 'Hear the claws? Stay up.'], ['SHUTTERED HALL', 'Steam glows before it blows.'], ['NO ARROWS', 'Nobody painted the way here.'], ['THE LONG NIGHT', 'Remember where you came from.'],
  ['MACHINE HALL', 'Some pipes travel. Wait, then jump.'], ['SHUTTLE LINES', 'Ride it to the other side.'], ['MOVING PARTS', 'Jump when it comes to you.'], ['ASSEMBLY', 'Ice, steam and moving steel.'], ['OUT OF STEP', 'Every one has its own rhythm.'], ['THE GREAT MACHINE', 'Become a part of it.'],
  ['THE NEST', 'This is where they sleep.'], ['BONE GALLERY', 'Everything at once.'], ['BROOD HALL', 'There are always three.'], ['DEVOURER WAY', 'Do not look down.'], ['LAST PIPES', 'Nearly out.'], ['THE WAY OUT', 'Hang on. Do not fall.'],
]
const lerp = (a, b, t) => a + (b - a) * t
const round = (v, k = 100) => Math.round(v * k) / k
const PILLARS = ['grid', 'stagger', 'grid', 'wide', 'stagger', 'sparse', 'wide', 'stagger']
// Dangers per stage on the main route: [rust, steam, ice, movers] for step 1..6 of a world.
const DANGERS = [
  () => [0, 0, 0, 0],
  (k) => [4 + k, 0, 0, 0],
  (k) => [k > 2 ? 2 + (k >> 1) : 0, 4 + k, 0, 0],
  (k) => [k % 2 ? 4 : 2, k > 1 ? 2 + (k >> 1) : 0, 0, 0],
  (k) => [k > 2 ? 3 : 0, k === 3 || k > 4 ? 3 : 0, 6 + k * 2, 0],
  (k) => [2 + (k >> 1), k > 1 ? 3 + (k >> 1) : 2, k > 2 ? 4 : 0, 0],
  (k) => [k > 1 ? 3 : 0, k > 1 ? 3 : 0, k > 2 ? 4 : 0, 2 + (k >> 1)],
  (k) => [4 + (k >> 1), 5 + (k >> 1), 6 + (k >> 1), 3 + (k > 2 ? 1 : 0)],
]
const FLOODED = [3, 7] // worlds with water on the floor
export function specOf(n) {
  const world = Math.floor((n - 1) / 6)
  const k = (n - 1) % 6 // 0..5
  const t = (n - 1) / 47
  const finale = k === 5
  const blind = n === 35 // the hall without arrows is shorter
  const rows = blind ? 15 : 17 + Math.round(t * 4) + (finale ? 2 : k === 2 ? 0 : k > 2 ? 1 : 0) - (world === 5 || n === 42 || n === 46 || n === 47 ? 1 : 0)
  const [rust, steam, ice, movers] = DANGERS[world](k)
  const len = Math.round(rows * (4.55 + t * 0.35))
  return {
    n, title: NAMES[n - 1][0], tip: NAMES[n - 1][1], rows, seed: 1000 * n + 100000, route: [len - 4, len + 7],
    straight: round(lerp(0.44, 0.34, t)), loops: world < 5 && !finale ? 2 : 1, gaps: Math.round(lerp(10, 15, t)) - movers, branchGaps: Math.round(lerp(8, 13, t)),
    gap: [round(lerp(2.55, 2.75, t)), round(lerp(2.85, 3.08, t))], levelChance: round(lerp(0.45, 0.7, t)), arrows: blind ? 0 : world === 5 ? 0.62 : round(lerp(0.9, 0.52, t)), prune: blind ? 0.42 : round(lerp(0.3, 0.24, t)), entries: n < 13 ? 4 : 3,
    pillars: PILLARS[world], rust, steam, ice, movers,
    monsters: world === 0 ? (finale ? 2 : 1) : world < 4 ? 2 : world < 6 ? (k > 2 ? 3 : 2) : 3,
    climb: round(lerp(1, 0.6, t)), flood: FLOODED.includes(world) && (world === 3 || k > 1),
    target: Math.round(lerp(780, 1290, ((world * 6 + k * 0.8) / 47)) + (finale ? 90 : 0)), // s, first clear on Easy
  }
}

// --- One stage: search -------------------------------------------------------------------------------
function search(spec) {
  const found = []
  let tried = 0
  const why = new Map()
  for (; tried < 60000 && found.length < 26; tried++) {
    const m = attempt(spec, spec.seed + tried)
    if (!m) continue
    if ((m.rust?.length ?? 0) < spec.rust || (m.steam?.length ?? 0) < spec.steam || (m.ice?.length ?? 0) < spec.ice) continue
    const q = examine(m, 'hard', { quick: true, monsters: spec.monsters })
    if (q.problems.length) { why.set(q.problems[0].replace(/[\d.]+/g, '#'), (why.get(q.problems[0].replace(/[\d.]+/g, '#')) ?? 0) + 1); continue }
    const e = examine(m, 'easy', { quick: true, monsters: spec.monsters })
    if (e.problems.length) continue
    // Winding routes that cross the hall look and play best.
    const xs = m.route.map((id) => m.nodes[id][0])
    let sweep = 0
    for (let k = 1; k < xs.length; k++) sweep += Math.abs(xs[k] - xs[k - 1])
    found.push({ m, score: -Math.abs(e.first - spec.target) / 12 + sweep / 14 })
  }
  found.sort((a, b) => b.score - a.score)
  // The best few again, measured properly.
  let best = null
  for (const { m, score } of found.slice(0, 9)) {
    const r = ['easy', 'normal', 'hard'].map((d) => examine(m, d, { monsters: spec.monsters }))
    if (r.some((q) => q.problems.length) || !(r[0].first < r[1].first && r[1].first < r[2].first)) continue
    const off = Math.abs(r[0].first - spec.target) - score
    if (!best || off < best.off) best = { off, m, first: r[0].first }
  }
  if (best) return { maze: { ...best.m, ...(spec.flood && { flood: true }), climb: spec.climb }, info: { first: best.first }, tried, good: found.length }
  return { fail: `no hall for stage ${spec.n} after ${tried} seeds: ${JSON.stringify([...why])}` }
}

if (!isMainThread) parentPort.on('message', (n) => parentPort.postMessage({ n, ...search(specOf(n)) }))
else if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dir = new URL('../src/shared/stages/', import.meta.url)
  const file = (n) => new URL(`${String(n).padStart(2, '0')}.js`, dir)
  const upTo = Number(process.argv.find((a) => a.startsWith('--upto='))?.slice(7)) || 48
  const asked = process.argv.slice(2).filter((a) => /^\d+$/.test(a)).map(Number)
  const queue = asked.length ? asked : Array.from({ length: upTo - 2 }, (_, i) => i + 3)
  let bad = 0
  await Promise.all(Array.from({ length: Math.min(queue.length, Math.max(1, availableParallelism() - 3)) }, () => new Promise((done) => {
    const w = new Worker(new URL(import.meta.url), { workerData: null })
    const next = () => { const n = queue.shift(); if (n === undefined) { void w.terminate(); return done() } w.postMessage(n) }
    w.on('message', (r) => {
      if (r.fail) { bad++; console.log(`FAIL ${r.fail}`) } else {
        writeFileSync(file(r.n), `// Generated by tools/gen-stages.mjs. Format: see tools/maze.mjs.\nexport default {\n${Object.entries(r.maze).map(([k, v]) => `  ${k}: ${JSON.stringify(v)},`).join('\n')}\n}\n`)
        console.log(`stage ${r.n}: seed ${r.maze.seed}, first ${Math.round(r.info.first / 6) / 10} min (target ${Math.round(specOf(r.n).target / 6) / 10}), ${r.good} good of ${r.tried} tried`)
      }
      next()
    })
    w.on('error', (e) => { bad++; console.log(e); done() })
    next()
  })))
  // The list for the hub and the server, measured again from the files.
  const { default: load } = await import('./stage-files.mjs')
  const rows = []
  for (const n of readdirSync(dir).map((f) => parseInt(f, 10)).filter(Boolean).sort((a, b) => a - b)) {
    const m = await load(n)
    const s = specOf(n)
    const e = examine(m, 'easy', { monsters: s.monsters })
    rows.push(`  { title: ${JSON.stringify(m.title)}, expert: ${e.expert}, first: ${e.first}, monsters: ${s.monsters} },`)
  }
  writeFileSync(new URL('index.js', dir), `// Generated by tools/gen-stages.mjs: what the hub and the server need to know about every stage\n// without loading its hall. \`expert\` and \`first\` are estimated seconds; \`monsters\` = at least so many.\nexport default [\n${rows.join('\n')}\n]\n`)
  process.exit(bad ? 1 : 0)
}
void readFileSync, workerData
