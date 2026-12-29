import { DirectionalLight, Fog, HemisphereLight, NoToneMapping, PerspectiveCamera, Scene, SRGBColorSpace, WebGLRenderer } from 'three'
import './ui/base.css'
import { CAMERA, MONSTER_SHAKE, SCARE_GAP, LOOK } from './config.js'
import * as bloxity from './core/bloxity.js'
import { installDebug, perf, showFps, updateDebug } from './core/debug.js'
import { clearInput, inputState, installInput, onKey, releaseLock, setLockRule } from './core/input.js'
import { colliderCount, initPhysics, stepPhysics } from './core/physics.js'
import { createPostFx } from './core/postfx.js'
import { holdQuality, onQuality, skipFrame, quality, sampleFrame, setChosenQuality } from './core/quality.js'
import * as audio from './audio/audio.js'
import * as mood from './audio/mood.js'
import { CharacterView } from './avatar/characterView.js'
import { loadEmotes } from './avatar/clips.js'
import { FpArms } from './avatar/fpArms.js'
import { installLocalAvatar } from './avatar/localAvatar.js'
import { createChains } from './game/chain.js'
import { installHazards } from './game/hazards.js'
import { gripFx } from './game/style.js'
import { installTools } from './game/tools.js'
import { setRun, tune } from './game/tune.js'
import { getRun, returnToHub } from './hub/interface.js'
import { installSession, run } from './game/session.js'
import { installMonsters, monsters, updateMonsters } from './monster/monsters.js'
import { loadMonster } from './monster/model.js'
import { MonsterView } from './monster/monsterView.js'
import { leaveNet, net, onMessage, onStatus, send, sendPose, startNet } from './net/net.js'
import { installRemotePlayers, others, updateRemotePlayers } from './net/remotePlayers.js'
import * as cam from './player/camera.js'
import * as control from './player/player.js'
import { player } from './player/player.js'
import { HALL, PADS, layout, sectionAt } from './shared/layout.js'
import { C2S, S2C } from './shared/protocol.js'
import { MS, ST } from './shared/rules.js'
import { createHud } from './ui/hud.js'
import { installTouch, touchActive } from './ui/touch.js'
import { installTutorial } from './ui/tutorial.js'
import { Effects } from './world/effects.js'
import { installHallFog, worldUniforms } from './world/material.js'
import { initWorld, loadAround, setStage, loaded, netAt, onBlackout, setGapRule, setPlayerLight, setViewDistance, updateWorld } from './world/world.js'

const DEV = import.meta.env.DEV
let time = 0 // s since the first frame
const boot = document.getElementById('boot')
const progress = (p, text) => {
  boot.querySelector('i').style.setProperty('--p', p)
  if (text) {
    boot.querySelector('span').textContent = text
    bloxity.loadingStep(text)
  }
}
const pause = (ms = 0) => new Promise((r) => setTimeout(r, ms))

// --- Settings: the Bloxity portal's menu -------------------------------------------------------------
bloxity.onSetting((key, value) => {
  if (key === 'camera_sensitivity') cam.setCameraSensitivity(value)
  else if (key === 'graphics_quality') setChosenQuality(value)
  else if (key === 'show_fps') showFps(value)
  else if (key === 'fullscreen') bloxity.requestFullscreen(value)
  else if (key.endsWith('_volume')) audio.setVolumes(bloxity.settings.master_volume, bloxity.settings.music_volume)
})
bloxity.init()
setChosenQuality(bloxity.settings.graphics_quality)
cam.setCameraSensitivity(bloxity.settings.camera_sensitivity)
audio.setVolumes(bloxity.settings.master_volume, bloxity.settings.music_volume)
audio.preload()

// --- Renderer -------------------------------------------------------------------------------------------
installHallFog()
const renderer = new WebGLRenderer({ antialias: quality.preset.antialias, powerPreference: 'high-performance' })
renderer.outputColorSpace = SRGBColorSpace
renderer.toneMapping = NoToneMapping
renderer.info.autoReset = false
renderer.domElement.className = 'game'
document.body.prepend(renderer.domElement)

