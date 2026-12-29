// The one audio manager. A single AudioContext with four channels:
//   music, ambience, sfx, ui -> master (volume, muffle filter) -> limiter -> speakers
// Starts with the first tap or key, sleeps while the tab is hidden or an ad runs, plays one
// music track at a time (crossfaded) and never more than MAX_VOICES effects at once.
import { COARSE_POINTER } from '../config.js'

const MAX_VOICES = COARSE_POINTER ? 14 : 22
const LEVEL = { music: 0.42, ambience: 0.5, sfx: 0.95, ui: 0.6 }
const FADE = 2.2 // s of music crossfade

// name -> { p: priority (higher wins a voice), v: volume, gap: s before the same sound may
// repeat, max: how many at once, far: hearing distance for 3D sounds, rate: random pitch }
const DEFAULT = { p: 3, v: 1, gap: 0.03, max: 4, far: 26, rate: 0.06 }
const SPEC = {
  step: { p: 1, v: 0.4, gap: 0.12, max: 3, far: 14 },
  grip: { p: 2, v: 0.6, gap: 0.08, max: 4, far: 18 },
  claw: { p: 4, v: 0.95, gap: 0.05, max: 6, far: 34 },
  growl: { p: 6, v: 1, gap: 0.8, max: 2, far: 46, rate: 0.12 },
  sniff: { p: 5, v: 0.8, gap: 0.6, max: 2, far: 24 },
  roar: { p: 9, v: 1, gap: 1.5, max: 2, far: 80 },
  screech: { p: 8, v: 0.9, gap: 1.5, max: 2, far: 60 },
  scratch: { p: 7, v: 0.9, gap: 0.3, max: 2, far: 44 },
  creak: { p: 4, v: 0.7, gap: 0.4, max: 2, far: 34 },
  bite: { p: 9, v: 1, max: 2, far: 50 },
  scream: { p: 10, v: 0.9, max: 1, rate: 0.03 },
  clang: { p: 7, v: 0.9, far: 60, max: 3 },
  smash: { p: 8, v: 1, far: 70, max: 2 },
  rattle: { p: 6, v: 0.8, gap: 0.3, far: 45, max: 2 },
  horn: { p: 9, v: 0.9, max: 1, far: 90, rate: 0.01 },
  red: { p: 9, v: 0.8, max: 1, rate: 0 },
  green: { p: 8, v: 0.7, max: 1, rate: 0 },
  thud: { p: 6, v: 0.9, far: 50, max: 3 },
  heart: { p: 5, v: 0.55, max: 1, rate: 0 },
  buzz: { p: 2, v: 0.35, max: 2, far: 22 },
  hiss: { p: 5, v: 0.8, gap: 0.3, max: 3, far: 30 },
  crack: { p: 8, v: 1, gap: 0.2, max: 2, far: 50 },
  splash: { p: 2, v: 0.6, gap: 0.14, max: 3, far: 22 },
  frost: { p: 4, v: 0.6, gap: 0.3, max: 2, far: 16 },
  checkpoint: { p: 8, v: 0.8, rate: 0 },
}

let ctx = null
let master = null
let muffle = null
let limiter = null
const channel = {}
let sfx = null // decoded buffer with every effect
let map = null
let offset = 0
const voices = []
const lastAt = new Map()
let wanted = '' // music track
let track = null // { name, source, gain }
const loops = new Map() // name -> Promise<AudioBuffer>
let ambience = null
let volume = 0.8
let musicVolume = 0.8
let muted = 0 // reasons to be silent: hidden tab, ad
const reasons = new Set()
let started = false
export const stats = { voices: 0, peakVoices: 0, stolen: 0, dropped: 0 }

const url = (f) => `${import.meta.env.BASE_URL}audio/${f}`

async function bytes(f) {
  const r = await fetch(url(f))
  if (!r.ok) throw new Error(`${f}: HTTP ${r.status}`)
  return r.arrayBuffer()
}
// Files may load before the first tap; decoding needs the context.
let files = null
export function preload() {
  files ??= Promise.all([bytes('sfx.json').then((b) => JSON.parse(new TextDecoder().decode(b))), bytes('sfx.mp3')])
  files.catch(() => {})
}

