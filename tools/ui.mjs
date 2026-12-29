// Interface check at every screen size: `node tools/ui.mjs [outDir]`. Fails when something
// overlaps, leaves the screen, sits under Bloxity's toolbar or chat, or is too small to tap.
import { mkdirSync } from 'node:fs'
import { launch, open, sleep } from './lib.mjs'
const out = process.argv[2]
if (out) mkdirSync(out, { recursive: true })
const SIZES = [['phone-small', 360, 640, true], ['phone', 390, 844, true], ['phone-land', 740, 360, true], ['phone-land-big', 844, 390, true], ['tablet', 768, 1024, true], ['tablet-land', 1024, 768, true], ['laptop', 1280, 720, false], ['desktop', 1920, 1080, false]]
const b = await launch()
let bad = 0
for (const [name, w, h, mobile] of SIZES) {
  if (process.env.ONLY && !name.includes(process.env.ONLY)) continue
  const p = await open(b, { w, h, mobile, quiet: true })
  await p.evaluate(() => { __game.quality.auto = false; __game.setQuality('Low') })
  const problems = []
  const check = async (screen) => {
    const r = await p.evaluate(() => {
      const areas = []
      let off = null
      off = __game.bloxity.onReservedAreas((a) => { areas.length = 0; areas.push(...a) })
      off?.()
      const vis = (e) => { const s = getComputedStyle(e); const r = e.getBoundingClientRect(); return !e.closest('[hidden]') && s.display !== 'none' && s.visibility !== 'hidden' && +s.opacity > 0.1 && r.width > 0 && r.height > 0 }
      const pick = (sel) => [...document.querySelectorAll(sel)].filter(vis).map((e) => { const r = e.getBoundingClientRect(); return { sel: `${sel}${e.textContent ? ` "${e.textContent.trim().slice(0, 16)}"` : ''}`, l: r.left, t: r.top, r: r.right, b: r.bottom } })
      const modal = !!document.querySelector('.window:not([hidden])')
      const hud = modal ? pick('.card') : ['.timer', '.coins', '.ability', '.slot', '.tool', '.light', '.hub-exit', '.hint', '.prompt', '.touch-btn', '.joy-base'].flatMap(pick)
      const taps = modal ? pick('.card button') : [...pick('.ability'), ...pick('.tool'), ...pick('.hub-exit .ask'), ...pick('.touch-btn')]
      return { hud, taps, areas, w: innerWidth, h: innerHeight, modal, sw: document.documentElement.scrollWidth }
    })
    const hit = (a, c, m = 1) => a.l < c.r - m && c.l < a.r - m && a.t < c.b - m && c.t < a.b - m
    r.hud.forEach((a, i) => {
      if (a.l < -1 || a.t < -1 || a.r > r.w + 1 || a.b > r.h + 1) problems.push(`${screen}: ${a.sel} leaves the screen`)
      if (!r.modal) for (const c of r.areas) if (hit(a, { l: c.left, t: c.top, r: c.left + c.width, b: c.top + c.height })) problems.push(`${screen}: ${a.sel} under Bloxity's ${c.id}`)
      for (const c of r.hud.slice(i + 1)) if (hit(a, c)) problems.push(`${screen}: ${a.sel} overlaps ${c.sel}`)
      // The middle belongs to the game.
      if (!r.modal && !/hint|prompt/.test(a.sel) && hit(a, { l: r.w * 0.4, r: r.w * 0.6, t: r.h * 0.35, b: r.h * 0.6 })) problems.push(`${screen}: ${a.sel} covers the centre`)
    })
    for (const t of r.taps) if (t.r - t.l < 43.5 || t.b - t.t < 43.5) problems.push(`${screen}: ${t.sel} is ${(t.r - t.l).toFixed(0)}x${(t.b - t.t).toFixed(0)}, smaller than 44`)
    if (r.sw > r.w) problems.push(`${screen}: page is wider than the screen`)
    if (out) await p.screenshot({ path: `${out}/${name}-${screen}.jpg`, type: 'jpeg', quality: 80 })
  }
  await sleep(1900)
  await check('room')
  await p.evaluate(async () => { const g = __game; await g.teleport(0, 0, -14); g.send('test', { place: [0, 0, -14], coins: 123456 }) })
  await sleep(700)
  await check('hall')
  // A run from the hub: four tools, the lights and the exit button.
  await p.evaluate(async () => {
    __game.hud.setTools([['pebbles', 3], ['bottles', 12], ['horn', 0], ['rope', 0]].map(([id, uses]) => ({ id, uses })))
    __game.hud.setLight(3)
    if (!document.querySelector('.hub-exit')) (await import('/src/hub/exit.js')).mountExit()
  })
  await sleep(300)
  await check('tools')
  await p.evaluate(() => { __game.hud.setLight(0); document.querySelector('.hub-exit').remove(); __game.hud.setTeam(true); __game.hud.finished({ info: { code: '8-5', par: 1290 }, ms: 754321, stars: 5, had: 1, gained: 231, best: true, next: { n: 48, ok: true, need: 0 }, nextInfo: { code: '8-6' }, onHub() {}, onVote() {} }).votes({ mine: 1, voted: 2, of: 6, left: 41 }) })
  await sleep(450)
  await check('escaped')
  await p.evaluate(() => { __game.hud.closeWindow(); __game.hud.toHub('lobby', { onHub() {} }) })
  await sleep(450)
  await check('lobby')
  await p.evaluate(() => { __game.hud.closeWindow(); __game.hud.setTools([]) })
  await p.evaluate(() => __game.hud.toHub('shop', { canWatch: true, onWatch() {}, onHub() {} }))
  await sleep(450)
  await check('window')
  await p.evaluate(() => { __game.hud.closeWindow(); __game.hud.death({ time: 754321, stage: { code: '8-5', par: 1290 }, revive: true, onRespawn() {}, onRevive() {} }).count(4) })
  await sleep(450)
  await check('death')
  if (problems.length) bad++
  console.log(`${problems.length ? 'FAIL' : 'ok  '} ${name} ${w}x${h}${problems.length ? `\n       ${[...new Set(problems)].join('\n       ')}` : ''}`)
  await p.browserContext().close()
}