// Phones may take the graphics context away in the background; start afresh when it is back.
renderer.domElement.addEventListener('webglcontextrestored', () => location.reload())

const scene = new Scene()
scene.fog = new Fog('#000', 1, 2) // only switches the fog code on; world/material.js does the rest
// Light for characters and monsters only: the scenery is baked.
const hemi = new HemisphereLight(LOOK.hall.hemiSky, LOOK.hall.hemiGround, LOOK.hall.hemi)
const sun = new DirectionalLight('#fff0cc', LOOK.hall.sun)
sun.position.set(0.3, 1, 0.45)
scene.add(hemi, sun)
const camera = new PerspectiveCamera(CAMERA.fov, 1, CAMERA.near, 180)
const postfx = createPostFx(renderer, scene, camera)

function resize() {
  const w = innerWidth
  const h = innerHeight
  renderer.setPixelRatio(Math.min(devicePixelRatio, quality.preset.dpr) * quality.dprScale)
  renderer.setSize(w, h, false)
  camera.aspect = w / h
  camera.updateProjectionMatrix()
  postfx.setSize(w, h)
}
onQuality((p) => {
  postfx.configure(p)
  setViewDistance(p.view)
  resize()
})
postfx.configure(quality.preset)
setViewDistance(quality.preset.view)
addEventListener('resize', resize)
resize()

// --- World --------------------------------------------------------------------------------------------------
progress(0.1, 'Starting physics')
await initPhysics()
progress(0.25, 'Laying the tiles')
const planned = getRun() // what the hub launched; the server confirms it after joining
setRun(planned)
setGapRule(tune)
const stageReady = setStage(planned?.stage ?? 1)
await initWorld(scene, quality.preset, pause)
await stageReady
progress(0.55, 'Hanging the pipes')
await loadAround(14, pause, () => progress(0.75))
control.bindView(cam.isFirst)
control.createPlayerBody()
const fx = new Effects(scene)

// --- Interface ------------------------------------------------------------------------------------------------
installDebug()
let adPause = false
const hud = createHud({
  onAbility: (id) => session.ability(id),
  onTool: (i) => tools.use(i),
  onWindow(open) {
    if (open) {
      releaseLock()
      clearInput()
      if (!run.dead) audio.playUi('open')
    }
    player.frozen = open || adPause
  },
})
hud.onCalm((on) => cam.setReducedMotion(on))
installInput(renderer.domElement, () => (hud.windowOpen && !run.dead ? hud.closeWindow() : bloxity.showMenu()))
setLockRule(() => !hud.windowOpen && !touchActive)
const touch = installTouch(() => session.help())
onKey('KeyV', cam.toggleView)
onKey('KeyE', () => session.help())
for (let i = 0; i < 4; i++) onKey(`Digit${i + 1}`, () => tools.use(i))
onKey('KeyF', () => session.ability('push'))
onKey('KeyG', () => session.ability('scare'))
document.addEventListener('contextmenu', (e) => e.preventDefault())

// Sound starts with the first tap, click or key.
for (const t of ['pointerdown', 'pointerup', 'keydown']) addEventListener(t, () => audio.start(), { capture: true })
document.addEventListener('visibilitychange', () => {
  audio.silence('hidden', document.hidden)
  holdQuality(3)
})
// An ad: silence and hold still. Everything carries on by itself afterwards.
bloxity.onBreakStart(() => {
  adPause = true
  player.frozen = true
  audio.silence('ad', true)
  clearInput()
  send(C2S.break, { on: true })
})
bloxity.onBreakEnd(() => {
  adPause = false
  player.frozen = hud.windowOpen
  audio.silence('ad', false)
  send(C2S.break, { on: false })
  holdQuality(3)
})

