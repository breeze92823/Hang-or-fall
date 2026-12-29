// The HUD must never cover the joystick, the jump button or itself, at any screen size, and the
// middle of the screen stays free: node hub-tools/overlap.mjs
import { launch, open, go, sleep, PADS } from './lib.mjs'
const b = await launch()
const p = await open(b, { w: 390, h: 844, mobile: true })
await p.evaluate(() => __hub.quality.choose('Low'))
let bad = 0
const sizes = [[320, 568], [360, 640], [390, 844], [430, 932], [568, 320], [667, 375], [844, 390], [932, 430], [820, 1180], [1180, 820]]
const look = async (state) => {
  for (const [w, h] of sizes) {
    await p.setViewport({ width: w, height: h, isMobile: true, hasTouch: true, deviceScaleFactor: 1 })
    await sleep(350)
    const r = await p.evaluate(() => {
      const q = ['.joy', '.jump', '.tile', '.invite', '.purse', '.party'].flatMap((s) => [...document.querySelectorAll(s)].map((e) => [s === '.tile' ? e.dataset.open : s, e.getBoundingClientRect()])).filter(([, x]) => x.width)
      const out = []
      for (let i = 0; i < q.length; i++) {
        const [n, a] = q[i]
        if (a.left < -1 || a.right > innerWidth + 1 || a.top < -1 || a.bottom > innerHeight + 1) out.push(`${n} leaves the screen`)
        if (!/joy/.test(n) && Math.min(a.width, a.height) < 43.5) out.push(`${n} small ${a.width.toFixed(0)}x${a.height.toFixed(0)}`)
        for (let k = i + 1; k < q.length; k++) { const [m, c] = q[k]; const x = Math.min(a.right, c.right) - Math.max(a.left, c.left); const y = Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top); if (x > 1 && y > 1) out.push(`${n} x ${m}`) }
        const cx = innerWidth / 2, cy = innerHeight / 2
        if (a.left < cx + innerWidth * 0.14 && a.right > cx - innerWidth * 0.14 && a.top < cy + innerHeight * 0.1 && a.bottom > cy - innerHeight * 0.1) out.push(`${n} in the middle`)
      }
      return out
    })
    if (r.length) bad++
    console.log(`${r.length ? 'FAIL' : 'ok  '} ${state} ${w}x${h} ${r.join(', ')}`)
  }
}
await look('hub')
await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true })
await go(p, 6, 0); await go(p, ...PADS.d)
await p.evaluate(() => document.querySelector('[data-create]').click()); await sleep(500)
await look('in a party')
await b.close()
process.exit(bad ? 1 : 0)