// Real touches: walk with the left thumb, look with the right, jump and grab, drop.
{
  const p = await open(b, { w: 812, h: 375, mobile: true })
  await p.evaluate(() => { __game.quality.auto = false })
  const e = await p.evaluate(async () => {
    await __game.loadAround(-20)
    const n = __game.netAt(-14).nodes.find((q) => q.type === 'e')
    __game.send('test', { place: [n.x, 0, n.z + 1.6], park: true })
    await __game.teleport(n.x, 0, n.z + 1.6, Math.PI)
    return n.z
  })
  await sleep(400)
  const z0 = await p.evaluate(() => __game.player.position.z)
  const cdp = await p.createCDPSession()
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y, id]) => ({ x, y, id })) })
  await touch('touchStart', [[130, 260, 1]])
  await touch('touchMove', [[130, 205, 1]])
  await sleep(250)
  const box = await p.evaluate(() => { const r = document.querySelector('.touch-btn.jump').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2] })
  await touch('touchStart', [[130, 205, 1], [...box, 2]])
  await sleep(60)
  await touch('touchEnd', [[130, 205, 1]])
  await sleep(1500)
  const s1 = await p.evaluate(() => ({ st: __game.player.state, z: __game.player.position.z, y: __game.player.position.y, label: document.querySelector('.touch-btn.jump span').textContent }))
  const yaw0 = await p.evaluate(() => __game.view.getYaw())
  await touch('touchStart', [[130, 205, 1], [520, 180, 3]])
  await touch('touchMove', [[130, 205, 1], [600, 180, 3]])
  await sleep(120)
  await touch('touchEnd', [[130, 205, 1]])
  const yaw1 = await p.evaluate(() => __game.view.getYaw())
  await touch('touchEnd', [])
  if (out) await p.screenshot({ path: `${out}/touch-hang.jpg`, type: 'jpeg', quality: 80 })
  const drop = await p.evaluate(() => { const r = document.querySelector('.touch-btn.drop').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2] })
  await p.touchscreen.tap(...drop)
  await sleep(300)
  const s2 = await p.evaluate(() => ({ st: __game.player.state, moving: __game.input.move.z }))
  const ok = s1.st === 2 && s1.z < e - 1 && Math.abs(yaw1 - yaw0) > 0.1 && s2.st !== 2 && s2.moving === 0
  if (!ok) bad++
  console.log(`${ok ? 'ok  ' : 'FAIL'} touch: walk ${(z0 - s1.z).toFixed(1)} m, grab state ${s1.st} (y ${s1.y.toFixed(1)}, ${s1.label}), look ${(yaw1 - yaw0).toFixed(2)} rad, drop state ${s2.st}`)
}
await b.close()
process.exit(bad ? 1 : 0)
