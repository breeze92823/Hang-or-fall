// The hub's one audio manager, made fresh for every visit and closed when a run starts, so it
// can never overlap the game's own sound.
//   music, ambience, sfx, ui -> master -> limiter -> soft edge -> speakers
// Unlocks with the first tap or key, sleeps while the tab is hidden or an ad plays. One music
// track at a time (crossfaded), a voice limit, cooldowns, and music ducks under big moments.
const LEVEL = { music: 0.34, ambience: 0.3, sfx: 0.9, ui: 0.6 }
const SPEC = { // p: priority, v: volume, gap: s before it may repeat, max: at once, duck: music dips
  step: { p: 1, v: 0.32, gap: 0.09, max: 4, far: 15, rate: 0.09 }, land: { p: 3, v: 0.5, far: 18 }, jump: { p: 3, v: 0.45, far: 18 },
  hover: { p: 0, gap: 0.06, max: 1 }, click: { p: 4, gap: 0.04 }, select: { p: 4, gap: 0.04 }, tick: { p: 6, gap: 0.2, max: 1 },
  locked: { p: 5, gap: 0.18, max: 1 }, error: { p: 5, gap: 0.25, max: 1 }, coin: { p: 3, v: 0.55, gap: 0.045, max: 5, rate: 0.04 },
  buy: { p: 7, duck: 0.6 }, unlock: { p: 8, duck: 1.2 }, create: { p: 8, duck: 0.9, far: 30 }, go: { p: 9, duck: 1.6 },
  growl: { p: 8, v: 0.95, gap: 4, max: 1, far: 26, duck: 1.4 }, crumble: { p: 5, v: 0.5, gap: 2, max: 1, far: 24 }, join: { p: 5, far: 24 }, leave: { p: 5, far: 24 },
}
const DEF = { p: 3, v: 1, gap: 0.03, max: 3, far: 26, rate: 0.03, duck: 0 }

