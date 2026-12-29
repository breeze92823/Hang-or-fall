// Runs started from the hub, with two players: `npm run test:runs -- [tools more chained redlight hyper] [--shots dir]`.
// Every part goes the whole way: hub, party window, countdown, hall, escape or exit, hub again.
// Needs the hub's dev server (5180) and a game server on 2580 with HOF_TEST=1, see hub-tools/lib.mjs.
import { launch, open, go, sleep, URL_, SERVER } from '../hub-tools/lib.mjs'
const args = process.argv.slice(2)
const shots = args.includes('--shots') ? args.splice(args.indexOf('--shots'), 2)[1] : ''
let bad = 0
const ok = (name, pass, extra = '') => { if (!pass) bad++; console.log(`${pass ? 'ok  ' : 'FAIL'} ${name}${pass ? '' : `  ${JSON.stringify(extra)}`}`) }
const until = (p, fn, arg, ms = 8000) => p.waitForFunction(fn, { timeout: ms, polling: 50 }, arg).then(() => true, () => false)
const click = (p, sel) => p.evaluate((s) => { const e = document.querySelector(s); if (!e) throw new Error(`no ${s}`); e.click() }, sel)
const shot = (p, name) => shots && p.screenshot({ path: `${shots}/${name}.jpg`, type: 'jpeg', quality: 82 })
const test = (p, m) => p.evaluate((m) => __game.send('test', m), m)

// Both players from the hub into one run.
async function start(b, { tower = false, stage = 0, mode = 'standard', difficulty = 'easy', monsters = 1, tools = [] }) {
  const q = { w: 800, h: 450 }
  const [A, B] = [await open(b, q), await open(b, q)]
  for (const p of [A, B]) {
    await p.evaluate(() => __hub.quality.choose('Low'))
    for (const d of ['easy', 'normal', 'normal']) await p.evaluate((d) => __hub.net.send('dev', { result: { result: 'escaped', stage: 1, stars: 7, mode: 'standard', difficulty: d, monsters: 1, ms: 70000 } }), d)
    if (tower) await p.evaluate(() => __hub.net.send('dev', { result: { result: 'escaped', stage: 12, stars: 1, mode: 'standard', difficulty: 'easy', monsters: 1, ms: 170000 } }))
    await p.evaluate(() => __hub.net.send('dev', { coins: 20000 }))
    await until(p, () => __hub.store.coins === 20000)
    await p.evaluate(async (tools) => {
      const wait = () => new Promise((r) => setTimeout(r, 250))
      __hub.windows.open('equipment')
      await wait()
      document.querySelector('[data-buy="shop:slot4:0"]')?.click()
      await wait()
      for (const t of tools) { document.querySelector(`[data-buy="tool:${t}:0"]`)?.click(); await wait() }
      for (const t of [...__hub.store.save.loadout]) if (!tools.includes(t)) { document.querySelector(`[data-unequip="${t}"]`)?.click(); await wait() }
      for (const t of tools) if (!__hub.store.save.loadout.includes(t)) { document.querySelector(`[data-equip="${t}"]`)?.click(); await wait() }
      __hub.windows.close()
    }, tools)
  }
  const load = await A.evaluate(() => __hub.store.save.loadout)
  ok('tools are packed in the hub', tools.every((t) => load.includes(t)), load)
  await go(A, 4, 0); await go(A, 7.6, 0.7)
  if (tower) { for (let i = 0; i < 9 && !(await A.$('[data-tower]')); i++) await click(A, '[data-world="1"]'); await click(A, '[data-tower]') }
  if (stage) await click(A, `[data-stage="${stage}"]`)
  if (!tower) await click(A, `[data-mode="${mode}"]`)
  await click(A, `[data-difficulty="${difficulty}"]`)
  for (let i = 1; i < monsters; i++) await click(A, '[data-step="monsters"] [data-d="1"]')
  await click(A, '[data-create]')
  await sleep(300)
  await go(B, 4, 0); await go(B, 7.6, -0.7)
  await sleep(300)
  await click(A, '[data-do="start"]')
  const there = await Promise.all([A, B].map((p) => until(p, () => window.__game?.net?.status === 'online' && __game.others.size === 1, null, 45000)))
  ok('both are in the same hall', there.every(Boolean), there)
  for (const p of [A, B]) await p.evaluate(() => { __game.quality.auto = false; __game.tutorial?.skip?.() })
  await sleep(1200)
  const s = await Promise.all([A, B].map((p) => p.evaluate(() => ({ mode: __game.tune.mode, difficulty: __game.tune.difficulty, monsters: __game.net.room.state.monsters.length ?? __game.net.room.state.monsters.size, x: __game.player.position.x, z: __game.player.position.z, id: __game.net.id }))))
  ok(`${mode}, ${difficulty}, ${monsters} per hall reached both`, s.every((r) => r.mode === mode && r.difficulty === difficulty && r.monsters >= monsters), s)
  ok('they start on different spots', Math.hypot(s[0].x - s[1].x, s[0].z - s[1].z) > 1, s)
  await test(A, { park: true })
  return { A, B, a: s[0].id, b: s[1].id }
}
// Hangs a player on a long straight pipe, `along` metres from its start.
const hang = async (p, along) => {
  const at = await p.evaluate(async (along) => {
    await __game.loadAround(-60)
    const net = __game.netAt(-60)
    const pipe = net.pipes.filter((q) => !q.bend && q.A.z < -40 && q.A.z > -85 && Math.abs(q.A.x) < 24).sort((a, b) => b.len - a.len)[0]
    const s = Math.min(pipe.maxS, pipe.minS + along)
    const q = net.pointAt(pipe, s)
    const at = [q.x, q.y - 2.1, q.z]
    __game.send('test', { place: at, st: __game.ST.hang })
    await new Promise((r) => setTimeout(r, 120))
    __game.control.place(...at)
    __game.control.hangAt(pipe, s)
    __game.view.syncYaw(Math.atan2(-pipe.dx, -pipe.dz) - Math.PI)
    return { at, yaw: Math.atan2(-pipe.dx, -pipe.dz), dx: pipe.dx, dz: pipe.dz }
  }, along)
  await sleep(500)
  return at
}
const state = (p) => p.evaluate(() => __game.player.state)
const say = (p) => p.evaluate(() => document.querySelector('.notes')?.innerText ?? '')
// Walks over the finish line; the server pays.
async function finish(A) {
  await A.evaluate(async () => {
    const { line } = __game.layout.finish
    await __game.loadAround(line)
    __game.send('test', { place: [0, 0, line + 0.6], st: __game.ST.ground })
    await new Promise((r) => setTimeout(r, 120))
    __game.control.teleport({ x: 0, y: 0, z: line + 0.6 }, 0, { look: false })
    await new Promise((r) => setTimeout(r, 300))
    __game.view.syncYaw(-Math.PI)
    __game.input.move.z = 1
    for (let i = 0; i < 60 && __game.player.position.z > line - 0.8; i++) await new Promise((r) => setTimeout(r, 40))
    __game.input.move.z = 0
  })
  await sleep(400)
}

