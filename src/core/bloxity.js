// The Bloxity (Legion) SDK facade: https://docs.bloxity.io/#html5. Every SDK call in the game
// goes through here and none may throw: with sdk.bloxity.io blocked the game stays fully
// playable. Bloxity draws the menu, chat, emotes, invites, avatar editor, leaderboards and
// sign-in itself; the game never builds those buttons.
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { DEV_MODE, GAME_SLUG, GAME_TITLE, SETTINGS, coerceSetting } from '../config.js'
import { BOARDS } from '../shared/rules.js'

export function sdk() {
  if (DEV_MODE) return null
  return (typeof window !== 'undefined' && window.Legion?.SDK) || null
}
// Runs an SDK call; anything that goes wrong gives `fallback`.
function safe(fn, fallback = null) {
  try {
    const s = sdk()
    return s ? fn(s) ?? fallback : fallback
  } catch {
    return fallback
  }
}

// --- Environment: told by the platform, never guessed -----------------------------------------
const PROD = { env: 'prod', apiUrl: 'https://api.bloxity.io', playUrl: 'https://play.bloxity.io', portalUrl: 'https://bloxity.io', staticUrl: 'https://static.bloxity.io' }
export function environment() {
  const told = safe((s) => s.environment?.()) ?? (typeof window !== 'undefined' ? window.BLOXITY_ENV : null)
  return told?.apiUrl ? told : PROD
}

// --- State and listeners ---------------------------------------------------------------------------
export const settings = {}
for (const key of Object.keys(SETTINGS)) settings[key] = coerceSetting(key, SETTINGS[key].def)
// `ready` flips once it is clear whether somebody is signed in.
export const authState = { ready: false, user: null, guest: null }

let latestEquipped = null
let latestProportions = null
const lists = { avatar: new Set(), proportions: new Set(), auth: new Set(), setting: new Set(), respawn: new Set(), emote: new Set(), chat: new Set(), breakStart: new Set(), breakEnd: new Set(), menu: new Set() }
const unsubscribers = []
function emit(name, ...args) {
  for (const fn of lists[name]) {
    try {
      fn(...args)
    } catch (err) {
      console.warn('[bloxity] listener threw', err)
    }
  }
}
const listener = (name) => (fn) => { lists[name].add(fn); return () => lists[name].delete(fn) }
export const onAvatarChanged = listener('avatar') // may fire twice per change: keep handlers idempotent
export const onProportionsChanged = listener('proportions')
export const onSetting = listener('setting') // fn(key, value), value already coerced
export const onRespawnRequest = listener('respawn') // the portal menu's "Reset character"
export const onEmote = listener('emote') // fn(emoteId)
export const onChat = listener('chat') // fn(message)
export const onBreakStart = listener('breakStart') // an ad starts: pause, mute
export const onBreakEnd = listener('breakEnd')
export function subscribeAuth(fn) {
  lists.auth.add(fn)
  fn(authState)
  return () => lists.auth.delete(fn)
}

// --- Sign-in -----------------------------------------------------------------------------------------
// The SDK reports a null user first and the real one after the portal answered, so "nobody"
// only counts after a grace period.
let settleTimer = null
function settle() {
  settleTimer = null
  if (authState.ready) return
  authState.ready = true
  emit('auth', authState)
}
function onUser() {
  const user = safe((s) => s.auth.getUser())
  latestEquipped = latestProportions = null
  if (user || authState.ready) {
    clearTimeout(settleTimer)
    settleTimer = null
    authState.ready = true
  } else settleTimer ??= setTimeout(settle, 2500)
  authState.user = user
  authState.guest = user ? null : safe((s) => s.auth.getGuest?.())
  emit('auth', authState)
}
export const authReady = () => new Promise((resolve) => {
  if (authState.ready) return resolve()
  const off = subscribeAuth((s) => s.ready && (resolve(), setTimeout(() => off?.())))
})
export const getToken = () => safe((s) => s.auth.getToken?.(), '') || ''
export function displayName() {
  const u = authState.user ?? authState.guest
  return u?.displayName || u?.username || u?.name || ''
}

