// Helpers for the hub's browser tests. Needs `npm run dev` (HUB_URL, default :5180) and a hub
// server in development mode (HUB_SERVER, default :2580).
import { launch as chrome } from '../tools/lib.mjs'
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
export const URL_ = process.env.HUB_URL ?? 'http://localhost:5180'
export const SERVER = process.env.HUB_SERVER ?? 'ws://localhost:2580'
export const launch = chrome
const rid = () => Math.random().toString(36).slice(2, 10).padEnd(8, '0')
export const player = () => `t${rid()}`
export async function open(b, { w = 1280, h = 720, mobile = false, dpr = 1, id = player(), query = '', wait = true, touch = mobile } = {}) {
  const ctx = await b.createBrowserContext()
  const p = await ctx.newPage()
  await p.setViewport({ width: w, height: h, isMobile: mobile, hasTouch: touch, deviceScaleFactor: dpr })
  p.id = id
  p.errors = []
  p.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) { p.errors.push(m.text()); console.log('  [console]', m.text().slice(0, 300)) } })
  p.on('pageerror', (e) => { p.errors.push(e.message); console.log('  [pageerror]', e.message, e.stack?.split('\n').slice(1, 3).join(' ')) })
  await p.evaluateOnNewDocument(() => addEventListener('webglcontextlost', (e) => console.log('CONTEXT LOST', e.statusMessage, document.querySelectorAll('canvas').length), true))
  p.on('console', (m) => /CONTEXT LOST/.test(m.text()) && console.log('  ', m.text()))
  await p.goto(`${URL_}/?hub&server=${SERVER}&player=${id}${query ? `&${query}` : ''}`)
  if (wait) await p.waitForFunction("window.__hub?.net.status === 'online' && __hub.store.ready", { timeout: 45000 })
  return p
}
// Walks (in server-sized steps) to a place.
export const go = (p, x, z) => p.evaluate(async ([x, z]) => {
  const q = __hub.player.p
  for (let i = 0; i < 400; i++) {
    const dx = x - q.x, dz = z - q.z, d = Math.hypot(dx, dz)
    if (d < 0.05) break
    const s = Math.min(d, 0.45)
    q.x += (dx / d) * s; q.z += (dz / d) * s; q.vx = q.vz = 0
    await new Promise((r) => setTimeout(r, 50))
  }
  await new Promise((r) => setTimeout(r, 160))
}, [x, z])
export const PADS = { solo: [-7.6, -12], a: [-7.6, 0], b: [-7.6, 12], c: [7.6, -12], d: [7.6, 0], e: [7.6, 12] }
