// The hub in real browsers: `npm run test:hub -- <part> ...` (all parts when none is named).
// Needs the dev server and a development hub server, see hub-tools/lib.mjs.
import { launch, open, go, sleep, PADS, player } from './lib.mjs'
const parts = process.argv.slice(2)
let bad = 0
const ok = (name, pass, extra = '') => { if (!pass) bad++; console.log(`${pass ? 'ok  ' : 'FAIL'} ${name}${extra !== '' && !pass ? `  ${typeof extra === 'string' ? extra : JSON.stringify(extra)}` : ''}`) }
const small = { w: 640, h: 360, query: 'game=stub' }
const pad = (p, i) => p.evaluate((i) => { const q = __hub.pads?.[i]; return q && { st: q.st, host: q.host, n: q.members.length, size: q.size, left: q.left, mode: q.mode, difficulty: q.difficulty, monsters: q.monsters } }, i)
const until = async (p, fn, arg, ms = 6000) => p.waitForFunction(fn, { timeout: ms, polling: 50 }, arg).then(() => true, () => false)
const id = (p) => p.evaluate(() => __hub.net.id)
const click = (p, sel) => p.evaluate((s) => { const e = document.querySelector(s); if (!e) throw new Error(`no ${s}`); e.click() }, sel)
const low = (p) => p.evaluate(() => __hub.quality.choose('Low'))
const D = 4 // index of pad "d"

