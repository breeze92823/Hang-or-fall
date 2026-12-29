// Loads and frees the sections of the run around the player, a little per frame, and
// hides the cells that lie behind the fog.
import { Group } from 'three'
import { GRAPHICS_PRESETS, LOOK } from '../config.js'
import { RAPIER, removeCollider, world as physics } from '../core/physics.js'
import { layout, sectionAt, setLayout } from '../shared/layout.js'
import { loadStage, worldOf } from '../shared/stages.js'
import { applyLook } from './looks.js'
import { createDecalMaterial, createFogDome, createWorldMaterial, worldUniforms } from './material.js'
import { paintLayers } from './textures.js'
import { paintDecals } from './decals.js'
import { buildRoom } from './room.js'
import { buildTunnel } from './tunnel.js'
import { buildHall } from './hall.js'
import { Color } from 'three'

let gapRule = null // wider gaps on harder runs (shared/run.js)
// Another difficulty than the one built so far: throw the halls away, they come back changed.
export function setGapRule(rule) {
  if ((rule?.gapExtra ?? 0) === (gapRule?.gapExtra ?? 0)) return false
  gapRule = rule
  dropHall()
  return true
}
// Takes everything behind the starting room away; it is built again when somebody comes near.
function dropHall() {
  for (const [id, ctx] of loaded) if (ctx.section.kind !== 'room') {
    if (ctx.ready) free(id)
    else {
      loaded.delete(id)
      if (job?.ctx === ctx) job = null
    }
  }
}
// One stage at a time: the old hall leaves memory before the next one is built.
export let stage = 0
export async function setStage(n) {
  if (n === stage) return false
  const maze = await loadStage(n)
  dropHall()
  setLayout(maze)
  applyLook(worldOf(n).id)
  stage = n
  return true
}
export const currentGapRule = () => gapRule

const LOAD_AT = 46 // m from the player to a section's near end
const FREE_AT = 80
const SLICE_MS = 3.5 // building time per frame while playing

export const materials = { world: null, decal: null }
export const loaded = new Map() // section id -> ctx
let scene = null
let playing = false // true once frames are being drawn
let job = null // { ctx, steps }
let viewDistance = GRAPHICS_PRESETS.High.view
const readyListeners = new Set()

export const onSectionReady = (fn) => readyListeners.add(fn)
export const setViewDistance = (m) => { viewDistance = m }

export async function initWorld(sceneRef, preset, pause) {
  scene = sceneRef
  const steps = paintLayers(preset.tex, preset.aniso)
  let r = steps.next()
  while (!r.done) {
    await pause()
    r = steps.next()
  }
  materials.world = createWorldMaterial(r.value)
  scene.add(createFogDome())
  materials.decal = createDecalMaterial(paintDecals(preset.tex < 512 ? 0.5 : 1))
}

function start(section) {
  const group = new Group()
  group.name = section.id
  const ctx = { section, gapRule, group, colliders: [], materials, bodies: [], ready: false }
  const build = { room: buildRoom, tunnel: buildTunnel, hall: buildHall }[section.kind]
  loaded.set(section.id, ctx)
  return { ctx, steps: build(ctx, section) }
}

function finishJob({ ctx }) {
  for (const c of ctx.colliders) {
    const shape = c.type === 'box' ? RAPIER.ColliderDesc.cuboid(c.hx, c.hy, c.hz) : RAPIER.ColliderDesc.cylinder(c.hy, c.r)
    shape.setTranslation(c.x, c.y, c.z).setFriction(0)
    if (c.quat) shape.setRotation(c.quat)
    ctx.bodies.push(physics.createCollider(shape))
  }
  ctx.colliders = null
  ctx.group.updateMatrixWorld(true)
  // Each new mesh costs a GPU upload the first time it is drawn: show a few per frame.
  ctx.hidden = playing ? [...ctx.group.children] : []
  scene.add(ctx.group)
  ctx.ready = true
  for (const fn of readyListeners) fn(ctx)
}

function free(id) {
  const ctx = loaded.get(id)
  loaded.delete(id)
  if (job?.ctx === ctx) job = null
  for (const c of ctx.bodies) removeCollider(c)
  scene.remove(ctx.group)
  ctx.group.traverse((o) => {
    if (!o.isMesh) return
    o.geometry.dispose()
    if (o.isInstancedMesh) o.dispose()
    if (o.material !== materials.world && o.material !== materials.decal) o.material.dispose()
  })
  ctx.onFree?.()
}

const gap = (s, z) => Math.max(0, z - s.z0, s.z1 - z)
const wanted = (z, reach) => layout.sections.filter((s) => gap(s, z) < reach)

