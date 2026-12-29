// `npm run check:maze -- [stages...] [--sketch]`: every hall, every difficulty, against the rules in
// check.mjs, and whether the stages really get harder. Fails (exit 1) when something is wrong.
import { STAGES, loadStage } from '../src/shared/stages.js'
import { examine, sketch } from './check.mjs'
const args = process.argv.slice(2)
const only = args.filter((a) => /^\d+$/.test(a)).map(Number)
const mmss = (t) => `${Math.floor(t / 60)}:${String(Math.round(t % 60)).padStart(2, '0')}`
let bad = 0
let total = 0
let before = 0
for (const s of STAGES) {
  if (only.length && !only.includes(s.n)) continue
  const maze = await loadStage(s.n)
  const r = Object.fromEntries(['easy', 'normal', 'hard'].map((d) => [d, examine(maze, d, { monsters: s.monsters })]))
  const problems = Object.entries(r).flatMap(([d, q]) => q.problems.map((p) => `${d}: ${p}`))
  if (!problems.length && !(r.easy.first < r.normal.first && r.normal.first < r.hard.first)) problems.push('harder is not harder')
  if (s.expert !== r.easy.expert || Math.abs(s.first - r.easy.first) > 1) problems.push(`stages/index.js is out of date (${r.easy.expert}, ${r.easy.first})`)
  // Over a world the first-time estimate must rise.
  if (s.step === 1) { if (before > s.first) problems.push('easier than the start of the world before'); before = s.first }
  bad += problems.length
  total += r.easy.first
  const e = r.easy
  console.log(`${problems.length ? 'FAIL' : 'ok  '} ${s.code} ${s.title.padEnd(20)} rows ${maze.rows}, ${e.metres?.toFixed(0)} m, ${e.jumps} jumps, widest ${e.worst?.toFixed(2)} | expert ${mmss(e.expert)}, first ${mmss(e.first)} (normal ${mmss(r.normal.first)}, hard ${mmss(r.hard.first)}), ${e.falls?.toFixed(1)} falls`)
  for (const p of problems) console.log(`       ${p}`)
  if (args.includes('--sketch')) console.log(sketch(e.net, maze))
}
console.log(`\nall first clears on Easy: ${(total / 3600).toFixed(1)} hours (estimate)${bad ? `\n${bad} PROBLEMS` : ''}`)
process.exit(bad ? 1 : 0)