// Call from a user gesture.
export function start() {
  if (started) return void resume()
  const AC = window.AudioContext || window.webkitAudioContext
  if (!AC) return
  started = true
  preload()
  try {
    ctx = new AC({ latencyHint: 'interactive' })
  } catch {
    started = false
    return
  }
  limiter = ctx.createDynamicsCompressor()
  limiter.threshold.value = -7
  limiter.knee.value = 5
  limiter.ratio.value = 14
  limiter.attack.value = 0.002
  limiter.release.value = 0.16
  muffle = ctx.createBiquadFilter()
  muffle.type = 'lowpass'
  muffle.frequency.value = 20000
  master = ctx.createGain()
  master.gain.value = 0
  master.connect(muffle).connect(limiter).connect(ctx.destination)
  for (const k of Object.keys(LEVEL)) {
    channel[k] = ctx.createGain()
    channel[k].connect(master)
  }
  levels(0.4)
  files.then(async ([m, data]) => {
    map = m
    const b = await ctx.decodeAudioData(data)
    // The click at a known place tells how late the decoder starts.
    const x = b.getChannelData(0)
    let best = 0
    for (let i = 0, n = Math.min(x.length, b.sampleRate * 0.24); i < n; i++) if (Math.abs(x[i]) > Math.abs(x[best])) best = i
    offset = best / b.sampleRate - m.marker
    sfx = b
    startAmbience()
    applyMusic()
  }).catch((err) => console.warn('[audio] no sound', err))
  resume()
}

function levels(time = 0.15) {
  if (!ctx) return
  const t = ctx.currentTime
  const set = (p, v) => p.setTargetAtTime(v, t, time / 3)
  set(master.gain, reasons.size ? 0 : volume)
  for (const k of Object.keys(LEVEL)) set(channel[k].gain, LEVEL[k] * (k === 'music' ? musicVolume : 1))
}
function resume() {
  if (ctx && !reasons.size && ctx.state !== 'running') ctx.resume().catch(() => {})
}
export function setVolumes(m, music) {
  volume = m / 100
  musicVolume = music / 100
  levels()
}
// `reason` = 'hidden' | 'ad'. Silent while any reason holds; the context sleeps too.
export function silence(reason, on) {
  if (on) reasons.add(reason)
  else reasons.delete(reason)
  if (!ctx) return
  levels(0.05)
  clearTimeout(muted)
  if (reasons.size) muted = setTimeout(() => reasons.size && ctx.suspend().catch(() => {}), 120)
  else resume()
}
export function setMuffled(on) {
  muffle?.frequency.setTargetAtTime(on ? 480 : 20000, ctx.currentTime, 0.12)
}

// --- Effects ------------------------------------------------------------------------------------------
const family = (name) => name.replace(/\d+$/, '')
const variants = new Map()
function pick(name) {
  if (map.sounds[name]) return name
  let n = variants.get(name)
  if (n === undefined) {
    n = 0
    while (map.sounds[name + n]) n++
    variants.set(name, n)
  }
  return n ? name + Math.floor(Math.random() * n) : null
}

function free(v) {
  const i = voices.indexOf(v)
  if (i < 0) return
  voices.splice(i, 1)
  v.source.onended = null
  v.source.disconnect()
  v.gain.disconnect()
  v.panner?.disconnect()
}