// --- Characters -----------------------------------------------------------------------------------------------------
const me = new CharacterView()
scene.add(me.group)
const arms = new FpArms()
scene.add(arms.group)
me.onModel = (model) => arms.colorsFrom(model)
cam.onViewChanged((first) => me.setFirst(first))
progress(0.88, 'Dressing up')
void installLocalAvatar(me) // a stand-in is there at once; the real look follows

const playEmote = async (view, id) => view.playEmote(id ? (await loadEmotes()).get(id) : null)
bloxity.onEmote((id) => {
  if (player.state !== ST.ground || run.dead) return
  void playEmote(me, id)
  if (cam.isFirst()) cam.setFirst(false) // you want to see yourself dance
  send(C2S.emote, { id })
})
const useWalk = async (view, id) => { view.walk = (await bloxity.getWalkById(id))?.clip ?? null }
const shareLook = () => {
  void useWalk(me, bloxity.getEquippedAvatar()?.walkId)
  send(C2S.look, { avatar: bloxity.ownLook() })
}
bloxity.onAvatarChanged(shareLook)
bloxity.onProportionsChanged(shareLook)
void useWalk(me, bloxity.getEquippedAvatar()?.walkId)

// --- Session, other players, monsters ----------------------------------------------------------------------------------
const sound = {
  play: (n, o) => audio.play(n, o),
  at: (n, x, y, z, o) => audio.playAt(n, x, y, z, o),
  ui: (n) => audio.playUi(n),
  set: (what, on) => what === 'muffled' && audio.setMuffled(on),
}
const tools = installTools({ scene, hud, fx, sound })
const hazards = installHazards({ hud, sound, fx, run })
const session = installSession({ scene, hud, fx, sound, view: me, pause, touch, tools, chains: createChains(scene) })
const tutorial = installTutorial(hud)
installRemotePlayers(scene, {
  joined(r) {
    if (performance.now() - joinedAt > 4000) {
      hud.note(`${r.p.name} joined`)
      bloxity.announceJoined(r.p.name)
    } else bloxity.announceInRoom(r.p.name)
    r.onGrip = () => {
      if (r.distance < 26) gripFx(fx, r.p, r.hands.grip[r.hands.next])
      audio.playAt('grip', r.track.x, r.track.y + 2, r.track.z, { volume: 0.7 })
    }
  },
  left: (r) => hud.note(`${r.name} left`),
  emote: (r, id) => void playEmote(r.view, id),
  look: (r, equipped) => void useWalk(r.view, equipped?.walkId),
})
let joinedAt = 0
onMessage('joined', () => { joinedAt = performance.now() })
await installMonsters(scene, {
  added(m) {
    m.view.onStep = (limb, power) => {
      if (m.distance > 34) return
      audio.playAt(m.state === MS.swing ? 'grip' : 'claw', m.x, m.y, m.z, { volume: 0.45 + power * 0.55 })
      // Its weight comes through the floor (front claws only, so steps stay apart).
      const { reach, walk, run } = MONSTER_SHAKE
      if (!hud.calm && limb < 2 && m.state !== MS.swing && m.distance < reach) cam.addShake((walk + (run - walk) * power) * (1 - m.distance / reach))
    }
  },
  state(m, now, before) {
    mood.monsterCue(m, now)
    if (before === MS.drop) {
      audio.playAt('thud', m.x, HALL.floorY, m.z)
      fx.dust(m.x, HALL.floorY, m.z, 1.5)
      if (m.distance < 16) cam.addShake(0.5 * (1 - m.distance / 16))
    }
  },
}).catch((err) => console.warn('[monster]', err))

// The face that jumps at you when somebody pays for a Scare.
let scareFace = null
loadMonster().then((model) => {
  scareFace = new MonsterView(model)
  scareFace.root.visible = false
  scene.add(scareFace.root)
}).catch(() => {})

