// The hub: builds the hall, connects, runs the frame loop, and takes itself apart completely
// when a run starts. createHub() resolves once it can be played; done resolves when it is over,
// with { run, address } of the run to enter.
import { skipFrame } from '../core/quality.js'
import { nextStage } from '../shared/stages.js'
import { PerspectiveCamera, Raycaster, SRGBColorSpace, Vector2, WebGLRenderer } from 'three'
import * as bloxity from '../core/bloxity.js'
import { CharacterView } from '../avatar/characterView.js'
import { loadEmotes } from '../avatar/clips.js'
import { loadLook } from '../avatar/look.js'
import { ST } from '../shared/rules.js'
import { createAudio } from './audio/audio.js'
import { createNet } from './net/net.js'
import { createPlayers, freeView } from './net/players.js'
import * as platform from './platform.js'
import { createInput } from './player/input.js'
import { createCamera, createPlayer } from './player/player.js'
import { createQuality, followBloxity, onSettings, settings } from './settings.js'
import { HALL, PADS, stallAt } from './shared/layout.js'
import { H2S, PAD, S2H } from './shared/protocol.js'
import { STUB_KEY } from './stub.js'
import { createPartyWindow } from './ui/createParty.js'
import { createRoot } from './ui/dom.js'
import { createHud } from './ui/hud.js'
import { createWindows } from './ui/windows.js'
import { padColor } from './world/pads.js'
import { createWorld } from './world/world.js'

const DEV = import.meta.env.DEV
const pause = (ms = 0) => new Promise((r) => setTimeout(r, ms))

