// Bloxity integration, against a stand-in for the SDK that records every call. Avatar files,
// emotes and walks come from Bloxity's real public CDN. `npm run test:bloxity [outDir]`
// (needs the dev server and the game server with HOF_TEST=1).
import { launch, sleep, URL_ } from './lib.mjs'
const out = process.argv[2]
const api = 'https://api.bloxity.io/v1/avatar'
const get = async (p) => (await fetch(api + p)).json()
const pick = {}
for (const [type, field] of [['hat', 'hatId'], ['hair', 'hairId'], ['mask', 'maskId'], ['back', 'backId'], ['neck', 'neckId'], ['chest', 'chestId'], ['waist', 'waistId'], ['hand', 'handId'], ['shoes', 'shoesId'], ['shirt', 'shirtId'], ['pants', 'pantsId'], ['face', 'faceId'], ['skin', 'skinId']]) {
  const items = (await get(`/items?type=${type}&limit=6`)).items ?? []
  const it = items.find((i) => i.type === type && !i.default && !(type === 'hat' && i.forceHeadId))
  if (it) pick[field] = it.id
}
const emotes = (await get('/emotes')).emotes
const walks = (await get('/walks')).walks
console.log('real items:', Object.keys(pick).join(', '), `| ${emotes.length} emotes, ${walks.length} walks`)