// Chat over the head of whoever said it.
bloxity.onChat((m) => {
  if (m.isLocalPlayer) return void (cam.isFirst() || bloxity.chatBubble(me.group, m))
  for (const r of others.values()) if (r.p.uid && r.p.uid === m.userId) return bloxity.chatBubble(r.view.group, m)
})

onMessage(S2C.knobs, (k) => {
  // Only an event changes the fog; otherwise every world keeps its own (world/looks.js).
  const event = typeof k.fogColor === 'string' && k.fogColor.toLowerCase() !== '#7d5f2a' ? k.fogColor : null
  if (event) LOOK.hall.fog = LOOK.hall.fogEvent = event
  LOOK.hall.fogExtra = Number(k.fogDensity) || 0
  if (Number(k.coinsMultiplier) > 1) hud.note(`Event: ${k.coinsMultiplier}x Coins!`)
})
// Runs are timed and paid by the server, so nobody starts before it has answered. If it does
// not, the arch opens for exploring alone.
let gateNote = 0
player.gate = true
setTimeout(() => { player.gate = false }, 14000)
control.on('gate', () => {
  if (time - gateNote < 5) return
  gateNote = time
  hud.note('Connecting. The arch opens in a moment.')
})
onStatus((s) => { if (s === 'online' || s === 'offline') player.gate = false })
onStatus((s) => hud.net(s === 'reconnecting' ? 'Reconnecting...' : s === 'connecting' ? 'Connecting...' : s === 'offline' ? (DEV ? 'No game server: no monsters, no coins. Run npm start in Hang-or-fall-backend' : 'Offline: no monsters or other players') : ''))

// --- The floor pads ---------------------------------------------------------------------------------------------------------
let onPad = null
function updatePads() {
  const p = player.position
  let now = null
  if (p.z > 0 && p.y < 0.5) for (const [id, a] of Object.entries(PADS)) if (Math.abs(p.x - a.x) < a.hx && Math.abs(p.z - a.z) < a.hz) now = id
  if (now === onPad) return
  onPad = now
  if (!now) return
  audio.playUi('pad')
  if (now === 'view') {
    cam.toggleView()
    hud.note(cam.isFirst() ? 'First person' : 'Third person')
  } else hud.toHub(now, {
    onHub: returnToHub,
    canWatch: bloxity.canWatchAd() && net.status === 'online',
    async onWatch() {
      const r = await bloxity.watchAd('coins')
      if (r?.status === 'completed' && r.rewardToken) send(C2S.adReward, { token: r.rewardToken })
      else hud.note('No video right now. Try again later.')
    },
  })
}

// --- What movement looks and sounds like ----------------------------------------------------------------------------------------
const feet = () => player.position
control.on('land', (v) => {
  cam.landDip(Math.min(2.4, v * 0.16))
  const p = feet()
  if (v > 9) {
    cam.addShake(Math.min(0.9, v / 20))
    fx.dust(p.x, p.y, p.z, 1.3)
    audio.play('thud')
  } else if (v > 2.5) {
    fx.dust(p.x, p.y, p.z, 0.5)
    audio.play('land')
  }
})
control.on('grab', (v) => {
  cam.landDip(Math.min(1.3, v * 0.13))
  cam.addShake(0.12)
  const g = player.hands.to[0]
  fx.flakes(g.x, g.y, g.z, 9)
  audio.play('grab')
})
control.on('grip', (v) => {
  const g = player.hands.grip[player.hands.next]
  if (v > 0.5) fx.flakes(g.x, g.y, g.z, 2)
  gripFx(fx, net.room?.state?.players?.get(net.id), g)
  audio.play('grip', { volume: 0.55 + v * 0.13 })
})
control.on('leap', () => { cam.kickFov(0.7); audio.play('leap') })
control.on('jump', () => audio.play('jump'))
control.on('drop', () => audio.play('leap', { rate: 0.8 }))
control.on('end', () => audio.play('creak'))
control.on('step', (v) => audio.play(v ? 'step' : 'ladder', { volume: tools.quiet ? 0.12 : 1 }))
control.on('splash', () => audio.play('splash', { volume: tools.quiet ? 0.15 : 1 }))
control.on('ladder', () => audio.play('ladder'))