export async function createHub({ progress = () => {}, wanted = '' } = {}) {
  const off = [] // everything to undo
  const stop = new AbortController()
  const on = (t, type, fn, o = {}) => t.addEventListener(type, fn, { signal: stop.signal, ...o })
  // Timers end with the hub: a waiting one would keep the whole hall in memory.
  const timers = new Set()
  const later = (fn, ms) => { const t = setTimeout(() => { timers.delete(t); if (!over) fn() }, ms); timers.add(t) }
  let finish
  const done = new Promise((r) => { finish = r })
  let over = false

  progress(0.12, 'Opening the hall')
  await Promise.all([document.fonts.load("40px 'Luckiest Guy'"), document.fonts.load("600 40px 'Fredoka Hub'")]).catch(() => {})

  // --- Picture --------------------------------------------------------------------------------------
  const quality = createQuality(() => resize())
  const renderer = new WebGLRenderer({ antialias: quality.level === 'High', powerPreference: 'high-performance', alpha: false })
  renderer.outputColorSpace = SRGBColorSpace
  renderer.info.autoReset = false
  const canvas = renderer.domElement
  canvas.className = 'hub-canvas'
  document.body.prepend(canvas)
  on(canvas, 'webglcontextrestored', () => location.reload())
  const camera = new PerspectiveCamera(62, 1, 0.1, 75)
  const cam = createCamera(camera)
  await pause()
  const world = await createWorld(quality.preset, async (p) => { progress(p, 'Hanging the monster'); await pause() })

  // --- Interface ---------------------------------------------------------------------------------------
  const root = createRoot()
  const audio = createAudio({ mobile: matchMedia('(pointer: coarse)').matches })
  audio.preload()
  const sound = (n, o) => audio.play(n, o)
  const store = { ready: false, coins: 0, save: null, signedIn: false, kept: true, stats: {}, day: 0, last: null, shown: null }
  const net = createNet({ wanted, options: () => ({ token: bloxity.getToken(), name: bloxity.displayName(), avatar: bloxity.ownLook(), dev: platform.devId() }) })
  let covered = false
  const shot = root.querySelector('.shot')
  const answers = new Map()
  let asked = 0
  // A question to the server with exactly one answer.
  const ask = (type, data) => new Promise((resolve) => {
    const n = ++asked
    const timer = setTimeout(() => { answers.delete(n); resolve({ ok: false, reason: 'error' }) }, 9000)
    answers.set(n, (a) => { clearTimeout(timer); resolve(a) })
    if (!net.send(type, { ...data, n })) { clearTimeout(timer); answers.delete(n); resolve({ ok: false, reason: 'offline' }) }
  })

  const hud = createHud(root, {
    store, sound, hideDuplicates: platform.hidesDuplicates(),
    open: (id) => windows.open(id),
    leave: () => net.send(H2S.leave),
    start: () => net.send(H2S.start),
  })
  const common = {
    store, sound, net, ask, cover, counter: hud.counter, purse: hud.purse, bump: hud.bump, toast: hud.toast,
    onOpen() {
      input.enable(false)
      screen()
    },
    onClose(id) {
      input.enable(true)
      screen()
      if (id === 'result') { store.shown = null; net.send(H2S.seen) }
      canvas.focus?.()
    },
    celebrate(kind) {
      const p = player.p
      if (kind !== 'refill') world.fx.confetti(p.x, p.y + 1.6, p.z, 26)
    },
  }
  const windows = createWindows(root, common)
  const create = createPartyWindow(root, common)
  const screen = () => bloxity.setScreen(windows.id ? 'panel' : 'lobby')

  // The world behind a window is one small blurred picture, drawn once: no live blur, and
  // nothing to render while the window is open.
  function cover(yes) {
    if (yes === covered) return
    if (yes) {
      renderer.render(world.scene, camera)
      // Shrunk in two steps (no jagged edges); the stylesheet blurs the still picture once.
      const w = 192
      const h = Math.max(48, Math.round((w * innerHeight) / innerWidth))
      const half = document.createElement('canvas')
      half.width = w * 3
      half.height = h * 3
      half.getContext('2d').drawImage(canvas, 0, 0, half.width, half.height)
      shot.width = w
      shot.height = h
      const g = shot.getContext('2d')
      g.imageSmoothingQuality = 'high'
      g.drawImage(half, 0, 0, w, h)
    }
    covered = yes
    root.classList.toggle('covered', yes)
    quality.hold(1.5)
  }

  function resize() {
    if (over) return
    const w = innerWidth
    const h = innerHeight
    renderer.setPixelRatio(quality.ratio())
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    cam.portrait(h > w)
    world.fx.setScale(h * quality.ratio() * 0.83)
    const touch = matchMedia('(pointer: coarse)').matches || document.documentElement.classList.contains('hub-touch')
    const pt = h > w
    const ls = w >= h && h < 520
    root.classList.toggle('pt', pt)
    root.classList.toggle('ls', ls)
    root.classList.toggle('tc', touch)
    root.classList.toggle('short', pt ? h < 620 : h < 345)
    // Bloxity's toolbar and one row of buttons do not fit next to each other.
    root.classList.toggle('under', ls && w < 760 && platform.embedded())
    const k = pt ? Math.min(w / (w < 600 ? 620 : 780), h / 1000) : Math.min(w / 1560, h / 900)
    root.style.setProperty('--k', Math.max(pt ? 0.56 : 0.64, Math.min(1.3, k)).toFixed(3))
  }
  on(window, 'resize', resize)
  on(window, 'orientationchange', () => later(resize, 200))
  window.visualViewport?.addEventListener('resize', resize, { signal: stop.signal })
  // Clear of Bloxity's own toolbar.
  off.push(bloxity.onReservedAreas((areas) => {
    const bar = areas.find((a) => a.id === 'toolbar')
    const inside = platform.embedded()
    root.style.setProperty('--top', inside && bar ? `${Math.round(bar.top + bar.height)}px` : '0px')
  }))

  // --- Input ----------------------------------------------------------------------------------------------
  const ray = new Raycaster()
  const point = new Vector2()
  const input = createInput(canvas, root, {
    onEscape() {
      if (create.isOpen) return create.cancel()
      if (windows.id) return windows.close()
      bloxity.showMenu()
    },
    onWheel: (d) => cam.wheel(d),
    onTap(x, y) {
      point.set((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2)
      ray.setFromCamera(point, camera)
      const hit = ray.intersectObjects(world.boards.hits, false)[0]
      if (hit && world.boards.click(hit)) sound('select')
    },
    onAny: () => audio.start(),
  })
  off.push(onSettings((s) => {
    audio.setVolumes(s.music / 100, s.sfx / 100)
    audio.setMusic(s.music > 0)
    quality.choose(s.quality)
    root.classList.toggle('calm', !!s.calm)
  }), followBloxity())

  // --- The local player ----------------------------------------------------------------------------------------
  const me = new CharacterView()
  world.scene.add(me.group)
  me.group.visible = false
  const player = createPlayer({
    jump: () => { sound('jump', { ch: 'sfx' }); world.fx.puff(player.p.x, player.p.y, player.p.z, 0.8) },
    land: (v) => { if (v > 2) { sound('land', { ch: 'sfx' }); world.fx.puff(player.p.x, player.p.y, player.p.z, Math.min(1.6, v / 5)) } },
    step: (v) => { sound('step', { ch: 'sfx', volume: 0.7 + v * 0.05 }); if (v > 5) world.fx.puff(player.p.x, player.p.y, player.p.z, 0.5) },
  })
  let dress = null
  const wear = async () => {
    dress?.dispose()
    dress = loadLook(me, bloxity.ownLook())
    me.walk = (await bloxity.getWalkById(bloxity.getEquippedAvatar()?.walkId))?.clip ?? null
  }
  me.onModel = () => { me.group.visible = true }
  void wear()
  let lookTimer = 0
  const changed = () => {
    // Bloxity reports a change twice: wait for the last one.
    clearTimeout(lookTimer)
    lookTimer = setTimeout(() => { if (over) return; void wear(); net.send(H2S.look, { avatar: bloxity.ownLook() }) }, 250)
  }
  off.push(bloxity.onAvatarChanged(changed), bloxity.onProportionsChanged(changed))
  const emote = async (view, id) => view.playEmote(id ? (await loadEmotes()).get(id) : null)
  off.push(
    bloxity.onEmote((id) => { if (covered || !player.p.grounded) return; void emote(me, id); net.send(H2S.emote, { id }) }),
    bloxity.onRespawnRequest(() => { player.place(0, 0, 2); net.send(H2S.leave) }),
    bloxity.onChat((m) => {
      if (m.isLocalPlayer) return bloxity.chatBubble(me.group, m)
      for (const r of players.list) if (r.s?.uid && r.s.uid === m.userId) return bloxity.chatBubble(r.view.group, m)
    }),
    bloxity.onBreakStart(() => { ad = true; audio.silence('ad', true); input.enable(false) }),
    bloxity.onBreakEnd(() => { ad = false; audio.silence('ad', false); if (!covered) input.enable(true); quality.hold(3) }),
    platform.onBadge(() => { sound('unlock'); world.fx.confetti(player.p.x, player.p.y + 1.6, player.p.z, 50) }),
  )
  let ad = false

  // --- Everybody else ----------------------------------------------------------------------------------------------
  let joinedAt = 0
  const players = createPlayers(world.scene, {
    joined(r, s) {
      if (performance.now() - joinedAt > 2500) { hud.toast(`${s.name} joined`); bloxity.announceJoined(s.name); audio.playAt('join', r.body.x, 1, r.body.z, { volume: 0.6 }) } else bloxity.announceInRoom(s.name)
    },
    left(r) { if (net.status === 'online') hud.toast(`${r.s?.name ?? 'Somebody'} left`) },
    look: async (r, equipped) => { r.view.walk = (await bloxity.getWalkById(equipped?.walkId))?.clip ?? null },
    emote: (r, id) => void emote(r.view, id),
    step: (r, v) => { if (r.distance < 15) audio.playAt('step', r.body.x, r.body.y, r.body.z, { volume: 0.75 }); if (v > 5) world.fx.puff(r.body.x, r.body.y, r.body.z, 0.4) },
    land: (r) => { audio.playAt('land', r.body.x, r.body.y, r.body.z); world.fx.puff(r.body.x, r.body.y, r.body.z, 0.9) },
  })

  // --- Network -----------------------------------------------------------------------------------------------------------
  let pads = null
  let mine = -1 // the pad I am in
  let members = 0
  let host = ''
  let left = -1
  const nameOf = (id) => net.room?.state?.players?.get(id)?.name ?? ''
  const padAtDoor = (i) => ({ x: PADS[i].side * (HALL.hx - 1.4), z: PADS[i].z })
  function readParty() {
    const s = net.room?.state
    if (!s?.pads) return
    pads = s.pads
    const now = s.players.get(net.id)?.pad ?? -1
    const p = now >= 0 ? pads[now] : null
    const entered = now !== mine
    if (entered) {
      if (now >= 0 && p.st !== PAD.creating && p.host !== net.id) sound('join')
      if (now < 0 && mine >= 0 && !create.isOpen && !leaving) sound('leave')
      mine = now
      members = p?.members.length ?? 0
      left = -1
    } else if (p && p.st !== PAD.creating && p.members.length !== members) {
      if (members) sound(p.members.length > members ? 'join' : 'leave')
      members = p.members.length
    }
    host = p?.host ?? ''
    if (p && p.st === PAD.starting && p.left !== left) { left = p.left; if (left > 0) sound('tick') }
    else if (p && p.st === PAD.waiting && p.left !== left) { left = p.left; if (left <= 3 && left > 0) sound('tick') }
    hud.party(p, now, net.id, nameOf)
  }
  let leaving = false

  net.on('status', (s) => {
    hud.net({ connecting: 'Finding a room…', reconnecting: 'Reconnecting…', offline: 'Offline. Trying again…', online: '' }[s], s !== 'connecting')
    if (s !== 'online') { create.close('offline'); hud.party(null); mine = -1; pads = null }
  })
    .on('joined', () => { joinedAt = performance.now(); players.clear(); quality.hold(3) })
    .on('left', () => { players.clear(); pads = null })
    .on('state', (s) => { if (over) return; players.read(s, net.id); readParty() })
    .on('busy', () => hud.toast('Your friends are in a run. Wait for them here!', 'info'))
    .on('foreign', (id) => { void leave({ run: null, address: id }) })
    .on(S2H.profile, (m) => {
      const first = !store.ready
      Object.assign(store, { ready: true, coins: m.coins, save: m.save, signedIn: m.signedIn, kept: m.kept, stats: m.stats, day: m.day, last: m.last })
      if (first) world.boards.follow(nextStage(m.save), (stage) => net.send(H2S.times, { stage }))
      hud.counter.set(m.coins, first)
      hud.refresh()
      windows.draw()
      if (first && DEV) sendStub()
      if (m.last && !store.shown && !windows.id && !create.isOpen && mine < 0) {
        store.shown = m.last
        windows.result()
        if (m.last.result === 'escaped') { sound('unlock'); world.fx.confetti(player.p.x, 2.2, player.p.z, 80) }
      }
    })
    .on(S2H.answer, (a) => {
      if (a.save) { store.save = a.save; store.coins = a.coins; hud.counter.set(a.coins); hud.refresh() }
      answers.get(a.n)?.(a)
      answers.delete(a.n)
    })
    .on(S2H.coins, (m) => { store.coins = m.coins; hud.counter.set(m.coins); hud.toast(`+${m.gained} coins!`, 'good'); sound('buy'); hud.bump() })
    .on(S2H.create, (m) => { if (windows.id) windows.close(true); create.open(m.left) })
    .on(S2H.cancelled, (m) => create.close(m.reason))
    .on(S2H.notice, (m) => { hud.toast(m.text, m.tone); if (m.tone === 'bad') sound('error') })
    .on(S2H.boards, (b) => world.boards.set(b))
    .on(S2H.fix, ([x, y, z]) => player.place(x / 50, Math.max(0, y / 50), z / 50))
    .on(S2H.times, (m) => world.boards.times(m.stage, m.rows))
    .on(S2H.launch, (m) => { void leave({ run: m.run, address: net.address(m.roomId) }) })
  function sendStub() {
    const raw = sessionStorage.getItem(STUB_KEY)
    if (!raw) return
    sessionStorage.removeItem(STUB_KEY)
    net.send(H2S.dev, { result: JSON.parse(raw) })
  }

  // Party created anywhere: a burst of light at its door.
  const before = PADS.map(() => 0)
  function watchPads() {
    if (!pads) return
    for (let i = 0; i < PADS.length; i++) {
      const st = pads[i]?.st ?? 0
      if (st === before[i]) continue
      const at = padAtDoor(i)
      if (st === PAD.waiting && before[i] === PAD.creating) {
        world.pads.flash(i)
        world.fx.burst(at.x, 0.4, at.z, padColor(pads[i], PADS[i]).getStyle())
        if (i === mine) sound('create')
        else audio.playAt('create', at.x, 1, at.z, { volume: 0.7 })
      }
      if (st === PAD.closed) { world.pads.flash(i); world.fx.burst(at.x, 0.4, at.z, '#5dffb0', 22) }
      before[i] = st
    }
  }

  // --- Frame ---------------------------------------------------------------------------------------------------------------------
  const own = { x: 0, y: 0, z: 0, floor: 0 }
  const bodies = [own]
  const pose = { x: 0, y: 0, z: 0, yaw: 0, state: 0, grounded: true, speed: 0, vy: 0, sway: null, hands: null, climb: 0, pitch: 0 }
  const COLORS = { [PAD.creating]: '#bfe9f0', [PAD.waiting]: '#ffe14a', [PAD.starting]: '#6bf08a', [PAD.closed]: '#6bf08a' }
  const NONE = ['', '#fff']
  const mark = ['', '#fff']
  const status = (s) => {
    const p = s.pad >= 0 ? pads?.[s.pad] : null
    if (!p) return NONE
    mark[0] = p.st === PAD.creating ? 'Creating a party' : p.size === 1 ? 'Going solo' : `${nameOf(p.host) === s.name ? 'Host' : 'Party'} ${p.members.length}/${p.size}`
    mark[1] = COLORS[p.st]
    return mark
  }
  let stall = ''
  let time = 0
  let last = performance.now()
  let launch = 0
  const perf = { fps: 60, ms: 16, calls: 0, tris: 0 }
  function frame(t) {
    const ms = t - last
    if (skipFrame(ms)) return
    last = t
    const dt = Math.min(0.1, Math.max(0.001, ms / 1000))
    time += dt
    quality.sample(ms)
    perf.ms += (ms - perf.ms) * 0.05
    perf.fps = 1000 / perf.ms
    const calm = !!settings.calm
    const p = player.p

    if (!leaving) player.update(dt, input.state, cam.c.yaw, covered || ad)
    net.pose(dt, p, p.grounded ? ST.ground : ST.air)
    // Behind a window the world stands still: only the network and the timers go on.
    if (covered) { players.update(dt, camera, quality.preset, status); world.fx.update(dt, time); watchPads(); return }

    cam.look(input.state.dx, input.state.dy, settings.sensitivity)
    input.state.dx = input.state.dy = 0
    const at = stallAt(p.x, p.z)
    if (at !== stall) {
      stall = at
      if (at && !leaving) windows.open(at)
      if (covered) return
    }
    own.x = p.x
    own.y = p.y
    own.z = p.z
    own.floor = p.floor
    bodies.length = 1
    for (const r of players.list) if (r.track.started) bodies.push(r.body)
    if (leaving) launch = Math.min(1, launch + dt * 1.5)
    const near = Math.max(0, 1 - Math.hypot(Math.abs(p.x) - 4.3, p.z - 16) / 3.4)
    cam.update(dt, p, near, calm, launch)
    camera.updateMatrixWorld()
    Object.assign(pose, { x: p.x, y: p.y, z: p.z, yaw: p.yaw, state: p.grounded ? ST.ground : ST.air, grounded: p.grounded, speed: p.speed, vy: p.vy })
    me.body.visible = cam.c.dist > 1.15
    me.update(dt, pose)
    players.update(dt, camera, quality.preset, status)
    watchPads()
    world.pads.update(dt, time, pads, nameOf, bodies, camera, calm)
    const event = world.monster.update(dt, bodies, calm)
    if (event === 'lean') {
      audio.playAt('growl', 0, 6, HALL.hz)
      audio.playAt('crumble', 0, 5, HALL.hz)
      world.fx.dust(0, 5.2, HALL.hz - 0.4, 14)
      world.startle()
      const d = Math.hypot(p.x, HALL.hz - p.z)
      if (d < 13) cam.shake(0.75 * (1 - d / 15))
    }
    world.fx.shadows(bodies)
    world.update(dt, time, calm)
    audio.listener(camera.position, cam.c.yaw)
    renderer.info.reset()
    renderer.render(world.scene, camera)
    perf.calls = renderer.info.render.calls
    perf.tris = renderer.info.render.triangles
  }

  // --- Leaving for a run ---------------------------------------------------------------------------------------------------------------
  async function leave(to) {
    if (leaving || over) return
    leaving = true
    input.enable(false)
    windows.close(true)
    create.close('created', true)
    cover(false)
    sound('go')
    root.style.transition = 'opacity 0.35s'
    root.style.opacity = 0
    net.remember()
    await pause(settings.calm ? 350 : 750)
    progress(0.05, 'Into the halls')
    document.getElementById('boot')?.classList.remove('done')
    await pause(420)
    await dispose()
    finish(to)
  }
  async function dispose() {
    if (over) return
    over = true
    renderer.setAnimationLoop(null)
    stop.abort()
    for (const f of off) try { f?.() } catch { /* leaving anyway */ }
    clearTimeout(lookTimer)
    for (const t of timers) clearTimeout(t)
    for (const a of answers.values()) a({ ok: false, reason: 'offline' })
    input.dispose()
    hud.dispose()
    audio.dispose()
    dress?.dispose()
    freeView(me)
    players.dispose()
    world.dispose()
    const quit = net.stop()
    renderer.dispose()
    renderer.forceContextLoss()
    canvas.remove()
    root.remove()
    if (window.__hub === api) delete window.__hub
    await quit
  }

  resize()
  progress(0.85, 'Almost there')
  // Warm up every shader before the curtain goes up.
  cam.update(0.016, player.p, 0, true, 0)
  camera.updateMatrixWorld()
  world.pads.update(0.016, 0, null, nameOf, bodies, camera, true)
  renderer.compile(world.scene, camera)
  await pause()
  frame(performance.now())
  renderer.setAnimationLoop(frame)
  hud.net('Finding a room…', false)
  screen()
  let started = false
  const connect = () => { if (!over && !started) { started = true; net.start() } }
  void bloxity.authReady().then(connect)
  later(connect, 3000)
  let token = bloxity.getToken()
  off.push(bloxity.subscribeAuth(() => {
    const next = bloxity.getToken()
    if (next === token || over) return
    token = next
    if (net.send(H2S.identify, { token, dev: platform.devId() })) changed()
  }))
  if (bloxity.sdk()) later(() => { void loadEmotes() }, 4000)
  on(window, 'pagehide', () => { net.room?.leave(true) })

  const api = { done, dispose, net, player, cam, store, hud, windows, create, input, world, players, quality, audio, renderer, camera, perf, root, settings, leave, get mine() { return mine }, get host() { return host }, get pads() { return pads }, get stall() { return stall } }
  if (DEV) window.__hub = api
  return api
}