export function createAudio({ mobile = false } = {}) {
  const MAX = mobile ? 12 : 20
  let ctx = null
  let master, limiter, soft
  const ch = {}
  let map = null
  let sfx = null
  let offset = 0
  let vol = { music: 0.8, sfx: 0.8 }
  const reasons = new Set()
  const voices = []
  const last = new Map()
  const loops = {}
  let sleep = 0
  let dead = false
  let musicOn = true
  const ear = { x: 0, y: 0, z: 0 }
  const stats = { peak: 0, dropped: 0, started: 0 }
  const url = (f) => `${import.meta.env.BASE_URL}hub/${f}`
  const get = async (f) => { const r = await fetch(url(f)); if (!r.ok) throw new Error(`${f} ${r.status}`); return r.arrayBuffer() }
  let files = null

  const level = (p, v, t = 0.1) => { p.cancelScheduledValues(ctx.currentTime); p.setTargetAtTime(v, ctx.currentTime, t) }
  function levels() {
    if (!ctx) return
    level(master.gain, reasons.size ? 0 : 1, 0.03)
    level(ch.music.gain, LEVEL.music * vol.music)
    for (const k of ['ambience', 'sfx', 'ui']) level(ch[k].gain, LEVEL[k] * vol.sfx)
  }
  function start() {
    if (dead) return
    if (ctx) { if (!reasons.size && ctx.state !== 'running') ctx.resume().catch(() => {}); return }
    const AC = window.AudioContext || window.webkitAudioContext
    if (!AC) return
    try { ctx = new AC({ latencyHint: 'interactive' }) } catch { return }
    limiter = ctx.createDynamicsCompressor()
    limiter.threshold.value = -8
    limiter.knee.value = 4
    limiter.ratio.value = 16
    limiter.attack.value = 0.002
    limiter.release.value = 0.15
    master = ctx.createGain()
    // Whatever still gets past the limiter is rounded off softly instead of clipping.
    soft = ctx.createWaveShaper()
    soft.curve = Float32Array.from({ length: 1025 }, (_, i) => { const x = i / 512 - 1; return Math.sign(x) * (Math.abs(x) < 0.6 ? Math.abs(x) : 0.6 + 0.36 * Math.tanh((Math.abs(x) - 0.6) / 0.36)) })
    master.connect(limiter).connect(soft).connect(ctx.destination)
    for (const k of Object.keys(LEVEL)) { ch[k] = ctx.createGain(); ch[k].gain.value = 0; ch[k].connect(master) }
    ch.duck = ctx.createGain()
    ch.duck.connect(ch.music)
    levels()
    void load()
    ctx.resume?.().catch(() => {})
  }
  async function load() {
    try {
      const [m, data] = await (files ??= Promise.all([get('sfx.json').then((b) => JSON.parse(new TextDecoder().decode(b))), get('sfx.mp3')]))
      if (dead) return
      map = m
      const b = await ctx.decodeAudioData(data)
      if (dead) return
      const x = b.getChannelData(0)
      let best = 0
      for (let i = 0; i < b.sampleRate * 0.24; i++) if (Math.abs(x[i]) > Math.abs(x[best])) best = i
      offset = best / b.sampleRate - m.marker
      sfx = b
      for (const n of ['ambience', 'music']) {
        const buffer = await ctx.decodeAudioData(await get(`${n}.mp3`))
        if (dead) return
        loops[n] = { buffer }
        if (n === 'ambience' || musicOn) run(n)
      }
    } catch (err) {
      console.warn('[hub audio] no sound', err)
    }
  }
  function run(n) {
    const l = loops[n]
    if (!l || l.source) return
    const s = ctx.createBufferSource()
    s.buffer = l.buffer
    s.loop = true
    s.loopStart = map.pad / 2
    s.loopEnd = map.pad / 2 + map.loops[n]
    const g = ctx.createGain()
    g.gain.value = 0
    g.gain.setTargetAtTime(1, ctx.currentTime, 0.7)
    s.connect(g).connect(n === 'music' ? ch.duck : ch.ambience)
    s.start(0, map.pad / 2)
    stats.started++
    Object.assign(l, { source: s, gain: g })
  }
  function stop(n, t = 0.4) {
    const l = loops[n]
    if (!l?.source) return
    const { source, gain } = l
    l.source = null
    level(gain.gain, 0, t / 3)
    source.onended = () => { source.disconnect(); gain.disconnect() }
    source.stop(ctx.currentTime + t * 1.6)
  }
  const drop = (v) => { const i = voices.indexOf(v); if (i >= 0) voices.splice(i, 1); v.source.disconnect(); v.gain.disconnect(); v.pan?.disconnect() }

  function play(name, { at = null, volume = 1, rate = 1, ch: out } = {}) {
    if (!sfx || dead || ctx.state !== 'running' || reasons.size) return false
    const s = { ...DEF, ...SPEC[name] }
    const now = ctx.currentTime
    if (now - (last.get(name) ?? -9) < s.gap) return false
    let p = s.p
    let d = 0
    if (at) { d = Math.hypot(at.x - ear.x, (at.y ?? 0) - ear.y, at.z - ear.z); if (d > s.far) return false; p -= (d / s.far) * 2 }
    if (voices.reduce((n, v) => n + (v.name === name), 0) >= s.max) { stats.dropped++; return false }
    if (voices.length >= MAX) {
      const low = voices.reduce((a, b) => (b.p < a.p ? b : a))
      stats.dropped++
      if (low.p >= p) return false
      low.gain.gain.setTargetAtTime(0, now, 0.008)
      low.source.stop(now + 0.03)
      voices.splice(voices.indexOf(low), 1)
    }
    let id = name
    if (!map.sounds[id]) { let n = 0; while (map.sounds[name + n]) n++; if (!n) return false; id = name + Math.floor(Math.random() * n) }
    last.set(name, now)
    const [t0, len] = map.sounds[id]
    const source = ctx.createBufferSource()
    source.buffer = sfx
    source.playbackRate.value = rate * (1 + (Math.random() - 0.5) * 2 * s.rate)
    const gain = ctx.createGain()
    gain.gain.value = s.v * volume * (at ? (1 - d / s.far) ** 1.4 : 1)
    source.connect(gain)
    let pan = null
    if (at && ctx.createStereoPanner) {
      pan = ctx.createStereoPanner()
      const rx = Math.cos(ear.yaw ?? 0)
      const rz = -Math.sin(ear.yaw ?? 0)
      pan.pan.value = d > 0.5 ? Math.max(-0.8, Math.min(0.8, (((at.x - ear.x) * rx + (at.z - ear.z) * rz) / d) * 0.8)) : 0
      gain.connect(pan).connect(ch.sfx)
    } else gain.connect(ch[out ?? (at ? 'sfx' : 'ui')])
    const v = { name, p, source, gain, pan }
    source.onended = () => drop(v)
    source.start(now, Math.max(0, t0 + offset - 0.003), len + 0.02)
    voices.push(v)
    stats.peak = Math.max(stats.peak, voices.length)
    if (s.duck) { const g = ch.duck.gain; g.cancelScheduledValues(now); g.setTargetAtTime(0.35, now, 0.05); g.setTargetAtTime(1, now + s.duck, 0.35) }
    return true
  }

  const unlock = () => start()
  const events = ['pointerdown', 'pointerup', 'keydown']
  for (const e of events) addEventListener(e, unlock, { capture: true })
  const silence = (why, on) => {
    if (on) reasons.add(why)
    else reasons.delete(why)
    if (!ctx || dead) return
    levels()
    clearTimeout(sleep)
    if (reasons.size) sleep = setTimeout(() => reasons.size && !dead && ctx.suspend().catch(() => {}), 150)
    else ctx.resume().catch(() => {})
  }
  const vis = () => silence('hidden', document.hidden)
  document.addEventListener('visibilitychange', vis)

  return {
    play, silence, start,
    playAt: (n, x, y, z, o) => play(n, { ...o, at: { x, y, z } }),
    preload: () => { files ??= Promise.all([get('sfx.json').then((b) => JSON.parse(new TextDecoder().decode(b))), get('sfx.mp3')]); files.catch(() => { files = null }) },
    setVolumes(music, fx) { vol = { music, sfx: fx }; levels() },
    listener(p, yaw) { ear.x = p.x; ear.y = p.y; ear.z = p.z; ear.yaw = yaw },
    setMusic(on) { musicOn = on; if (map) on ? run('music') : stop('music') },
    debug: () => ({ state: ctx?.state ?? 'none', voices: voices.length, music: !!loops.music?.source, ambience: !!loops.ambience?.source, reduction: limiter?.reduction ?? 0, reasons: [...reasons], ...stats }),
    tap: () => ({ ctx, limiter, soft }),
    // Fades out, then frees the context.
    dispose(fade = 0.7) {
      if (dead) return
      dead = true
      for (const e of events) removeEventListener(e, unlock, { capture: true })
      document.removeEventListener('visibilitychange', vis)
      clearTimeout(sleep)
      if (!ctx) return
      master.gain.cancelScheduledValues(ctx.currentTime)
      master.gain.setTargetAtTime(0, ctx.currentTime, fade / 4)
      setTimeout(() => ctx.close().catch(() => {}), fade * 1000)
    },
  }
}
