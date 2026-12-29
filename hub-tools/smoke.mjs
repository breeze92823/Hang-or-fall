import { launch, open, sleep, go, PADS } from './lib.mjs'
const out = process.argv[2]
const b = await launch()
const p = await open(b, { w: 1920, h: 991 })
await sleep(1200)
const snap = (n) => p.screenshot({ path: `${out}/${n}.jpg`, type: 'jpeg', quality: 80 })
await snap('hub')
await p.evaluate(() => __hub.windows.open('upgrades')); await sleep(600); await snap('upgrades')
await p.evaluate(() => { __hub.windows.close(); __hub.windows.open('equipment') }); await sleep(600); await snap('equipment')
await p.evaluate(() => __hub.windows.close()); await sleep(300)
await go(p, 6, 0); await go(p, ...PADS.d); await sleep(700); await snap('create')
console.log(JSON.stringify(await p.evaluate(() => ({ perf: __hub.perf, mine: __hub.mine, q: __hub.quality.level }))), p.errors.length)
await b.close()
