// Pictures of the stage picker, the boards and the stats window: node hub-tools/stages.mjs <dir>
import { launch, open, go, sleep, PADS } from './lib.mjs'
const out = process.argv[2]
const b = await launch()
for (const [name, o] of [['desk', { w: 1280, h: 720 }], ['ls', { w: 740, h: 360, mobile: true, dpr: 2 }], ['pt', { w: 360, h: 740, mobile: true, dpr: 2 }]]) {
  const p = await open(b, o)
  await p.evaluate(() => __hub.quality.choose('Low'))
  await p.evaluate(() => __hub.net.send('dev', { result: { result: 'escaped', stage: 1, stars: 5, mode: 'standard', difficulty: 'easy', monsters: 1, ms: 170000 } }))
  await sleep(700)
  await p.evaluate(() => __hub.windows.close())
  if (name === 'desk') { await go(p, 0, -8); await sleep(900); await p.screenshot({ path: `${out}/boards.jpg`, type: 'jpeg', quality: 80 }) }
  await p.evaluate(() => __hub.windows.open('stats')); await sleep(400)
  await p.screenshot({ path: `${out}/stats-${name}.jpg`, type: 'jpeg', quality: 80 })
  await p.evaluate(() => __hub.windows.close())
  await go(p, 4, 0); await go(p, ...PADS.d); await sleep(500)
  await p.screenshot({ path: `${out}/pick-${name}.jpg`, type: 'jpeg', quality: 80 })
  for (const n of [4, 9, 1]) {
    // World 5, the tower, and back; a finale in Hyper.
    await p.evaluate((n) => { const go = (d) => document.querySelector(`[data-world="${d}"]`)?.click(); for (let i = 0; i < 9; i++) go(-1); for (let i = 1; i < n; i++) go(1) }, n)
    await sleep(250)
    await p.screenshot({ path: `${out}/pick-${name}-${n}.jpg`, type: 'jpeg', quality: 80 })
  }
  await p.evaluate(() => { __hub.net.send('cancel') }); await sleep(300)
  await p.evaluate(() => __hub.windows.open('style')); await sleep(400)
  await p.screenshot({ path: `${out}/style-${name}.jpg`, type: 'jpeg', quality: 80 })
  await p.evaluate(() => __hub.windows.close())
  await go(p, 3, 0); await sleep(200); await go(p, ...PADS.d); await sleep(400)
  const small = await p.evaluate(() => [...document.querySelectorAll('.cp button')].map((e) => { const r = e.getBoundingClientRect(); return [e.ariaLabel || e.textContent.trim(), Math.round(r.width), Math.round(r.height), r.bottom > innerHeight || r.right > innerWidth] }).filter((q) => q[1] < 44 || q[2] < 44 || q[3]))
  console.log(name, 'too small or off screen:', JSON.stringify(small), 'errors', p.errors.length)
  await p.browserContext().close()
}
await b.close()
