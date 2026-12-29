// Pictures of the hub and its windows at one screen size:
//   node hub-tools/shots.mjs <outDir> <desktop,portrait,small,landscape,tablet> [window ...]
import { launch, open, sleep, go, PADS } from './lib.mjs'
import { mkdirSync } from 'node:fs'
const [out, sizes, ...only] = process.argv.slice(2)
const S = { desktop: { w: 1920, h: 991 }, portrait: { w: 390, h: 844, mobile: true, dpr: 2 }, small: { w: 360, h: 640, mobile: true, dpr: 2 }, landscape: { w: 844, h: 390, mobile: true, dpr: 2 }, tablet: { w: 820, h: 1180, mobile: true, dpr: 1 } }
mkdirSync(out, { recursive: true })
const b = await launch()
for (const size of sizes.split(',')) {
const p = await open(b, S[size])
await p.evaluate(() => { __hub.quality.choose('High'); __hub.net.send('dev', { coins: 700 }) })
await sleep(900)
const snap = (n) => p.screenshot({ path: `${out}/${size}-${n}.jpg`, type: 'jpeg', quality: 78 })
const want = (n) => !only.length || only.includes(n)
if (want('hud')) await snap('hud')
for (const id of ['upgrades', 'equipment', 'inventory', 'shop', 'cash', 'gift', 'season', 'stats', 'settings', 'friends', 'coins']) {
  if (!want(id)) continue
  await p.evaluate((i) => __hub.windows.open(i), id)
  await sleep(330)
  await snap(id)
  // Nothing may stick out of the window or the screen sideways.
  const bad = await p.evaluate(() => { const w = document.querySelector('.win').getBoundingClientRect(); return [...document.querySelectorAll('.win .card, .win .btn, .win h3, .win .t')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.right > Math.min(w.right + 30, innerWidth + 1) || r.left < Math.max(w.left - 30, -1)) }).map((e) => e.textContent.slice(0, 30)) })
  if (bad.length) console.log(size, id, 'sticks out:', bad.slice(0, 5).join(' | '))
}
await p.evaluate(() => __hub.windows.close())
if (want('create') || want('waiting')) {
  await go(p, 6, 0); await go(p, ...PADS.d); await sleep(600); if (want('create')) await snap('create')
  const r = await p.evaluate(() => { const q = (s) => { const e = document.querySelector(s); const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth }; const small = [...document.querySelectorAll('.cp button')].map((e) => e.getBoundingClientRect()).filter((r) => r.height < 43 || r.width < 43).length; return { create: q('[data-create]'), x: q('[data-x]'), timer: q('.auto'), small, scrolls: document.querySelector('.cpb').style.overflowY } })
  console.log(size, 'create party', JSON.stringify(r))
  if (want('waiting')) { await p.evaluate(() => document.querySelector('[data-create]').click()); await sleep(700); await snap('waiting') }
}
console.log(size, 'errors', p.errors.length)
await p.browserContext().close()
}
await b.close()