// Builds everything near z at once (loading screen, teleports). Several of these may run at the
// same time, next to the streaming in updateWorld, and the stage may change under them: every
// section has one builder, everybody else waits for it.
export async function loadAround(z, pause, onStep) {
  const here = layout
  for (const s of wanted(z, LOAD_AT).sort((a, b) => gap(a, z) - gap(b, z))) {
    const old = loaded.get(s.id)
    if (old?.ready) continue
    if (old && job?.ctx !== old) {
      while (loaded.get(s.id) === old && !old.ready) await pause()
    } else {
      onStep?.(s)
      const mine = job && job.ctx === old
      const j = mine ? job : start(s)
      if (mine) job = null // ours now: updateWorld must not go on with it
      let t = performance.now()
      let gone = false
      for (const _ of j.steps) {
        if (performance.now() - t <= 14) continue
        await pause()
        if ((gone = loaded.get(s.id) !== j.ctx)) break
        t = performance.now()
      }
      if (!gone) finishJob(j)
    }
    if (layout !== here) return loadAround(z, pause, onStep) // another stage meanwhile
  }
}

export const sectionReady = (z) => !!loaded.get(sectionAt(z).id)?.ready

const fogColor = new Color()
const skyA = new Color()
let clearing = 1 // tunnels are less foggy than the halls
let blend = 0 // 0 room, 1 hall
let blackout = 0
let nextBlackout = 25
let flickerSeed = 0

export function updateWorld(dt, camera, z, { reducedMotion = false, time = 0 } = {}) {
  playing = true
  // Streaming.
  if (!job) {
    const next = wanted(z, LOAD_AT).filter((s) => !loaded.has(s.id)).sort((a, b) => gap(a, z) - gap(b, z))[0]
    if (next) job = start(next)
  }
  if (job) {
    const t = performance.now()
    let done = false
    while (!done && performance.now() - t < SLICE_MS) done = job.steps.next().done
    if (done) {
      finishJob(job)
      job = null
    }
  }
  for (const [id, ctx] of loaded) if (ctx.ready && gap(ctx.section, z) > FREE_AT) free(id)

  // Mood: the room is clear, everything after its arch is foggy.
  const target = z < 1 ? 1 : Math.max(0, 1 - (z - 1) / 5)
  blend += (target - blend) * (1 - Math.exp(-3 * dt))
  const inTunnel = sectionAt(z).kind === 'tunnel' && z < -8
  clearing += ((inTunnel ? 0.55 : 1) - clearing) * (1 - Math.exp(-1.6 * dt))
  const mix = (a, b) => a + (b - a) * blend
  fogColor.set(LOOK.room.fog).lerp(skyA.set(LOOK.hall.fog), Math.min(1, blend * 1.2))
  // From inside the room the hall behind the arch must still be foggy.
  worldUniforms.uFogColor.value.copy(fogColor.lerp(skyA, z > 1 ? 0.65 : 0))
  worldUniforms.uFogDensity.value = mix(LOOK.room.fogDensity * 1.9, LOOK.hall.fogDensity * (1 + (LOOK.hall.fogExtra ?? 0) * 0.7)) * clearing
  worldUniforms.uFogLow.value = mix(LOOK.room.fogLow, LOOK.hall.fogLow)

  // Lamp flicker: a few lamps stutter; now and then the whole hall dips (image 7).
  flickerSeed += dt
  const stutter = Math.sin(flickerSeed * 23) * Math.sin(flickerSeed * 7.3) * Math.sin(flickerSeed * 1.7)
  worldUniforms.uFlicker.value = reducedMotion ? 0.15 : stutter > 0.28 ? 0.85 : 0.05
  nextBlackout -= dt
  if (nextBlackout < 0) {
    nextBlackout = 38 + Math.random() * 45
    blackout = 1.5
    for (const fn of blackoutListeners) fn()
  }
  blackout = Math.max(0, blackout - dt)
  let power = 1
  if (blackout > 0 && blend > 0.5) power = reducedMotion ? 0.75 : blackout > 1.25 ? (Math.sin(time * 60) > 0 ? 0.35 : 0.9) : blackout > 0.35 ? 0.3 : Math.sin(time * 45) > -0.2 ? 0.95 : 0.4
  const u = worldUniforms.uPower
  u.value += (power - u.value) * Math.min(1, dt * 26)

  // Fog culling.
  const c = camera.position
  for (const ctx of loaded.values()) {
    if (!ctx.ready) continue
    if (ctx.hidden.length) ctx.hidden.splice(0, 2)
    for (const m of ctx.group.children) {
      if (m.userData.off) { m.visible = false; continue }
      if (ctx.hidden.includes(m)) {
        m.visible = false
        continue
      }
      const s = m.geometry.boundingSphere
      if (!s || !m.geometry.boundingBox) {
        m.visible = true
        continue
      }
      m.visible = m.geometry.boundingBox.distanceToPoint(c) < viewDistance
    }
  }
}
const blackoutListeners = new Set()
export const onBlackout = (fn) => blackoutListeners.add(fn)

export const isLoading = () => !!job
// The pipe network of the hall at z (null in rooms, tunnels, or while it still loads).
export function netAt(z) {
  const s = sectionAt(z)
  return (s.kind === 'hall' && loaded.get(s.id)?.net) || null
}
export function setPlayerLight(x, y, z) {
  worldUniforms.uPlayer.value.set(x, y, z)
}