// Broken lamps spit sparks now and then; the whole hall dips once in a while.
let sparkIn = 3
function updateLamps(dt) {
  sparkIn -= dt
  if (sparkIn > 0) return
  sparkIn = 1.2 + Math.random() * 3
  const s = sectionAt(player.render.z)
  const lamps = loaded.get(s.id)?.lamps?.filter((l) => l.flicker && Math.hypot(l.x - player.render.x, l.z - player.render.z) < 24)
  if (!lamps?.length) return
  const l = lamps[Math.floor(Math.random() * lamps.length)]
  fx.sparks(l.x, l.y - 0.12, l.z)
  audio.playAt('buzz', l.x, l.y, l.z)
}
onBlackout(() => { if (player.render.z < 0) audio.play('buzz', { volume: 1.6, rate: 0.6 }) })

// --- Loop --------------------------------------------------------------------------------------------------------------------------
let last = performance.now()
let shotCam = null
const view = { x: 0, y: 0, z: 0, yaw: 0, state: 0, grounded: true, speed: 0, vy: 0, sway: player.sway, hands: null, climb: 0, pitch: 0 }
function frame(now) {
  const ms = now - last
  if (skipFrame(ms)) return
  last = now
  const dt = Math.min(0.1, Math.max(0.001, ms / 1000))
  time += dt
  sampleFrame(ms)

  hazards.before()
  if (!adPause) stepPhysics(dt)
  control.interpolate()
  updatePads()
  const r = player.render
  const speed = player.state === ST.hang ? Math.abs(player.along) : Math.hypot(player.velocity.x, player.velocity.z)
  sendPose(dt, player, speed)

  updateMonsters(dt, camera)
  updateRemotePlayers(dt, camera)
  session.update(dt)
  hazards.after(dt, time)

  if (shotCam) {
    camera.position.set(shotCam.x, shotCam.y, shotCam.z)
    camera.rotation.set(shotCam.pitch, shotCam.yaw, 0, 'YXZ')
  } else cam.updateCamera(camera, player, dt, time)
  camera.updateMatrixWorld()

  view.x = r.x
  view.y = r.y
  view.z = r.z
  view.yaw = player.facing
  view.state = player.state
  view.grounded = player.grounded
  view.speed = speed
  view.vy = player.velocity.y
  view.hands = player.hands.active ? player.hands.grip : null
  view.climb = player.climb
  view.pitch = cam.getPitch()
  me.group.visible = !run.dead && (run.shield <= 0 || Math.sin(time * 18) > -0.4)
  me.update(dt, view)
  arms.update(dt, camera, player, cam.isFirst() && !shotCam && !run.dead)

  if (scareFace) {
    const t = session.scare
    scareFace.root.visible = t > 0
    if (t > 0) {
      const f = cam.getYaw()
      const k = Math.min(1, (1.3 - t) / 0.16)
      const gap = SCARE_GAP.from + (SCARE_GAP.to - SCARE_GAP.from) * k
      const wob = hud.calm ? 0 : Math.sin(time * 47) * 0.05
      scareFace.update(dt, { x: camera.position.x, y: camera.position.y, z: camera.position.z, yaw: f, scare: true, state: MS.warn, speed: 0, prey: null, distance: 1 })
      // The face, not the body, goes straight in front of the eyes, also when looking up or down.
      const pitch = cam.getPitch()
      const flat = Math.cos(pitch) * gap
      const at = scareFace.root.position
      const face = scareFace.face
      at.set(at.x + camera.position.x - Math.sin(f) * flat + wob - face.x, at.y + camera.position.y + Math.sin(pitch) * gap - face.y, at.z + camera.position.z - Math.cos(f) * flat - face.z)
      scareFace.root.updateMatrixWorld(true)
    }
  }

  setPlayerLight(camera.position.x, camera.position.y - 0.3, camera.position.z)
  updateWorld(dt, camera, shotCam ? shotCam.z : r.z, { time, reducedMotion: hud.calm })
  // Characters follow the baked mood: bright room, dim hall, darker still when the lamps dip.
  const inRoom = Math.max(0, Math.min(1, (r.z + 3) / 5))
  const L = inRoom > 0.5 ? LOOK.room : LOOK.hall
  hemi.intensity = L.hemi * (0.35 + 0.65 * worldUniforms.uPower.value)
  sun.intensity = L.sun * worldUniforms.uPower.value
  updateLamps(dt)
  fx.update(dt, camera, time)

  mood.updateMood(dt, monsters)
  hud.fear(mood.fear * (hud.calm ? 0.5 : 0.9))
  if (mood.fear > 0.5 && !hud.calm) cam.addShake(dt * 0.9 * mood.fear)
  audio.updateListener(camera.position, cam.getYaw())
  tutorial.update(dt)
  hud.update(dt)
  touch.setMode(player.state === ST.hang || player.state === ST.rescuer ? 'hang' : player.grounded || player.state === ST.ladder ? 'ground' : 'air')

  const playing = r.z < 0 && !run.dead
  bloxity.setGameplay(playing)
  bloxity.setScreen(run.dead ? 'results' : hud.windowOpen ? 'panel' : playing ? 'gameplay' : 'lobby')

  renderer.info.reset()
  postfx.render()
  updateDebug(renderer, () => `${quality.level} x${quality.dprScale.toFixed(1)}  ${loaded.size} sections  ${colliderCount()} col\n${r.x.toFixed(1)} ${r.y.toFixed(1)} ${r.z.toFixed(1)}  state ${player.state}\n${net.status}  ${others.size + 1} players  ${audio.stats.voices} voices`)
}
renderer.setAnimationLoop(frame)
holdQuality(5)