// opts: { volume, rate, at: {x,y,z}, ch }. Returns a handle with move() for moving sources.
export function play(name, opts = {}) {
  if (!sfx || !ctx || ctx.state !== 'running') return null
  const fam = family(name)
  const s = { ...DEFAULT, ...SPEC[fam] }
  const now = ctx.currentTime
  if (now - (lastAt.get(fam) ?? -9) < s.gap) return null
  let priority = s.p
  if (opts.at) {
    const d = Math.hypot(opts.at.x - ear.x, opts.at.y - ear.y, opts.at.z - ear.z)
    if (d > s.far) return null
    priority -= (d / s.far) * 2 // far sounds give way first
  }
  if (voices.filter((v) => v.fam === fam).length >= s.max) {
    stats.dropped++
    return null
  }
  if (voices.length >= MAX_VOICES) {
    const low = voices.reduce((a, b) => (b.priority < a.priority ? b : a))
    if (low.priority >= priority) {
      stats.dropped++
      return null
    }
    stats.stolen++
    low.gain.gain.setTargetAtTime(0, now, 0.01)
    low.source.stop(now + 0.04)
    voices.splice(voices.indexOf(low), 1)
    const l = low
    l.source.onended = () => { l.source.disconnect(); l.gain.disconnect(); l.panner?.disconnect() }
  }
  const id = pick(name)
  if (!id) return null
  lastAt.set(fam, now)
  const [at, len] = map.sounds[id]
  const source = ctx.createBufferSource()
  source.buffer = sfx
  source.playbackRate.value = (opts.rate ?? 1) * (1 + (Math.random() - 0.5) * 2 * s.rate)
  const gain = ctx.createGain()
  gain.gain.value = s.v * (opts.volume ?? 1)
  let panner = null
  if (opts.at) {
    panner = ctx.createPanner()
    panner.panningModel = COARSE_POINTER ? 'equalpower' : 'HRTF'
    panner.distanceModel = 'linear'
    panner.refDistance = 2.2
    panner.maxDistance = s.far
    panner.rolloffFactor = 1
    place(panner, opts.at)
    source.connect(gain).connect(panner).connect(channel.sfx)
  } else source.connect(gain).connect(channel[opts.ch ?? 'sfx'])
  const v = { fam, priority, source, gain, panner, move: (p) => panner && place(panner, p) }
  source.onended = () => free(v)
  source.start(now, Math.max(0, at + offset - 0.004), len + 0.02)
  voices.push(v)
  stats.voices = voices.length
  stats.peakVoices = Math.max(stats.peakVoices, voices.length)
  return v
}
function place(p, a) {
  if (p.positionX) {
    p.positionX.value = a.x
    p.positionY.value = a.y
    p.positionZ.value = a.z
  } else p.setPosition(a.x, a.y, a.z)
}
export const playAt = (name, x, y, z, opts = {}) => play(name, { ...opts, at: { x, y, z } })
export const playUi = (name) => play(name, { ch: 'ui' })

const ear = { x: 0, y: 0, z: 0 }
export function updateListener(p, yaw) {
  ear.x = p.x
  ear.y = p.y
  ear.z = p.z
  stats.voices = voices.length
  if (!ctx || ctx.state !== 'running') return
  const l = ctx.listener
  const fx = -Math.sin(yaw)
  const fz = -Math.cos(yaw)
  if (l.positionX) {
    l.positionX.value = p.x
    l.positionY.value = p.y
    l.positionZ.value = p.z
    l.forwardX.value = fx
    l.forwardZ.value = fz
    l.forwardY.value = 0
  } else {
    l.setPosition(p.x, p.y, p.z)
    l.setOrientation(fx, 0, fz, 0, 1, 0)
  }
}

// --- Loops -----------------------------------------------------------------------------------------------
function loadLoop(name) {
  if (!loops.has(name)) loops.set(name, bytes(`${name}.mp3`).then((b) => ctx.decodeAudioData(b)))
  return loops.get(name)
}
function startLoop(buffer, name, out, level) {
  const source = ctx.createBufferSource()
  source.buffer = buffer
  source.loop = true
  source.loopStart = 0.06
  source.loopEnd = 0.06 + map.loops[name]
  const gain = ctx.createGain()
  gain.gain.value = 0
  gain.gain.setTargetAtTime(level, ctx.currentTime, FADE / 3)
  source.connect(gain).connect(out)
  source.start(0, 0.06)
  return { name, source, gain }
}
function stopLoop(t) {
  const now = ctx.currentTime
  t.gain.gain.cancelScheduledValues(now)
  t.gain.gain.setTargetAtTime(0, now, FADE / 4)
  t.source.onended = () => {
    t.source.disconnect()
    t.gain.disconnect()
  }
  t.source.stop(now + FADE * 1.6)
}
async function startAmbience() {
  try {
    ambience = startLoop(await loadLoop('amb-hall'), 'amb-hall', channel.ambience, 1)
  } catch {
    // Quiet halls, then.
  }
}
// 'music-calm' | 'music-tense' | 'music-chase' | ''
export function setMusic(name) {
  if (name === wanted) return
  wanted = name
  void applyMusic()
}
async function applyMusic() {
  if (!sfx) return
  const name = wanted
  if (track?.name === name) return
  let buffer = null
  if (name) {
    try {
      buffer = await loadLoop(name)
    } catch {
      return
    }
  }
  // Something else may have been asked for while this one loaded.
  if (name !== wanted || track?.name === name) return
  if (track) stopLoop(track)
  track = buffer ? startLoop(buffer, name, channel.music, 1) : null
}
export function setAmbience(level) {
  ambience?.gain.gain.setTargetAtTime(level, ctx.currentTime, 0.8)
}
export const debug = () => ({ state: ctx?.state ?? 'none', track: track?.name ?? '', wanted, offset, reduction: limiter?.reduction ?? 0, ...stats })
export const tap = () => ({ ctx, limiter })