const T = {
  // Hard with three monsters; every tool by its key or slot; escape, coins, back to the hub.
  async tools(b) {
    const { A, B } = await start(b, { difficulty: 'hard', monsters: 3, tools: ['pebbles', 'horn', 'rope', 'hook'] })
    ok('four slots with counts', await A.evaluate(() => [...document.querySelectorAll('.tool')].map((e) => `${e.ariaLabel}${e.querySelector('em').textContent}`).length === 4))
    const slot = (id) => A.evaluate((id) => [...document.querySelectorAll('.tool')].findIndex((e) => e.ariaLabel === id), id)
    const count = (id) => A.evaluate((id) => document.querySelector(`.tool[aria-label="${id}"] em`).textContent, id)
    const use = async (id) => { await A.keyboard.press(`Digit${(await slot(id)) + 1}`); await sleep(250) }
    const h = await hang(A, 2)
    ok('hanging', (await state(A)) === 2 || (await A.evaluate(() => __game.player.state === __game.ST.hang)))
    const had = +(await count('pebbles'))
    const kids = () => Promise.all([A, B].map((p) => p.evaluate(() => __game.scene.children.length)))
    const n0 = await kids()
    await use('pebbles')
    const n1 = await kids()
    ok('a pebble flies, for both players', n1.every((n, i) => n === n0[i] + 1) && +(await count('pebbles')) === had - 1, [n0, n1, had, await count('pebbles')])
    await use('horn')
    ok('the horn is not wasted on nobody', /No monster/.test(await say(A)), await say(A))
    const horns = +(await count('horn'))
    await test(A, { monster: 0, at: [h.at[0] + 1.2, h.at[2] - 1.2], goal: [h.at[0] + 1.2, h.at[2] - 1.2] })
    await sleep(150)
    await use('horn')
    ok('the horn stuns the monster below', await until(A, () => [...__game.net.room.state.monsters.values()].some((m) => m.st === __game.MS.stun)) && +(await count('horn')) === horns - 1)
    await A.evaluate((h) => __game.view.lookAt({ x: h.at[0] + 1.2, y: -5, z: h.at[2] - 1.2 }), h); await sleep(200)
    await shot(A, 'horn')
    await A.evaluate(() => __game.view.lookAt(null))
    await use('hook')
    await A.evaluate(() => { __game.input.drop = true })
    await sleep(500)
    ok('clipped on: letting go does not drop you', await A.evaluate(() => __game.player.state === __game.ST.hang && __game.player.hooked > 0))
    await test(A, { park: true })
    // B on the floor, further than a hand reaches.
    const side = [h.at[0] - h.dz * 4.05, -6.6, h.at[2] + h.dx * 4.05]
    await test(B, { place: side, st: 0 })
    await sleep(120)
    await B.evaluate(async (s) => { await __game.loadAround(-60); __game.control.teleport({ x: s[0], y: s[1], z: s[2] }, 0, { look: false }) }, side)
    await sleep(700)
    const seen = await B.evaluate(() => [__game.player.position.x, __game.player.position.y, __game.player.position.z, __game.player.state])
    await use('rope')
    ok('the bought rope pulls the teammate up', await until(B, () => __game.player.state === __game.ST.rescued || __game.player.state === __game.ST.hang), { seen, note: await say(A), a: await A.evaluate(() => [__game.player.state, __game.player.hooked, { ...__game.player.position }, JSON.stringify(__game.net.room.state.players.toJSON()), __game.hud.windowOpen]) })
    await shot(A, 'rope')
    ok('... until they hang', await until(B, () => __game.player.state === __game.ST.hang), await state(B))
    const c0 = await A.evaluate(() => __game.run.coins)
    await finish(A)
    if (process.env.DEBUG) console.log(await A.evaluate(() => JSON.stringify([__game.player.state, __game.player.position, __game.net.room.state.players.get(__game.net.id).toJSON(), __game.run.dead, __game.run.done])))
    ok('the escape window opens', await until(A, () => /CLEARED!/.test(document.body.innerText)))
    await shot(A, 'escaped')
    const c1 = await A.evaluate(() => __game.run.coins)
    ok('coins were paid', c1 > c0, [c0, c1])
    await A.evaluate(() => [...document.querySelectorAll('button')].find((e) => /TO THE HUB/.test(e.textContent)).click())
    ok('back in the hub with the result', await until(A, () => window.__hub?.windows.id === 'result' && /CLEARED/.test(document.querySelector('.wt').textContent), null, 30000))
    const after = await A.evaluate(() => ({ coins: __hub.store.coins, tools: __hub.store.save.tools, hard: __hub.store.save.escapes.hard }))
    ok('the hub has the same coins, the escape and the used tools', after.coins === c1 && after.hard === 1 && after.tools.pebbles === had - 1 && after.tools.horn === horns - 1, { after, c1, had, horns })
    await shot(A, 'result')
    return [A, B]
  },

  // The other tools, the stall, the way out through the lobby door
  async more(b) {
    const { A, B } = await start(b, { difficulty: 'normal', monsters: 2, tools: ['bottles', 'toy', 'boots'] })
    await hang(A, 2)
    const kids = () => B.evaluate(() => __game.scene.children.length)
    const n0 = await kids()
    await A.keyboard.press('Digit1')
    await sleep(200)
    ok('a bottle flies', (await kids()) === n0 + 1)
    await until(B, (n) => __game.scene.children.length === n, n0, 5000)
    ok('... and is gone once it broke', (await kids()) === n0)
    await A.keyboard.press('Digit2')
    await sleep(2500)
    ok('the toy walks on the floor', (await kids()) === n0 + 1)
    await shot(B, 'toy')
    await A.keyboard.press('Digit3')
    await sleep(300)
    ok('boots are silent for a while', await A.evaluate(() => __game.tools.quiet && (__game.net.room.state.players.get(__game.net.id).fx & 1) === 1))
    ok('the toy stops when its battery is empty', await until(B, (n) => __game.scene.children.length === n, n0, 9000))
    const place = (p, x, z) => p.evaluate(async ([x, z]) => {
      __game.send('test', { place: [x, 0, z], st: 0 })
      await __game.loadAround(z)
      await new Promise((r) => setTimeout(r, 120))
      __game.control.teleport({ x, y: 0, z }, 0, { look: false })
    }, [x, z])
    await place(A, 0, 20.2)
    ok('the lobby door asks first', await until(A, () => /LEAVE THE RUN/.test(document.body.innerText)))
    await shot(A, 'door')
    await A.evaluate(() => [...document.querySelectorAll('button')].find((e) => /TO THE HUB/.test(e.textContent)).click())
    ok('and leads to the hub, the run counts as left', await until(A, () => window.__hub?.windows.id === 'result' && !/CLEARED/.test(document.querySelector('.wt').textContent), null, 30000))
    ok('the friend plays on alone', await until(B, () => __game.net.status === 'online' && __game.others.size === 0))
    return [A, B]
  },

  // Clear, stars, vote, and on to the next hall together.
  async next(b) {
    const { A, B } = await start(b, { stage: 1 })
    ok('stage 1-1', await A.evaluate(() => __game.net.room.state.stage === 1 && __game.layout.maze.title === 'PILLAR HALL'))
    await finish(A)
    ok('the results show the stars', await until(A, () => /1-1 CLEARED!/.test(document.body.innerText) && document.querySelectorAll('.stars3 .on').length === 3))
    await shot(A, 'results')
    ok('the friend sees "finished" in the list', await until(B, () => document.querySelector('.team > div').dataset.s === 'done'))
    await click(A, '.next')
    ok('one of two waits; the other sees the clock', await until(B, () => /Moving on: \d+s/.test(document.querySelector('.team').textContent)))
    ok('... and is told to wait', await until(A, () => /1 of 2 ready/.test(document.querySelector('.wait').textContent)))
    await shot(B, 'hurry')
    await finish(B)
    await until(B, () => !!document.querySelector('.next'))
    await click(B, '.next')
    const both = await Promise.all([A, B].map((p) => until(p, () => __game.layout.maze.title === 'THE DEEP HALL' && __game.player.position.z > 0 && !document.querySelector('.window') && !document.querySelector('.black.on') && __game.others.size === 1, null, 15000)))
    ok('both are in the next hall', both.every(Boolean), both)
    ok('a new try: clock, line, monsters', await A.evaluate(() => !__game.run.done && __game.monsters.length === 1 && __game.loaded.has('hall')))
    ok('they see each other where they are', await until(A, () => { const o = [...__game.others.values()][0]; return o.track.z > 5 && o.view.group.visible }))
    await hang(A, 1)
    ok('hanging works in the new hall, the server agrees', await until(A, () => __game.player.state === __game.ST.hang && __game.net.room.state.players.get(__game.net.id).st === __game.ST.hang))
    await finish(A)
    await until(A, () => /1-2 CLEARED!/.test(document.body.innerText))
    await A.evaluate(() => [...document.querySelectorAll('button')].find((e) => /TO THE HUB/.test(e.textContent)).click())
    ok('the hub knows both stages', await until(A, () => window.__hub?.windows.id === 'result' && /1-2 CLEARED/.test(document.querySelector('.wt').textContent), null, 30000) && await A.evaluate(() => !!__hub.store.save.stages[1] && !!__hub.store.save.stages[2]))
    await shot(A, 'result-hub')
    return [A, B]
  },

  // Endless Tower: one caught, one up; both on floor 2; then both caught.
  async tower(b) {
    const { A, B } = await start(b, { tower: true })
    ok('floor 1', await A.evaluate(() => __game.net.room.state.floor === 1))
    const catchIt = async (p) => { const z = await p.evaluate(() => __game.layout.hall.z0 - 40); await test(p, { place: [0, -6.6, z], st: 0 }); await test(p, { monster: 0, at: [0.6, z], state: 0 }); return until(p, () => __game.run.dead, null, 9000) }
    ok('B is caught', await catchIt(B))
    ok('B waits, without a respawn button', await until(B, () => /1 still climbing/.test(document.querySelector('.window')?.innerText ?? '') && !document.querySelector('.again')))
    await shot(B, 'tower-out')
    await test(A, { park: true })
    await finish(A)
    const up = await Promise.all([A, B].map((p) => until(p, () => __game.net.room.state.floor === 2 && !__game.run.dead && !document.querySelector('.window') && !document.querySelector('.black.on') && __game.player.position.z > 0, null, 20000)))
    ok('both are on floor 2', up.every(Boolean), up)
    await catchIt(A)
    await catchIt(B)
    ok('all caught: the run is over', (await until(A, () => /TOWER RUN OVER/.test(document.body.innerText))) && (await until(B, () => /1\s*floor cleared/i.test(document.querySelector('.window').innerText))))
    await shot(A, 'tower-over')
    await A.evaluate(() => [...document.querySelectorAll('button')].find((e) => /TO THE HUB/.test(e.textContent)).click())
    ok('the hub shows the floor', await until(A, () => window.__hub?.windows.id === 'result' && /FLOOR 1/.test(document.querySelector('.res').textContent), null, 30000))
    return [A, B]
  },

  // Only the team: an outsider with the room's address ends up in the hub, a reload comes back.
  async team(b) {
    const { A, B } = await start(b, { tools: ['pebbles'] })
    ok('no Push and Scare in a team', await A.evaluate(() => [...document.querySelectorAll('.ability')].every((e) => e.hidden)))
    ok('the team list shows the other player only', await until(A, () => document.querySelectorAll('.team > div').length === 1 && !document.querySelector('.team').hidden))
    const at = await A.evaluate(() => new URLSearchParams(location.search).get('roomId'))
    const C = await open(b, { w: 640, h: 360, query: `roomId=${encodeURIComponent(at)}` })
    ok('an outsider lands in the hub and is told why', (await C.evaluate(() => !window.__game && __hub.net.room.name === 'hub')) && (await until(C, () => /are in a run/.test(document.body.innerText), null, 5000)))
    ok('nobody new in the hall', (await A.evaluate(() => __game.others.size)) === 1)
    await hang(B, 1)
    ok('the list says what they do', await until(A, () => document.querySelector('.team > div').dataset.s === 'hang'))
    await shot(A, 'team')
    await B.reload()
    ok('a reload goes straight back to the team', await until(B, () => window.__game?.net?.status === 'online' && __game.others.size === 1 && !window.__hub, null, 45000))
    ok('... with the tools, once', (await B.evaluate(() => document.querySelectorAll('.tool').length)) === 1 && (await until(A, () => __game.others.size === 1)))
    return [A, B, C]
  },

  // The party's room is gone (server restarted, link too old): back to the hub, never into strangers.
  async gone(b) {
    const p = await (await b.createBrowserContext()).newPage()
    p.errors = []
    await p.setViewport({ width: 640, height: 360 })
    await p.evaluateOnNewDocument(() => { if (location.search.includes('roomId')) sessionStorage.setItem('hof.run', JSON.stringify({ runId: 'x', kind: 'party', mode: 'standard', difficulty: 'easy', monsters: 1, partySize: 2, players: [], me: 0, seat: 'gone' })) })
    await p.goto(`${URL_}/?server=${SERVER}&roomId=nope`)
    await until(p, () => window.__game?.net, null, 30000)
    const t0 = Date.now()
    ok('a room that is gone leads back to the hub', await until(p, () => !location.search.includes('roomId'), null, 40000), await p.evaluate(() => [location.search, window.__game?.net.status]))
    console.log(`    after ${((Date.now() - t0) / 1000).toFixed(0)} s`)
    return [p]
  },

  async redlight(b) {
    const { A, B } = await start(b, { mode: 'redlight', difficulty: 'normal' })
    await hang(A, 1)
    await test(A, { light: 1, for: 60000 })
    ok('green is written out', await until(A, () => /GREEN/.test(document.querySelector('.light').innerText)))
    const x0 = await A.evaluate(() => __game.player.s)
    await A.evaluate(() => { __game.input.move.z = 1 })
    await sleep(600)
    ok('moving on green is fine', await A.evaluate((s) => __game.player.state === __game.ST.hang && __game.player.s !== s, x0))
    await A.evaluate(() => { __game.input.move.z = 0 })
    await sleep(300)
    await test(A, { light: 3, for: 60000 })
    ok('red is written out', await until(A, () => /FREEZE/.test(document.querySelector('.light').innerText)))
    await shot(A, 'red')
    await sleep(1500)
    ok('standing still on red is safe', await A.evaluate(() => __game.player.state === __game.ST.hang))
    await A.evaluate(() => { __game.input.move.z = 1 })
    ok('moving on red costs the grip', await until(A, () => __game.player.state !== __game.ST.hang, null, 3000), await say(A))
    await A.evaluate(() => { __game.input.move.z = 0 })
    ok('... and you land on the floor', await until(A, () => __game.player.position.y < -6, null, 4000))
    // Left alone the light changes by itself.
    await test(A, { light: 3, for: 200 })
    ok('red turns green again', await until(A, () => /GREEN/.test(document.querySelector('.light').innerText)))
    return [A, B]
  },

  async chained(b) {
    const { A, B, a, b: idB } = await start(b, { mode: 'chained' })
    ok('the server links the two', await until(A, ([a, b]) => { const p = __game.net.room.state.players; return p.get(a).link === b || p.get(b).link === a }, [a, idB]))
    await shot(A, 'chain-room')
    await hang(A, 1.2)
    await hang(B, 2.4)
    ok('still linked on the pipe', await until(A, () => __game.player.mates.length === 1))
    await A.evaluate(() => { __game.view.syncYaw(__game.view.getYaw()) })
    await shot(A, 'chain-pipe')
    // B lets go: the chain catches them below A.
    await B.evaluate(() => { __game.input.drop = true })
    ok('a falling teammate dangles on the chain', await until(B, () => __game.player.state === __game.ST.dangle, null, 4000), await state(B))
    await sleep(900)
    ok('the other player sees them dangle', await until(A, (id) => __game.net.room.state.players.get(id).st === __game.ST.dangle, idB))
    await A.evaluate(() => { const m = __game.player.mates[0]; __game.view.lookAt({ x: m.x, y: m.y + 1, z: m.z }) }); await sleep(200)
    await shot(A, 'chain-dangle')
    await A.evaluate(() => __game.view.lookAt(null))
    await shot(B, 'chain-dangle-self')
    await B.evaluate(() => { __game.input.move.z = 1 })
    ok('climbing up ends on the pipe', await until(B, () => __game.player.state === __game.ST.hang, null, 9000), await state(B))
    // One walks off alone: the chain ends.
    await B.evaluate(() => { __game.input.move.z = 1 })
    await sleep(3500)
    const d = await B.evaluate(() => { const m = __game.player.mates[0]; const p = __game.player.position; return m ? Math.hypot(p.x - m.x, p.z - m.z) : 99 })
    ok('nobody gets further than the chain', d < 7.6, d)
    await B.evaluate(() => { __game.input.move.z = 0 })
    return [A, B]
  },

  async hyper(b) {
    const { A, B } = await start(b, { mode: 'hyper', difficulty: 'easy', monsters: 2 })
    const speed = await A.evaluate(async () => {
      let moved = 0
      __game.net.room.onMessage('correct', () => moved++)
      __game.view.syncYaw(-Math.PI / 2 - Math.PI)
      const at = { x: -9, y: 0, z: 14 }
      __game.send('test', { place: [at.x, 0, at.z], st: 0 })
      await new Promise((r) => setTimeout(r, 150))
      __game.control.teleport(at, 0, { look: false })
      __game.view.syncYaw(-Math.PI / 2 - Math.PI)
      await new Promise((r) => setTimeout(r, 200))
      const p = __game.player.position
      __game.input.move.z = 1
      await new Promise((r) => setTimeout(r, 500))
      const [x, z, t] = [p.x, p.z, performance.now()]
      await new Promise((r) => setTimeout(r, 900))
      const v = Math.hypot(p.x - x, p.z - z) / ((performance.now() - t) / 1000)
      __game.input.move.z = 0
      await new Promise((r) => setTimeout(r, 300))
      return { v, moved, pace: __game.tune.pace }
    })
    ok('30 % faster, and the server agrees', speed.pace === 1.3 && speed.v > 6.6 && speed.v < 7.9 && speed.moved === 0, speed)
    return [A, B]
  },
}

const b = await launch()
for (const name of args.length ? args : Object.keys(T)) {
  console.log(`\n${name}`)
  try {
    const pages = await T[name](b)
    ok('no console errors', pages.every((p) => !p.errors.length), pages.map((p) => p.errors))
    for (const p of pages) await p.browserContext().close()
  } catch (e) {
    ok(`${name} ran to the end`, false, e.message.slice(0, 300))
    for (const c of b.browserContexts().slice(1)) await c.close().catch(() => {})
  }
}
await b.close()
console.log(bad ? `\n${bad} FAILED` : '\nall ok')
process.exit(bad ? 1 : 0)
