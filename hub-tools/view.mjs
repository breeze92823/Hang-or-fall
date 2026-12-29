// Pictures of the hall from fixed cameras: node hub-tools/view.mjs <outDir> [name ...]
import { launch } from '../tools/lib.mjs'
import { mkdirSync } from 'node:fs'
const out = process.argv[2]
const only = process.argv.slice(3)
mkdirSync(out, { recursive: true })
const SHOTS = {
  1: [4.5, 2.3, -5.5, Math.PI / 2 - 0.02, 0.16], 2: [1.6, 3.3, 9.6, Math.PI + 0.02, -0.12], 9: [0, 2.6, -2.5, 0, 0.13],
  10: [-4.6, 2.3, 1.5, -Math.PI / 2, 0.16], 11: [0, 2.6, 5.5, Math.PI, 0.1], 12: [-3, 2.2, 0.8, Math.PI / 2 + 0.1, 0.02], mon: [0, 4.6, 13, Math.PI, 0.18, 50], up: [4.3, 2.2, 13.6, Math.PI, 0.02], eq: [-4.3, 2.2, 13.6, Math.PI, 0.02],
}
const b = await launch()
const p = await b.newPage()
await p.setViewport({ width: 1920, height: 991 })
p.on('pageerror', (e) => console.log('[pageerror]', e.message, e.stack))
p.on('console', (m) => ['error', 'warn'].includes(m.type()) && console.log(m.text()))
await p.goto(`${process.env.GAME_URL ?? 'http://localhost:5180'}/src/hub/preview.html`)
await p.waitForFunction('window.ready', { timeout: 60000 })
for (const [n, s] of Object.entries(SHOTS)) {
  if (only.length && !only.includes(n)) continue
  console.log(n, JSON.stringify(await p.evaluate((a) => window.shot(...a), s)))
  await p.screenshot({ path: `${out}/${n}.jpg`, type: 'jpeg', quality: 80 })
}
await b.close()
