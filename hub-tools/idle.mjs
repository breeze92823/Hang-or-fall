// A hub page that just sits there: does anything take its graphics context away?
import { launch, open, sleep } from './lib.mjs'
const b = await launch()
const p = await open(b, { w: 640, h: 360 })
const t0 = Date.now()
for (let i = 0; i < 28; i++) { await sleep(1000); const ok = await p.evaluate(() => !!window.__hub && !__hub.renderer.getContext().isContextLost()).catch(() => false); if (!ok) { console.log('lost after', (Date.now() - t0) / 1000); break } }
console.log('idle done')
await b.close()