const T = {
  // Seeing each other, one pad for two, joining, leaving, host change, starting together.
  async party(b) {
    const A = await open(b, small)
    const B = await open(b, small)
    await low(A); await low(B)
    // Same room, whatever else is running.
    if ((await A.evaluate(() => __hub.net.room.roomId)) !== (await B.evaluate(() => __hub.net.room.roomId))) return ok('both in one room', false)
    const [a, c] = [await id(A), await id(B)]
    ok('they see each other', await until(A, (x) => __hub.players.all.has(x), c) && await until(B, (x) => __hub.players.all.has(x), a))
    await go(B, 2, 5)
    await sleep(500)
    const seen = await A.evaluate((x) => { const r = __hub.players.all.get(x); return { x: r.body.x, z: r.body.z, name: r.s.name, model: !!r.view.model } }, c)
    ok('position, name and avatar arrive', Math.hypot(seen.x - 2, seen.z - 5) < 0.4 && seen.name && seen.model, seen)
    await Promise.all([go(A, 5.3, 0.6), go(B, 5.3, -0.6)])
    await Promise.all([go(A, 6.4, 0.6), go(B, 6.4, -0.6)])
    const wins = await Promise.all([A, B].map((p) => p.evaluate(() => __hub.create.isOpen)))
    ok('stepping in together: exactly one gets the window', wins.filter(Boolean).length === 1, wins)
    const [H, G] = wins[0] ? [A, B] : [B, A]
    ok('the other sees "Creating party…"', (await G.evaluate((i) => __hub.world.pads.list[i].key, D)).includes('Creating party'))
    await click(H, '[data-step="size"] [data-d="-1"]')
    await click(H, '[data-step="monsters"] [data-d="1"]')
    await click(H, '[data-difficulty="normal"]')
    await H.evaluate(() => { const c = document.querySelector('[data-create]'); c.click(); c.click(); c.click() })
    ok('created with the chosen settings, the second player joins', await until(G, (i) => __hub.pads?.[i].st === 2 && __hub.pads[i].members.length === 2, D))
    const s = await pad(H, D)
    ok('settings reached the server', s.size === 3 && s.difficulty === 'normal' && s.monsters === 2, s)
    ok('only the host has Start Now', await H.evaluate(() => !!document.querySelector('[data-do="start"]')) && !(await G.evaluate(() => !!document.querySelector('[data-do="start"]'))))
    ok('no Create Party window for the joiner', !(await G.evaluate(() => __hub.create.isOpen)))
    await click(H, '[data-do="leave"]')
    ok('host leaves: the other becomes host', await until(G, (i) => __hub.pads[i].host === __hub.net.id && !!document.querySelector('[data-do="start"]'), D))
    await sleep(400)
    ok('whoever left stays out until they step out', (await pad(G, D)).n === 1)
    await go(H, 3, 0); await go(H, 6.4, 0)
    ok('stepping in again joins', await until(G, (i) => __hub.pads[i].members.length === 2, D))
    await click(G, '[data-do="start"]')
    ok('starting state', await until(H, (i) => __hub.pads[i].st === 3, D))
    const go2 = await Promise.all([A, B].map((p) => p.waitForFunction(() => window.__stub, { timeout: 12000 }).then(() => p.evaluate(() => window.__stub), () => null)))
    ok('both enter a run', go2.every(Boolean))
    if (go2.every(Boolean)) {
      ok('the same session', go2[0].address === go2[1].address && !!go2[0].address, go2.map((g) => g.address))
      const r = go2[0].run
      ok('settings reach the game interface', r.kind === 'party' && r.map === 'pillars' && r.stage === 1 && r.mode === 'standard' && r.difficulty === 'normal' && r.monsters === 2 && r.partySize === 2 && r.players.length === 2 && r.host && r.partyId && Array.isArray(r.players[0].loadout), r)
      ok('the hub is gone while the run is on', await A.evaluate(() => !window.__hub && !document.querySelector('.hubui, .hub-canvas')))
    }
    await A.evaluate(() => document.querySelector('[data-r="escaped"]').click())
    ok('back in the hub with the result', await A.waitForFunction(() => window.__hub?.windows.id === 'result' && /CLEARED/.test(document.querySelector('.wt').textContent), { timeout: 20000 }).then(() => true, () => false))
    return [A, B]
  },

  // Every option and limit of the Create Party window, unlocks, and every way to cancel.
  async window(b) {
    const A = await open(b, { ...small })
    await low(A)
    const enter = async () => { await go(A, 4, 0); await go(A, ...PADS.d) }
    const isOpen = () => A.evaluate(() => __hub.create.isOpen)
    const free = () => until(A, (i) => __hub.pads[i].st === 0, D)
    await enter()
    ok('stepping in opens the window', await isOpen())
    const set = () => A.evaluate(() => ({ ...__hub.create.settings }))
    const first = await set()
    ok('defaults', JSON.stringify(first) === JSON.stringify({ stage: 1, map: 'pillars', mode: 'standard', difficulty: 'easy', size: 4, monsters: 1, tower: false }), first)
    await click(A, '[data-stage="2"]')
    ok('a locked stage cannot be chosen and says why', (await set()).stage === 1 && await A.evaluate(() => /Clear stage 1-1 first/.test(document.querySelector('.about').textContent)))
    for (const m of ['chained', 'redlight', 'hyper']) await click(A, `[data-mode="${m}"]`)
    await click(A, '[data-difficulty="hard"]')
    const s2 = await set()
    ok('locked modes and Hard cannot be chosen', s2.mode === 'standard' && s2.difficulty === 'easy', s2)
    ok('locked ones shake', await A.evaluate(() => document.querySelector('[data-difficulty="hard"]').classList.contains('shake')))
    ok('unlock progress is shown', await A.evaluate(() => /Escape once to unlock 0\/1/.test(document.querySelector('.cp').textContent) && /Normal 0\/2/.test(document.querySelector('.cp').textContent)))
    for (let i = 0; i < 6; i++) await click(A, '[data-step="size"] [data-d="1"]')
    const top = await set()
    ok('size stops at 6 and + is disabled', top.size === 6 && await A.evaluate(() => document.querySelector('[data-step="size"] [data-d="1"]').disabled), top)
    for (let i = 0; i < 8; i++) await click(A, '[data-step="size"] [data-d="-1"]')
    ok('size stops at 1 and - is disabled', (await set()).size === 1 && await A.evaluate(() => document.querySelector('[data-step="size"] [data-d="-1"]').disabled))
    for (let i = 0; i < 5; i++) await click(A, '[data-step="monsters"] [data-d="1"]')
    ok('monsters stop at 3', (await set()).monsters === 3)
    ok('moving is blocked behind the window', await A.evaluate(() => !__hub.input.state.enabled))
    await click(A, '[data-x]')
    ok('X cancels and frees the pad', !(await isOpen()) && await free())
    await sleep(500)
    ok('it stays closed while standing there', !(await isOpen()))
    await enter()
    await A.keyboard.press('Escape')
    ok('Esc cancels and frees the pad', !(await isOpen()) && await free())
    await enter()
    ok('leaving and stepping in opens it again', await isOpen())
    await go(A, 3, 0)
    ok('walking away cancels and frees the pad', await free() && !(await isOpen()))
    // Unlock: one escape opens the modes, two on Normal open Hard.
    const run = (difficulty) => A.evaluate((d) => __hub.net.send('dev', { result: { result: 'escaped', stage: 1, mode: 'standard', difficulty: d, monsters: 1, ms: 70000 } }), difficulty)
    await run('normal'); await sleep(250); await run('normal'); await sleep(700)
    await A.evaluate(() => __hub.windows.close())
    await enter()
    ok('two escapes on Normal unlock all modes and Hard', await A.evaluate(() => !document.querySelector('.cp .modes .lk, .cp .diffs .lk')))
    ok('stage 1-2 is open and chosen', await A.evaluate(() => __hub.create.settings.stage === 2 && document.querySelector('[data-stage="2"]').classList.contains('sel')))
    await sleep(700)
    ok('unlocks are celebrated once', await A.evaluate(() => /Unlocked/.test(document.querySelector('.toasts').textContent)))
    await click(A, '[data-mode="chained"]')
    await click(A, '[data-difficulty="hard"]')
    await A.evaluate(() => { window.t0 = performance.now() })
    ok('auto-create after 25 s uses what is chosen', await until(A, (i) => __hub.pads[i].st === 2, D, 27000))
    const s = await pad(A, D)
    ok('... with mode, difficulty and size', s.mode === 'chained' && s.difficulty === 'hard' && s.size === 4, s)
    ok('the floating text names mode and difficulty', /HARD.*Chained/.test(await A.evaluate((i) => __hub.world.pads.list[i].key, D)))
    return [A]
  },

  // Every button, every purchase state, and the save after a reload.
  async shop(b) {
    const me = player()
    let A = await open(b, { w: 1280, h: 720, id: me, query: 'game=stub' })
    const opened = await A.evaluate(async () => {
      const out = {}
      for (const e of document.querySelectorAll('.hud-in [data-open]')) {
        e.click()
        await new Promise((r) => setTimeout(r, 60))
        out[e.dataset.open] = __hub.windows.id === e.dataset.open && document.querySelector('.content').textContent.trim().length > 20
        document.querySelector('.x').click()
        await new Promise((r) => setTimeout(r, 160))
        if (__hub.windows.id || document.querySelector('.veil:not(.out)')) out[e.dataset.open] = 'did not close'
      }
      return out
    })
    ok('every HUD button opens and closes its window', Object.values(opened).every((v) => v === true) && Object.keys(opened).length === 9, opened)
    await go(A, 4.3, 16)
    ok('the Upgrades stall opens Upgrades', await A.evaluate(() => __hub.windows.id === 'upgrades'))
    await A.evaluate(() => __hub.windows.close()); await go(A, 0, 12); await go(A, -4.3, 16)
    ok('the Equipment stall opens Equipment', await A.evaluate(() => __hub.windows.id === 'equipment'))
    const text = () => A.evaluate(() => document.querySelector('.content').innerText.replace(/\s+/g, ' '))
    ok('locked tools say what is missing', /NEED 150 MORE/.test(await text()))
    await click(A, '[data-buy="tool:bottles:0"]')
    await sleep(120)
    ok('too poor: shakes, nothing bought', await A.evaluate(() => document.querySelector('[data-buy="tool:bottles:0"]').classList.contains('shake') && !('bottles' in __hub.store.save.tools)))
    await A.evaluate(() => __hub.net.send('dev', { coins: 20000 }))
    await until(A, () => __hub.store.coins === 20000)
    const buy = async (d, times = 1) => { await A.evaluate(([q, n]) => { const e = document.querySelector(q); if (!e) throw new Error(`no ${q}`); for (let i = 0; i < n; i++) e.click() }, [`[data-buy="${d}"]`, times]); await sleep(230) }
    await buy('tool:bottles:0', 3)
    ok('a triple click buys once', await A.evaluate(() => __hub.store.coins === 19850 && __hub.store.save.tools.bottles === 3))
    ok('it goes into a free slot', await A.evaluate(() => __hub.store.save.loadout.includes('bottles')))
    for (const t of ['toy', 'horn', 'boots', 'rope', 'hook']) await buy(`tool:${t}:0`)
    ok('all tools unlock at their price', await A.evaluate(() => __hub.store.coins === 20000 - 150 - 300 - 450 - 900 - 250 - 600 && Object.keys(__hub.store.save.tools).length === 7))
    await click(A, '[data-equip="rope"]')
    await sleep(100)
    ok('three slots only', await A.evaluate(() => __hub.store.save.loadout.length === 3))
    await buy('shop:slot4:0')
    await click(A, '[data-equip="rope"]'); await sleep(200)
    ok('slot 4 opens a fourth place', await A.evaluate(() => __hub.store.save.loadout.length === 4 && __hub.store.save.loadout[3] === 'rope'))
    await buy('refill:pebbles:1')
    ok('refills add up', await A.evaluate(() => __hub.store.save.tools.pebbles === 10))
    await click(A, '[data-unequip="pebbles"]'); await sleep(200)
    ok('tools can be taken off', await A.evaluate(() => !__hub.store.save.loadout.includes('pebbles')))
    await A.evaluate(() => __hub.windows.open('upgrades'))
    const before = await A.evaluate(() => __hub.store.coins)
    for (const u of ['range', 'bounces', 'battery', 'radius', 'reach', 'rescue', 'silent', 'hold']) for (const l of [0, 1, 2]) await buy(`upgrade:${u}:${l}`)
    ok('eight upgrades, three levels each, 150 + 400 + 900', await A.evaluate((c) => Object.values(__hub.store.save.upgrades).filter((v) => v === 3).length === 8 && c - __hub.store.coins === 8 * 1450, before), await A.evaluate(() => [__hub.store.save.upgrades, __hub.store.coins]))
    ok('finished upgrades say so', /MAX LEVEL/.test(await text()))
    await A.evaluate(() => __hub.windows.open('gift')); await buy('gift::0')
    ok('daily gift once', await A.evaluate(() => /COLLECTED/.test(document.querySelector('.content').innerText) && document.querySelector('.gift .badge').hidden))
    await A.evaluate(() => { __hub.net.send('dev', { xp: 200 }) }); await sleep(250)
    await A.evaluate(() => __hub.windows.open('season')); await buy('season::0'); await buy('season::1')
    ok('season rewards in order', await A.evaluate(() => __hub.store.save.tier === 2 && !document.querySelector('[data-buy^="season"]')))
    await A.evaluate(() => { __hub.net.send('dev', { coins: 5000 }) }); await sleep(250)
    await A.evaluate(() => __hub.windows.open('cash')); await buy('shop:cash2:0')
    ok('2X Cash for coins', await A.evaluate(() => __hub.store.save.cash2 && /ACTIVE/.test(document.querySelector('.content').innerText)))
    const saved = await A.evaluate(() => JSON.stringify([__hub.store.coins, __hub.store.save.tools, __hub.store.save.upgrades, __hub.store.save.loadout]))
    await A.browserContext().close()
    A = await open(b, { ...small, id: me })
    ok('everything is still there after a reload', saved === await A.evaluate(() => JSON.stringify([__hub.store.coins, __hub.store.save.tools, __hub.store.save.upgrades, __hub.store.save.loadout])))
    await A.evaluate(() => __hub.windows.open('settings'))
    await A.evaluate(() => { const r = document.querySelector('[data-set="music"]'); r.value = 20; r.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('[data-act="calm"]').click(); document.querySelector('[data-q="Low"]').click() })
    ok('settings apply and are kept', await A.evaluate(() => { const s = JSON.parse(localStorage.getItem('hof.hub.settings')); return s.music === 20 && s.calm && s.quality === 'Low' && __hub.quality.level === 'Low' && __hub.root.classList.contains('calm') }))
    return [A]
  },

  // Solo, a start that fails, keys and touch let go when a window opens, reconnecting.
  async solo(b) {
    const A = await open(b, { ...small, mobile: true, w: 844, h: 390 })
    await low(A)
    // A thumb on the joystick while a window opens.
    const box = await A.evaluate(() => { const r = document.querySelector('.joy').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 } })
    await A.touchscreen.touchStart(box.x, box.y)
    await A.touchscreen.touchMove(box.x, box.y - 60)
    await sleep(500)
    const moved = await A.evaluate(() => ({ z: __hub.player.p.z, s: __hub.input.state.z }))
    ok('the joystick moves the player', moved.s > 0.5 && moved.z < 1.8, moved)
    await A.evaluate(() => __hub.windows.open('stats'))
    await sleep(350)
    const z0 = await A.evaluate(() => __hub.player.p.z)
    await sleep(400)
    ok('opening a window lets go of it', Math.abs((await A.evaluate(() => __hub.player.p.z)) - z0) < 0.05 && await A.evaluate(() => __hub.input.state.z === 0))
    await A.touchscreen.touchEnd()
    await A.evaluate(() => __hub.windows.close())
    await A.evaluate(() => { __hub.input.state.jump = true }); await sleep(180)
    ok('jumping', await A.evaluate(() => __hub.player.p.y > 0.3))
    await sleep(700)
    await go(A, -4, -12); await go(A, ...PADS.solo)
    ok('solo counts down', await until(A, () => __hub.pads[0].st === 3 && __hub.pads[0].left <= 3))
    await go(A, -3, -12)
    ok('stepping out stops it', await until(A, () => __hub.pads[0].st === 0))
    await A.evaluate(() => __hub.net.send('dev', { failLaunch: true }))
    await go(A, ...PADS.solo)
    ok('a failed start says so and tries again', await until(A, () => /could not start/.test(document.querySelector('.toasts').textContent), null, 7000))
    // The line drops for a moment.
    const old = await id(A)
    await go(A, 0, -8)
    await A.evaluate(() => __hub.net.room.connection.close(4010))
    await sleep(300)
    ok('comes back after a lost connection as the same player', await until(A, () => __hub.net.status === 'online', null, 12000) && (await id(A)) === old)
    await sleep(300)
    await go(A, ...PADS.solo)
    const s = await A.waitForFunction(() => window.__stub, { timeout: 16000 }).then(() => A.evaluate(() => window.__stub.run), () => null)
    ok('solo starts an Easy run', s?.kind === 'solo' && s.difficulty === 'easy' && s.mode === 'standard' && s.monsters === 1 && s.partySize === 1, s)
    await A.evaluate(() => document.querySelector('[data-r="caught"]').click())
    ok('caught: the hub says so', await A.waitForFunction(() => window.__hub?.windows.id === 'result' && /CAUGHT/.test(document.querySelector('.wt').textContent), { timeout: 20000 }).then(() => true, () => false))
    return [A]
  },

  // In and out of the hub again and again: nothing may pile up.
  async leak(b) {
    const A = await open(b, small)
    await low(A)
    await A.mouse.click(300, 200)
    const cdp = await A.createCDPSession()
    const heap = async () => { await cdp.send('HeapProfiler.collectGarbage'); return (await cdp.send('Runtime.getHeapUsage')).usedSize / 1e6 }
    const seen = []
    const N = 6
    for (let i = 0; i < N; i++) {
      await A.waitForFunction(() => window.__hub?.net.status === 'online' && __hub.store.ready, { timeout: 30000 })
      await sleep(500)
      await A.mouse.click(300, 200)
      await sleep(500)
      if (i === N - 1) await sleep(4500) // timers of the last visits are over
      seen.push({ heap: +(await heap()).toFixed(1), nodes: await A.evaluate(() => document.querySelectorAll('*').length), canvases: await A.evaluate(() => document.querySelectorAll('canvas').length), geos: await A.evaluate(() => __hub.renderer.info.memory.geometries), tex: await A.evaluate(() => __hub.renderer.info.memory.textures), audio: await A.evaluate(() => __hub.audio.debug().state) })
      if (i === N - 1) break
      await A.evaluate(() => { __hub.leave({ run: { map: 'pillars', stage: 1, mode: 'standard', difficulty: 'easy', monsters: 1 }, address: 'x' }) })
      await A.waitForFunction(() => !!window.__stub, { timeout: 15000 })
      await A.evaluate(() => document.querySelector('[data-r="caught"]').click())
      await A.waitForFunction(() => !!window.__hub, { timeout: 15000 })
      await sleep(150)
      await A.evaluate(() => __hub.windows.close())
    }
    console.log('    ' + seen.map((s) => `${s.heap}MB/${s.nodes}n/${s.geos}g/${s.tex}t/${s.audio}`).join('  '))
    const [x, y] = [seen[1], seen[N - 1]]
    ok('memory stays level over six visits', y.heap - x.heap < 6 && Math.abs(y.nodes - x.nodes) < 40 && y.canvases === x.canvases && y.geos === x.geos, seen)
    return [A]
  },

  // Sound: starts with a tap, one music track, sleeps with the tab, never clips.
  async sound(b) {
    const A = await open(b, small)
    await A.mouse.click(300, 200)
    ok('music starts after the first click', await until(A, () => { const d = __hub.audio.debug(); return d.state === 'running' && d.music && d.ambience }, null, 9000))
    const r = await A.evaluate(async () => {
      const { ctx, soft } = __hub.audio.tap()
      const an = ctx.createAnalyser()
      an.fftSize = 2048
      soft.connect(an)
      const buf = new Float32Array(2048)
      let peak = 0
      for (let i = 0; i < 70; i++) {
        for (const n of ['coin', 'buy', 'unlock', 'create', 'go', 'click', 'tick', 'join', 'select', 'growl', 'error']) __hub.audio.play(n)
        await new Promise((r) => setTimeout(r, 40))
        an.getFloatTimeDomainData(buf)
        for (const v of buf) peak = Math.max(peak, Math.abs(v))
      }
      return { ...__hub.audio.debug(), level: peak }
    })
    ok('everything at once: no clipping, voices limited', r.level < 1 && r.level > 0.02 && r.peak <= 20, r)
    const v = await A.evaluate(async () => {
      Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange'))
      await new Promise((r) => setTimeout(r, 500))
      const off = __hub.audio.debug().state
      Object.defineProperty(document, 'hidden', { value: false, configurable: true }); document.dispatchEvent(new Event('visibilitychange'))
      await new Promise((r) => setTimeout(r, 500))
      return [off, __hub.audio.debug()]
    })
    ok('hidden tab: silent, then back with the same tracks', v[0] === 'suspended' && v[1].state === 'running' && v[1].started === 2, v)
    return [A]
  },
}

const b = await launch()
for (const name of parts.length ? parts : Object.keys(T)) {
  const t0 = Date.now()
  console.log(`-- ${name}`)
  try {
    const pages = await T[name](b)
    const errors = (pages ?? []).flatMap((p) => p.errors)
    ok(`${name}: no console errors`, !errors.length, errors)
  } catch (err) { ok(`${name}: ran to the end`, false, err.stack?.split('\n').slice(0, 4).join(' ')) }
  for (const c of b.browserContexts()) if (c !== b.defaultBrowserContext()) await c.close().catch(() => {})
  console.log(`   ${((Date.now() - t0) / 1000).toFixed(0)} s`)
}
await b.close()
console.log(bad ? `${bad} FAILED` : 'all passed')
process.exit(bad ? 1 : 0)