// --- Start ----------------------------------------------------------------------------------------------
let initialised = false
export function init() {
  if (initialised) return
  initialised = true
  const SDK = sdk()
  if (!SDK) {
    console.info(DEV_MODE ? '[bloxity] VITE_DEV_MODE: SDK skipped' : '[bloxity] SDK not loaded: playing without it')
    authState.ready = true
    emit('auth', authState)
    return
  }
  const sub = (fn) => { const off = safe(fn); if (typeof off === 'function') unsubscribers.push(off) }
  try {
    SDK.init({ gameSlug: GAME_SLUG })
  } catch (err) {
    console.warn('[bloxity] init failed; playing without the SDK', err)
    authState.ready = true
    return emit('auth', authState)
  }
  safe((s) => s.game.loadingStep(`Loading ${GAME_TITLE}`))
  // Announced at start-up, before anything loads: Bloxity shows its emote button only then.
  safe((s) => s.game.registerFeature?.('emotes'))
  safe((s) => s.game.registerFeature?.('walks'))
  for (const key of Object.keys(SETTINGS)) sub((s) => s.settings.listen(key, (raw) => {
    const next = coerceSetting(key, raw)
    if (settings[key] === next) return
    settings[key] = next
    emit('setting', key, next)
  }))
  safe((s) => s.settings.triggerAll?.())
  sub((s) => s.auth.onUserChanged(onUser))
  sub((s) => s.avatar.onAvatarChanged?.((equipped) => {
    if (equipped && typeof equipped === 'object') latestEquipped = equipped // newer than getEquipped()
    emit('avatar')
  }))
  sub((s) => s.avatar.onProportionsChanged?.((p) => {
    if (p && typeof p === 'object') latestProportions = p
    emit('proportions')
  }))
  sub((s) => s.player.onEvent((event, data) => {
    if (event === 'respawn_request') emit('respawn')
    else if (event === 'play_emote' && typeof data === 'string') emit('emote', data)
    else if (event === 'pointer_lock_changed') emit('menu', data)
  }))
  sub((s) => s.chat?.onMessage?.((m) => emit('chat', m)))
  sub((s) => s.ads?.onBreakStart?.(() => { adBreak = true; emit('breakStart') }))
  sub((s) => s.ads?.onBreakEnd?.(() => { adBreak = false; emit('breakEnd') }))
  safe((s) => s.ads?.declareScreens?.({ gameplay: {} })) // no banners while playing
  safe((s) => s.leaderboard?.define?.(BOARDS))
}
let adBreak = false
export const inAdBreak = () => adBreak

export const loadingStep = (text) => { safe((s) => s.game.loadingStep(text)) }
let announced = false
export function notifyReady() {
  if (announced) return
  announced = true
  safe((s) => s.game.loadingEnd())
}
// Playing or not (starting room, death screen): Bloxity times its ads by this.
let playing = false
export function setGameplay(on) {
  if (on === playing) return
  playing = on
  safe((s) => (on ? s.game.gameplayStart() : s.game.gameplayEnd()))
}
export function teardown() {
  setGameplay(false)
  for (const off of unsubscribers.splice(0)) {
    try {
      off()
    } catch {
      // Leaving anyway.
    }
  }
}