// Hooks for the tests and screenshots; not in production builds.
if (DEV) {
  window.__game = {
    player, control, view: cam, input: inputState, camera, renderer, postfx, scene, perf, loaded, quality, me, netAt, ST, MS, stepPhysics, net, others, monsters, run, session, hazards, tools, tune, hud, audio, fx, send, tutorial, bloxity, mood,
    setQuality: setChosenQuality,
    setStage: async (n) => { if (await setStage(n)) await loadAround(player.position.z, pause) },
    get layout() { return layout },
    loadAround: (z) => loadAround(z, pause),
    teleport: async (x, y, z, facing) => { await loadAround(z, pause); control.teleport({ x, y, z }, facing) },
    get cam() { return (shotCam ??= { x: 0, y: 1.6, z: 14, yaw: 0, pitch: 0 }) },
    freeCam: () => { shotCam = null },
    colliders: colliderCount,
    frame,
  }
}

// --- Online -----------------------------------------------------------------------------------------------------------------------------
// Emotes should start at once when somebody picks one.
if (bloxity.sdk()) setTimeout(loadEmotes, 4000)
progress(1)
boot.classList.add('done')
setTimeout(() => boot.remove(), 600)
bloxity.notifyReady()
// The game is on screen; the server joins in as soon as it is known who is playing.
await Promise.race([bloxity.authReady(), pause(3000)])
startNet(() => ({ token: bloxity.getToken(), name: bloxity.displayName(), avatar: bloxity.ownLook(), ...(planned?.seat && { seat: planned.seat }) }))
let token = bloxity.getToken()
bloxity.subscribeAuth(() => {
  const next = bloxity.getToken()
  if (next === token) return
  token = next
  send(C2S.identify, { token })
  shareLook()
})
addEventListener('pagehide', () => {
  leaveNet()
  bloxity.teardown()
})
