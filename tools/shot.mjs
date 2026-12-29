// Screenshots from fixed cameras, for comparing with Reference-Screenshots.
//   node tools/shot.mjs <outDir> name=x,y,z,yaw,pitch ... [--size=1920x991] [--mobile]
import puppeteer from 'puppeteer-core'
import { mkdirSync } from 'node:fs'
const args = process.argv.slice(2)
const opt = (k, d) => args.find((a) => a.startsWith(`--${k}=`))?.split('=')[1] ?? d
const out = args[0]
const shots = args.slice(1).filter((a) => !a.startsWith('--')).map((a) => a.split('='))
const [w, h] = opt('size', '1920x991').split('x').map(Number)
mkdirSync(out, { recursive: true })
const browser = await puppeteer.launch({ executablePath: process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] })
const page = await browser.newPage()
await page.setViewport({ width: w, height: h, isMobile: args.includes('--mobile'), hasTouch: args.includes('--mobile'), deviceScaleFactor: Number(opt('dpr', 1)) })
page.on('console', (m) => ['error', 'warn', 'info'].includes(m.type()) && !/vite/.test(m.text()) && console.log(`[${m.type()}]`, m.text()))
page.on('pageerror', (e) => console.log('[pageerror]', e.message))
await page.goto(`${opt('url', 'http://localhost:5173')}/?debug&shot`)
await page.waitForFunction('window.__game?.cam', { timeout: 60000 })
for (const [name, v] of shots) {
  const [x, y, z, yaw, pitch] = v.split(',').map(Number)
  await page.evaluate(async (c) => { __game.quality.auto = false; Object.assign(__game.cam, c, { on: true }); await __game.loadAround(c.z) }, { x, y, z, yaw, pitch })
  await new Promise((r) => setTimeout(r, 1800))
  await page.screenshot({ path: `${out}/${name}.jpg`, type: 'jpeg', quality: 82 })
  console.log(name, JSON.stringify(await page.evaluate(() => { const p = __game.perf; return { fps: +p.fps.toFixed(0), calls: p.calls, tris: p.tris, geos: p.geos, heap: +p.heap.toFixed(0) } })))
}
await browser.close()