// --- Looks -------------------------------------------------------------------------------------------------
export const getEquippedAvatar = () => latestEquipped ?? safe((s) => s.avatar.getEquipped())
export const getProportions = () => {
  const now = safe((s) => s.avatar.getProportions())
  return latestProportions ? { ...now, ...latestProportions } : now
}
export const getSkinTextureUrl = () => safe((s) => s.avatar.getSkinTextureUrl?.())
export const getSkinTextureUrlFor = (equipped) => safe((s) => s.avatar.getSkinTextureUrlFor?.(equipped))
export const accessorySlots = () => safe((s) => s.avatar.getAccessorySlots?.())
export const accessoryUrls = (field, id) => safe((s) => s.avatar.getAccessoryUrls?.(field, id))
export const accessoryMatrix = (character, bone) => safe((s) => s.avatar.characterAccessoryMatrix?.(character, bone))
export const getCharacterFor = async (equipped) => {
  try {
    return (await sdk()?.avatar.getCharacterFor?.(equipped)) ?? null
  } catch {
    return null
  }
}
export const getWalkById = async (id) => {
  try {
    return id && id !== '-1' ? ((await sdk()?.avatar.getWalkById?.(id)) ?? null) : null
  } catch {
    return null
  }
}
// What the other players need to draw this one: ids only, never URLs.
export function ownLook() {
  const equipped = getEquippedAvatar()
  if (!equipped) return ''
  const ids = Object.fromEntries(Object.entries(equipped).filter(([k, v]) => /Id$/.test(k) && v != null && v !== '' && v !== '-1' && v !== 'undefined').map(([k, v]) => [k, String(v).slice(0, 64)]))
  const p = getProportions()
  const proportions = p && Object.fromEntries(Object.entries(p).filter(([, v]) => Number.isFinite(v)).map(([k, v]) => [k, Math.round(v * 1000) / 1000]))
  const key = safe((s) => s.avatar.getOutfitKey?.(), '')
  const text = JSON.stringify({ equipped: ids, proportions, ...(typeof key === 'string' && key && { key }) })
  return text.length <= 3000 ? text : ''
}
// Bloxity's platform character kit, when it is switched on for this game. Null = dress by hand.
export async function dressCharacter(root, key) {
  try {
    const kit = sdk()?.character
    if (!key || !kit?.canDress?.(key)) return null
    return await kit.dress({ THREE, GLTFLoader, root, outfitKey: key })
  } catch {
    return null
  }
}

// --- Chat bubbles --------------------------------------------------------------------------------------------
export function chatBubble(target, message) {
  safe((s) => s.chat.attachBubble(THREE, target, s.chat.bubbleText(message)))
}

// --- Ads: Bloxity runs them, the game only asks ------------------------------------------------------------------
export const canWatchAd = () => safe((s) => s.ads?.isAvailable?.(), false) === true
export async function watchAd(placement) {
  try {
    return (await sdk()?.ads.showRewarded(placement)) ?? { status: 'blocked' }
  } catch {
    return { status: 'error' }
  }
}
export async function reviveConfig() {
  try {
    return (await sdk()?.videoRewards?.getConfig?.()) ?? null
  } catch {
    return null
  }
}
export async function watchRevive() {
  try {
    const v = sdk()?.videoRewards
    return v?.watchRevive ? await v.watchRevive() : await watchAd('revive')
  } catch {
    return { status: 'error' }
  }
}
// The game shows no banner ads: no screen is ever reported to Bloxity (that is what opens them),
// and whatever is up is taken down on each change of 'lobby' | 'panel' | 'results' | 'gameplay'.
let screen = ''
export function setScreen(type) {
  if (type === screen) return
  screen = type
  safe((s) => s.ads?.hideScreen?.())
}
// The death screen countdown. Without Bloxity: may respawn at once.
export function openDeathScreen() {
  const death = safe((s) => s.deathScreen?.show?.())
  return {
    onCountdown(fn) {
      if (typeof death?.onCountdown !== 'function') return void fn(0)
      try {
        death.onCountdown(fn)
      } catch {
        fn(0)
      }
    },
    respawn() {
      try {
        return death?.respawn ? death.respawn() === true : true
      } catch {
        return true
      }
    },
  }
}
export const hideDeathScreen = () => { safe((s) => s.deathScreen?.hide?.()) }

