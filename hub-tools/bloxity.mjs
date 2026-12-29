// The hub inside a stand-in for Bloxity: a fake SDK with exactly the calls documented on
// docs.bloxity.io replaces the real script and writes down what the hub does.
import { launch, sleep, SERVER, URL_ } from './lib.mjs'
const out = process.argv[2]
const FAKE = `(() => {
  const calls = (window.__calls = []); const on = (window.__fire = {})
  const log = (n) => (...a) => { calls.push([n, ...a.map((x) => typeof x === 'function' ? 'fn' : x)]) }
  const sub = (n) => (cb) => { (on[n] ??= new Set()).add(cb); return () => on[n].delete(cb) }
  window.__emit = (n, ...a) => { for (const f of on[n] ?? []) f(...a) }
  const user = { _id: 'abc123', username: 'tester', displayName: 'Tester' }
  let ad = { status: 'completed', rewardToken: 'fake' }
  window.Legion = { SDK: {
    init: log('init'), environment: () => ({ env: 'local', apiUrl: 'http://localhost:9', playUrl: 'http://localhost:9', portalUrl: 'http://localhost:9', staticUrl: 'http://localhost:9' }), onEnvironmentChanged: () => () => {},
    auth: { onUserChanged: (cb) => { setTimeout(() => cb(user)); return () => {} }, getUser: () => user, getToken: () => 'fake-token', getGuest: () => null, isLoggedIn: () => true, showAuthPopup: log('showAuthPopup'), logout: log('logout') },
    avatar: { getEquipped: () => ({ hatId: '-1', walkId: '-1' }), getProportions: () => ({ height: 1.1 }), onAvatarChanged: sub('avatar'), onProportionsChanged: sub('prop'), getOutfitKey: () => 'o1', getSkinTextureUrlFor: () => null, getAccessorySlots: () => [], getAccessoryUrls: () => null, getCharacterFor: async () => null, getWalkById: async () => null },
    character: { canDress: () => false }, chat: { onMessage: sub('chat'), bubbleText: (m) => m.text, bubbleSeconds: 4, attachBubble: (T, target, text) => { calls.push(['attachBubble', text, !!target]) } },
    social: { getFriends: async () => [{ _id: 'f1', username: 'pal', presence: { status: 'online' } }], inviteFriend: async (id) => { calls.push(['inviteFriend', id]); return true }, getInviteFriendsLink: (o) => 'https://example.invalid/?roomId=' + o.roomId },
    settings: { listen: (k, cb) => { calls.push(['listen', k]); (on['s:' + k] ??= new Set()).add(cb); return () => on['s:' + k].delete(cb) }, triggerAll: log('triggerAll'), set: log('settings.set') },
    game: { loadingStep: log('loadingStep'), loadingEnd: log('loadingEnd'), registerFeature: log('registerFeature'), updateRoom: log('updateRoom'), playerJoined: log('playerJoined'), playerInRoom: log('playerInRoom'), gameplayStart: log('gameplayStart'), gameplayEnd: log('gameplayEnd') },
    player: { onEvent: sub('event') }, ads: { onBreakStart: sub('breakStart'), onBreakEnd: sub('breakEnd'), declareScreens: log('declareScreens'), screen: (t) => { calls.push(['screen', t]); return { hide() {} } }, hideScreen: log('hideScreen'), isAvailable: () => true, showRewarded: async (p) => { calls.push(['showRewarded', p]); return ad } },
    leaderboard: { define: log('define') }, badges: { onEarned: sub('badge') }, party: {}, videoRewards: {}, portal: { isInIframe: () => EMB, isEmbeddedInLegion: () => EMB, showMenu: log('showMenu'), requestFullscreen: log('fs'), exitFullscreen: log('fs') },
    ui: { onReservedAreasChange: (cb) => { cb([{ id: 'toolbar', left: 0, top: 0, width: 390, height: 48 }, { id: 'chat', left: 0, top: 48, width: 260, height: 140 }]); return () => {} } },
  } }
})()`
const b = await launch()
let bad = 0
const ok = (n, v, x = '') => { if (!v) bad++; console.log(`${v ? 'ok  ' : 'FAIL'} ${n}`, v ? '' : JSON.stringify(x)) }
async function page(emb, w, h, mobile) {
  const p = await (await b.createBrowserContext()).newPage()
  await p.setViewport({ width: w, height: h, isMobile: mobile, hasTouch: mobile, deviceScaleFactor: mobile ? 2 : 1 })
  p.errors = []
  p.on('pageerror', (e) => { p.errors.push(e.message); console.log('[pageerror]', e.message) })
  await p.setRequestInterception(true)
  p.on('request', (r) => (r.url().includes('sdk.bloxity.io') ? r.respond({ contentType: 'text/javascript', body: FAKE.replaceAll('EMB', String(emb)) }) : r.url().includes('localhost:9/') ? r.abort() : r.continue()))
  await p.goto(`${URL_}/?hub&server=${SERVER}&player=blx${Math.random().toString(36).slice(2, 9)}`)
  await p.waitForFunction("window.__hub?.net.status === 'online' && __hub.store.ready", { timeout: 40000 })
  await sleep(500)
  return p
}
const A = await page(true, 390, 844, true)
const calls = (p) => p.evaluate(() => window.__calls)
const c = await calls(A)
const has = (n, f = () => true) => c.some((x) => x[0] === n && f(x))
ok('init once with the slug', c.filter((x) => x[0] === 'init').length === 1 && has('init', (x) => x[1].gameSlug === 'hang-or-fall'))
ok('emotes and walks announced before loading', c.findIndex((x) => x[0] === 'registerFeature') < c.findIndex((x) => x[0] === 'loadingEnd') && has('registerFeature', (x) => x[1] === 'walks'))
ok('loading steps, then loadingEnd once', has('loadingStep') && c.filter((x) => x[0] === 'loadingEnd').length === 1)
ok('only gameplay declared, no banner screen reported', has('declareScreens', (x) => Object.keys(x[1]).join() === 'gameplay') && !has('screen', () => true))
ok('room reported for friends', has('updateRoom', (x) => x[1].length > 4), c.filter((x) => x[0] === 'updateRoom'))
const define = c.filter((x) => x[0] === 'define').at(-1)?.[1] ?? []
ok('leaderboards defined, at most ten', define.length <= 10 && define.some((d) => d.id === 'hub_escapes') && new Set(define.map((d) => d.id)).size === define.length, define.map((d) => d.id))
ok('no Settings or Invite button inside Bloxity', await A.evaluate(() => !document.querySelector('.set, .invite') && !!document.querySelector('.stats')))
ok('no sign-in or sign-out inside Bloxity', !has('showAuthPopup') && !has('logout'))
const areas = await A.evaluate(() => [...document.querySelectorAll('.hud-in button, .hud-in .purse')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && ((r.top < 48) || (r.left < 260 && r.top < 188)) }).map((e) => e.className))
ok('HUD keeps out of toolbar and chat (phone)', !areas.length, areas)
await A.evaluate(() => __hub.windows.open('stats'))
ok('windows report no ad screen; reduced motion lives in Stats there', await A.evaluate(() => !__calls.some((x) => x[0] === 'screen') && !!document.querySelector('[data-act="calm"]')))
await A.evaluate(() => __hub.windows.close())
await A.mouse.click(200, 500)
await A.evaluate(() => __hub.audio.start()); await sleep(900)
await A.evaluate(() => __emit('breakStart', { kind: 'midroll' })); await sleep(350)
ok('an ad pauses control and sound', await A.evaluate(() => !__hub.input.state.enabled && __hub.audio.debug().state === 'suspended'), await A.evaluate(() => __hub.audio.debug()))
await A.evaluate(() => __emit('breakEnd', {})); await sleep(350)
ok('... and everything carries on by itself', await A.evaluate(() => __hub.input.state.enabled && __hub.audio.debug().state === 'running'))
await A.evaluate(() => __emit('chat', { isLocalPlayer: true, text: 'hi', userId: 'abc123' }))
ok('chat bubble over the head', (await calls(A)).some((x) => x[0] === 'attachBubble' && x[1] === 'hi' && x[2]))
await A.evaluate(() => { __hub.player.place(3, 0, 5); __emit('event', 'respawn_request') }); await sleep(200)
ok('Reset Character', await A.evaluate(() => Math.hypot(__hub.player.p.x, __hub.player.p.z - 2) < 0.5))
await A.keyboard.press('Escape')
ok('Esc with nothing open: the portal menu', (await calls(A)).some((x) => x[0] === 'showMenu'))
await A.evaluate(() => { for (const f of [...(window.__fire['s:music_volume'] ?? [])]) f('10') })
ok('Bloxity volume arrives', await A.evaluate(() => __hub.settings.music <= 10), await A.evaluate(() => __hub.settings))
await A.evaluate(() => __hub.windows.open('coins'))
const coins = await A.evaluate(() => __hub.store.coins)
await A.evaluate(() => document.querySelector('[data-act="video"]').click()); await sleep(1500)
ok('a forged video token pays nothing', (await calls(A)).some((x) => x[0] === 'showRewarded' && x[1] === 'coins') && coins === await A.evaluate(() => __hub.store.coins))
if (out) await A.screenshot({ path: `${out}/embedded-phone.jpg`, type: 'jpeg', quality: 80 })
const B = await page(false, 900, 600, false)
await B.evaluate(() => __hub.windows.open('friends')); await sleep(300)
await B.evaluate(() => document.querySelector('[data-invite="f1"]').click()); await sleep(200)
ok('outside Bloxity: friends can be invited', (await calls(B)).some((x) => x[0] === 'inviteFriend' && x[1] === 'f1'))
ok('no errors', !A.errors.length && !B.errors.length, [...A.errors, ...B.errors])
await b.close()
console.log(bad ? `${bad} FAILED` : 'all passed')
process.exit(bad ? 1 : 0)