// Runs in the page before the game: window.Legion.SDK with a log.
function fakeSdk(cfg) {
  const log = (window.__sdk = { calls: [], on: {}, countdown: null, dead: false })
  const rec = (name, ret) => (...a) => { log.calls.push([name, ...a.map((x) => (typeof x === 'function' ? 'fn' : x))]); return typeof ret === 'function' ? ret(...a) : ret }
  const sub = (key, now) => (...a) => { const fn = a.at(-1); (log.on[key] ??= []).push(fn); now?.(fn, ...a); return () => {} }
  const user = cfg.user ? { _id: cfg.user, username: `u_${cfg.user}`, displayName: `Player ${cfg.user}` } : null
  window.Legion = { SDK: {
    init: rec('init'), environment: () => ({ env: 'prod', apiUrl: 'https://api.bloxity.io', playUrl: 'https://play.bloxity.io', portalUrl: 'https://bloxity.io', staticUrl: 'https://static.bloxity.io' }),
    auth: { getUser: () => user, getGuest: () => null, getToken: () => (user ? `tok-${cfg.user}` : ''), onUserChanged: sub('user', (fn) => { fn(null); setTimeout(() => fn(user), 80) }), showAuthPopup: rec('showAuthPopup'), logout: rec('logout') },
    settings: { listen: (k, fn) => { (log.on[`set:${k}`] ??= []).push(fn); fn(''); return () => {} }, triggerAll: rec('triggerAll') },
    avatar: { getEquipped: () => cfg.equipped, getProportions: () => cfg.proportions, onAvatarChanged: sub('avatar'), onProportionsChanged: sub('proportions'), getSkinTextureUrl: () => null, getSkinTextureUrlFor: () => null, getAccessorySlots: () => null, getAccessoryUrls: () => null, getOutfitKey: () => 'o1', getWalkById: async (id) => cfg.walks.find((w) => w.id === id) ?? null, getCharacterFor: async () => null },
    character: { canDress: rec('canDress', false) },
    game: { loadingStep: rec('loadingStep'), loadingEnd: rec('loadingEnd'), gameplayStart: rec('gameplayStart'), gameplayEnd: rec('gameplayEnd'), registerFeature: rec('registerFeature'), updateRoom: rec('updateRoom'), playerJoined: rec('playerJoined'), playerInRoom: rec('playerInRoom') },
    player: { onEvent: sub('event') },
    chat: { onMessage: sub('chat'), bubbleText: (m) => m.text, bubbleSeconds: 4, attachBubble: rec('attachBubble', (T, o, t) => { log.bubble = [o.type, t]; return { remove() {} } }) },
    ads: { onBreakStart: sub('breakStart'), onBreakEnd: sub('breakEnd'), declareScreens: rec('declareScreens'), screen: rec('screen', { hide() {} }), hideScreen: rec('hideScreen'), isAvailable: () => true, showRewarded: rec('showRewarded', async () => ({ status: 'completed', rewardToken: 'x' })) },
    videoRewards: { getConfig: async () => ({ revive: { enabled: true, perRun: 1 } }), watchRevive: rec('watchRevive', async () => ({ status: 'skipped' })) },
    deathScreen: { show: rec('deathShow', () => { log.dead = true; let n = 3; const cbs = []; const t = setInterval(() => { n--; cbs.forEach((f) => f(n)); if (n <= 0) clearInterval(t) }, 300); return { onCountdown: (f) => { cbs.push(f); f(n) }, respawn: () => { log.calls.push(['deathRespawn', n]); return n <= 0 } } }), hide: rec('deathHide') },
    leaderboard: { define: rec('define') },
    net: { resolveEndpoint: rec('resolveEndpoint', async () => ({ endpoint: 'ws://localhost:2567', roomId: 'relay7', cold: false })) },
    portal: { showMenu: rec('showMenu'), requestFullscreen: rec('fs'), exitFullscreen: rec('fsx') },
    ui: { onReservedAreasChange: (fn) => { fn([{ id: 'toolbar', left: 0, top: 0, width: 330, height: 60 }, { id: 'chat', left: 0, top: 60, width: 368, height: 180 }]); return () => {} } },
  } }
}
const b = await launch()
const errors = []
async function page(cfg, { block = false, query = '' } = {}) {
  const ctx = await b.createBrowserContext()
  const p = await ctx.newPage()
  await p.setViewport({ width: 1100, height: 620 })
  p.on('pageerror', (e) => errors.push(e.message))
  await p.setRequestInterception(true)
  p.on('request', (r) => (r.url().startsWith('https://sdk.bloxity.io') || (block && /bloxity\.io/.test(r.url())) ? r.abort() : r.continue()))
  if (!block) await p.evaluateOnNewDocument(fakeSdk, cfg)
  await p.goto(`${URL_}/?${query}`)
  await p.waitForFunction('window.__game?.player', { timeout: 90000 })
  await p.waitForFunction("__game.net.status === 'online'", { timeout: 30000 })
  await p.evaluate(() => { __game.quality.auto = false; __game.tutorial.update = () => {} })
  return p
}
let bad = 0
const t = (name, ok, info = '') => { if (!ok) bad++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${info ? ` (${info})` : ''}`) }
const none = Object.fromEntries(['hatId', 'backId', 'skinId', 'headId', 'torsoId', 'armLId', 'armRId', 'legLId', 'legRId', 'hairId', 'maskId', 'neckId', 'chestId', 'waistId', 'handId', 'shoesId', 'faceId', 'pantsId', 'shirtId', 'characterId', 'walkId'].map((k) => [k, '-1']))
const look = { ...none, ...pick, walkId: walks[0].id }
const A = await page({ user: 'a1', equipped: look, proportions: { height: 1.2, headScale: 1.2, armLength: 1.1 }, walks }, { query: 'server=sdk' })
const calls = (p, n) => p.evaluate((n) => __sdk.calls.filter((c) => c[0] === n), n)
const fire = (p, key, ...a) => p.evaluate((k, a) => __sdk.on[k].forEach((f) => f(...a)), key, a)

const all = await A.evaluate(() => __sdk.calls.map((c) => c[0]))
t('init once with the slug, then loading steps, then loadingEnd', all.filter((c) => c === 'init').length === 1 && all.indexOf('loadingStep') > all.indexOf('init') && all.includes('loadingEnd'))
const feats = (await calls(A, 'registerFeature')).map((c) => c[1])
t('emotes and walks announced before loading', feats.includes('emotes') && feats.includes('walks') && all.indexOf('registerFeature') < all.lastIndexOf('loadingStep'))
t('leaderboards declared', (await calls(A, 'define'))[0]?.[1].length === 4)
t('ad screens declared, gameplay banners off', JSON.stringify((await calls(A, 'declareScreens'))[0][1]) === JSON.stringify({ lobby: {}, panel: {}, results: {}, gameplay: {} }))
t('server found through the matchmaker, never a fixed address', (await calls(A, 'resolveEndpoint'))[0]?.[1] === 'hang-or-fall')
const room = await A.evaluate(() => __game.net.room.roomId)
t('room reported for invites', (await calls(A, 'updateRoom')).some((c) => c[1] === `relay7~${room}`))
t('never opens sign-in itself', !all.includes('showAuthPopup') && !all.includes('logout'))
t('the forged token makes a guest on the server', (await A.evaluate(() => [...__game.net.room.state.players.values()][0].uid)) === '')
t('no gameplay reported in the starting room', !(await calls(A, 'gameplayStart')).length)

const B = await page({ user: '', equipped: { ...none }, proportions: {}, walks }, { query: `roomId=${room}` })
t('?roomId= joins that very room', (await B.evaluate(() => __game.net.room.roomId)) === room)
const items = (p) => p.evaluate(() => { const o = [...__game.others.values()].find((q) => q.name === 'Player a1'); if (!o) return { n: -1 }; let n = 0; let map = false; o.view.model.traverse((q) => { if (q.userData.accessory) n++; if (q.isSkinnedMesh && q.material.map) map = true }); return { n, map, scale: +(o.view.model.scale.y / o.view.model.scale.x).toFixed(2), walk: !!o.view.walk, name: o.name } })
let seen
const wantItems = ['hatId', 'hairId', 'maskId', 'backId', 'neckId', 'chestId', 'waistId'].filter((k) => pick[k]).length + ['handId', 'shoesId'].filter((k) => pick[k]).length * 2
for (let i = 0; i < 60 && (seen?.n !== wantItems || !seen.map); i++) (await sleep(250), (seen = await items(B)))
await sleep(600)
seen = await items(B)
t('others see the whole look: items, skin, body shape, walk', seen.n === wantItems && seen.map && seen.scale === 1.2 && seen.walk, JSON.stringify({ ...seen, wantItems }))

// On a pipe together.
const spot = await A.evaluate(async () => { await __game.loadAround(-60); const n = __game.netAt(-60); const p = n.pipes.find((q) => q.len > 5 && !q.bend && q.A.z < -45 && q.A.z > -70); return { id: p.id, a: n.pointAt(p, 1.6, {}), c: n.pointAt(p, 4.0, {}) } })
const hang = (p, at, s) => p.evaluate(async ([at, s, id]) => { __game.send('test', { place: [at.x, at.y - 2.05, at.z], st: 2, park: true }); await __game.teleport(at.x, at.y - 2.05, at.z); __game.control.hangAt(__game.netAt(at.z).pipes[id], s) }, [at, s, spot.id])
await hang(A, spot.a, 1.6)
await hang(B, spot.c, 4.0)
await B.evaluate(([x, z]) => { const v = __game.player.position; __game.view.syncYaw(Math.atan2(x - v.x, z - v.z)) }, [spot.a.x, spot.a.z])
await sleep(900)
if (out) await B.screenshot({ path: `${out}/look-hang.jpg`, type: 'jpeg', quality: 85 })
t('gameplay reported on the pipes', (await calls(A, 'gameplayStart')).length === 1)

// Emote and chat on the platform.
for (const [p, x] of [[A, 0], [B, 0]]) await p.evaluate(async (z) => { __game.send('test', { place: [2, 0, z], st: 0 }); await __game.teleport(2, 0, z, z < -11 ? 0 : Math.PI) }, p === A ? -14 : -10.8 + x)
await sleep(700)
const emote = emotes.find((e) => /wave/i.test(e.name)) ?? emotes[0]
await fire(A, 'event', 'play_emote', emote.id)
await sleep(900)
t('an emote plays for both', (await A.evaluate(() => !!__game.me.emote)) && (await B.evaluate(() => !![...__game.others.values()].find((q) => q.name === 'Player a1').view.emote)), emote.name)
if (out) await B.screenshot({ path: `${out}/look-emote.jpg`, type: 'jpeg', quality: 85 })
await fire(A, 'event', 'play_emote', 'no-such-emote')
await A.keyboard.down('KeyD'); await sleep(400); await A.keyboard.up('KeyD'); await sleep(300)
t('moving ends the emote; an unknown one is ignored', !(await A.evaluate(() => !!__game.me.emote)))
await fire(A, 'chat', { userId: 'a1', text: 'hello', isLocalPlayer: true })
t('own chat bubble in third person', (await A.evaluate(() => __sdk.bubble?.[1])) === 'hello')

// Ad break: the game holds still and silent, and carries on by itself.
await A.evaluate(() => __game.audio.start())
await sleep(500)
await fire(A, 'breakStart')
await sleep(300)
const during = await A.evaluate(() => ({ frozen: __game.player.frozen, sound: __game.audio.debug().state }))
await fire(A, 'breakEnd')
await sleep(300)
const afterAd = await A.evaluate(() => ({ frozen: __game.player.frozen, sound: __game.audio.debug().state, window: __game.hud.windowOpen }))
t('ad break pauses and mutes, then resumes by itself', during.frozen && during.sound === 'suspended' && !afterAd.frozen && afterAd.sound === 'running' && !afterAd.window, JSON.stringify({ during, afterAd }))

// Settings from the portal.
await fire(A, 'set:master_volume', '20')
await fire(A, 'set:graphics_quality', 'Low')
await fire(A, 'set:show_fps', 'true')
await sleep(200)
t('portal settings apply at once', (await A.evaluate(() => __game.quality.level === 'Low' && !document.querySelector('.perf').hidden)))
await A.keyboard.press('Escape')
t('Esc opens the Bloxity menu', (await calls(A, 'showMenu')).length === 1)
await A.keyboard.press('KeyP')
t('P does nothing in the game', (await calls(A, 'showMenu')).length === 1)

// Death screen with countdown; a skipped video does not revive.
await A.evaluate(() => { __game.send('test', { place: [0, -6.6, -60], st: 0 }) })
await A.evaluate(async () => { await __game.teleport(0, -6.6, -60); __game.send('test', { monster: 0, at: [1.5, -58.5], state: 0 }) })
await A.waitForFunction('!!document.querySelector(".death .again")', { timeout: 15000 })
const early = await A.evaluate(() => { const b = document.querySelector('.again'); return { off: b.disabled, text: b.textContent } })
await A.click('.revive')
await sleep(200)
t('a skipped revive video changes nothing', await A.evaluate(() => __game.run.dead && !document.querySelector('.death').hidden))
await A.waitForFunction('!document.querySelector(".again").disabled', { timeout: 5000 })
await A.click('.again')
await sleep(1300)
t('respawn waits for the countdown, then restarts the run', early.off && /RESPAWN \d/.test(early.text) && (await A.evaluate(() => !__game.run.dead && __game.player.position.z > 0)) && (await calls(A, 'deathRespawn')).every((c) => c[1] <= 0))
await A.evaluate(async () => { __game.send('test', { place: [0, 0, -14], st: 0 }); await __game.teleport(0, 0, -14) })
await sleep(400)
await fire(A, 'event', 'respawn_request')
await sleep(1200)
t("the menu's Reset Character works at once", await A.evaluate(() => __game.player.position.z > 0))

// The look changes in the middle of the game.
await A.evaluate((none) => { __sdk.on.avatar.forEach((f) => f({ ...none })) }, none)
await sleep(1800)
t('taking everything off shows for the others', (await items(B)).n === 0)

const C = await page({}, { block: true })
t('plays with every Bloxity address blocked', await C.evaluate(() => __game.net.status === 'online' && !!__game.me.model))
t('no script errors', errors.length === 0, errors.slice(0, 3).join(' | '))
await b.close()
process.exit(bad ? 1 : 0)