// --- Game server (Bloxity matchmaker) --------------------------------------------------------------------------------
export const canResolveServer = () => typeof safe((s) => s.net?.resolveEndpoint) === 'function'
// Every endpoint is pinned to one server: make a new Client for each.
export async function resolveServerEndpoint() {
  const { endpoint, roomId, cold } = await sdk().net.resolveEndpoint(GAME_SLUG)
  if (cold) console.info('[net] waking up a server...')
  return { endpoint, relayRoomId: roomId }
}
// ?roomId= of the page: the "Join" button on the game page (a bare room id) or a friend's
// invite ("<relay>~<room>", what updateRoom reported).
export function launchRoomId() {
  try {
    return new URLSearchParams(location.search).get('roomId') || ''
  } catch {
    return ''
  }
}
// Joins one certain room. A relay id only leads to a server while somebody is connected through
// it: when a team leaves the hub, the hub's relay id is dead although the server and the team's
// room are alive. So the server is looked up again when the known way in is closed.
//   join(place)  makes the connection; REFUSED (4403) means the room was found and said no
//   mine         a seat is waiting there: also look on servers that do not list the room (runs are private)
export async function joinRoom(id, join, { mine = false } = {}) {
  const [relay, roomId] = id.includes('~') ? id.split('~', 2) : ['', id]
  const play = environment().playUrl.replace(/\/$/, '')
  let rooms = []
  const at = (r) => ({ endpoint: r.joinUrl, relayRoomId: r.relayRoomId })
  const ways = [
    async () => (relay ? [{ endpoint: `${play.replace(/^http/i, 'ws')}/v1/ws/${encodeURIComponent(relay)}`, relayRoomId: relay }] : []),
    async () => {
      const res = await fetch(`${play}/v1/dir/${encodeURIComponent(GAME_SLUG)}/list`)
      rooms = (res.ok && (await res.json())?.rooms) || []
      return rooms.filter((r) => r.colyseusRoomId === roomId && (mine || (!r.locked && r.players < r.maxPlayers))).map(at)
    },
    ...(mine ? [async () => [await resolveServerEndpoint()], async () => rooms.slice(0, 8).map(at)] : []),
  ]
  const tried = new Set()
  let last = new Error('room not found')
  for (const way of ways) {
    try {
      for (const place of await way()) {
        if (!place.endpoint || tried.has(place.endpoint)) continue
        tried.add(place.endpoint)
        try {
          return { room: await join({ ...place, roomId }), relayRoomId: place.relayRoomId }
        } catch (err) {
          if (err?.code === 4403) throw err
          last = err
        }
      }
    } catch (err) {
      if (err?.code === 4403) throw err
      last = err
    }
  }
  throw last
}
export const updateRoom = (roomId) => { safe((s) => s.game.updateRoom?.(roomId)) }
export const announceJoined = (name) => { safe((s) => s.game.playerJoined?.(name)) }
export const announceInRoom = (name) => { safe((s) => s.game.playerInRoom?.(name)) }

// --- Portal ----------------------------------------------------------------------------------------------------------------
export const showMenu = () => { safe((s) => s.portal.showMenu(true)) }
export const requestFullscreen = (on) => { safe((s) => (on ? s.portal.requestFullscreen() : s.portal.exitFullscreen())) }

// Where Bloxity draws over the game: the toolbar in the top-left corner and the chat under it,
// as [{ id, left, top, width, height }] in CSS pixels, now and on every change. Without the SDK
// the same default footprint is used, so the layout never depends on it.
export function onReservedAreas(fn) {
  const off = safe((s) => s.ui?.onReservedAreasChange?.((areas) => fn(Array.isArray(areas) ? areas : [])))
  if (typeof off === 'function') return off
  const update = () => fn(estimatedAreas(innerWidth, innerHeight))
  addEventListener('resize', update)
  update()
  return () => removeEventListener('resize', update)
}
function estimatedAreas(w, h) {
  const compact = w < 640 || h <= 500
  const bar = 16 + (w < 640 ? 32 : w < 768 ? 40 : 44)
  const chat = compact ? Math.min(w * 0.7, 260) : Math.min(w * 0.8, 360)
  return [
    { id: 'toolbar', left: 0, top: 0, width: Math.min(w, w < 480 ? w : 330), height: bar },
    { id: 'chat', left: 0, top: bar, width: Math.round(chat + 8), height: compact ? 140 : 180 },
  ]
}
