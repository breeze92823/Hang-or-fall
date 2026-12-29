// Synthesises every sound of the game (own work, no samples) and writes public/audio:
//   sfx.mp3 + sfx.json   all effects in one file, with a marker click at the start so the
//                        player can measure the decoder's delay
//   music-*.mp3, amb-*.mp3   seamless loops: the ends wrap round, padded so any delay is harmless
//   npm run make:audio
import { mkdirSync, writeFileSync } from 'node:fs'
import { Mp3Encoder } from '@breezystack/lamejs'

const SR = 32000
const TAU = Math.PI * 2
let seed = 1
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
const noise = () => rnd() * 2 - 1
const buf = (s) => new Float32Array(Math.round(s * SR))
const env = (t, a, d) => (t < a ? t / a : Math.exp(-(t - a) / d))
const midi = (n) => 440 * 2 ** ((n - 69) / 12)

function biquad(type, f, q = 0.7) {
  const w = (TAU * Math.min(f, SR * 0.45)) / SR
  const a = Math.sin(w) / (2 * q)
  const c = Math.cos(w)
  let b0, b1, b2
  if (type === 'lp') (b1 = 1 - c), (b0 = b2 = b1 / 2)
  else if (type === 'hp') (b1 = -1 - c), (b0 = b2 = -b1 / 2)
  else (b0 = a), (b1 = 0), (b2 = -a)
  const a0 = 1 + a, a1 = -2 * c, a2 = 1 - a
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0
  return (x) => {
    const y = (b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0
    x2 = x1; x1 = x; y2 = y1; y1 = y
    return y
  }
}
// Filter whose frequency moves: recomputed every 32 samples.
const sweep = (type, freq, q) => {
  let f = null
  let i = 0
  let z = [0, 0]
  return (x, t) => {
    if (i++ % 32 === 0) {
      const w = (TAU * Math.min(freq(t), SR * 0.45)) / SR
      f = { g: 2 * Math.sin(w / 2), q: 1 / q }
    }
    const lp = z[0] + f.g * z[1]
    const hp = x - lp - f.q * z[1]
    const bp = f.g * hp + z[1]
    z = [lp, bp]
    return type === 'lp' ? lp : type === 'hp' ? hp : bp
  }
}
const make = (s, fn) => { const o = buf(s); for (let i = 0; i < o.length; i++) o[i] = fn(i / SR, i); return o }
const add = (o, x, at = 0, g = 1) => { const s = Math.round(at * SR); for (let i = 0; i < x.length && i + s < o.length; i++) o[i + s] += x[i] * g; return o }
// Struck metal: a handful of decaying partials.
const metal = (s, f, partials, decay, bright = 1) => make(s, (t) => {
  let y = 0
  partials.forEach((p, i) => { y += Math.sin(TAU * f * p * t + i) * Math.exp((-t / decay) * (1 + i * 0.7 * bright)) / (1 + i * 0.6) })
  return y * Math.min(1, t * 900)
})
const PIPE = [1, 2.76, 5.4, 8.93, 11.3]
const GRATE = [1, 1.51, 2.07, 2.93, 3.9, 5.2, 6.6]
const thump = (s, f0, f1, d) => { let p = 0; return make(s, (t) => { p += (TAU * (f1 + (f0 - f1) * Math.exp(-t * 22))) / SR; return Math.sin(p) * Math.exp(-t / d) }) }
const hiss = (s, type, f, q, a, d) => { const k = biquad(type, f, q); return make(s, (t) => k(noise()) * env(t, a, d)) }
// Room: four combs and two all-passes; `ring` wraps the tail to the front (for loops).
function room(x, wet, size = 1, damp = 0.35, tail = 1.2, ring = false) {
  const n = ring ? x.length : x.length + Math.round(tail * SR)
  const out = new Float32Array(n)
  const sum = new Float32Array(n)
  for (const [d, g] of [[0.0371, 0.82], [0.0411, 0.8], [0.0437, 0.785], [0.0297, 0.84]]) {
    const len = Math.round(d * size * SR)
    const line = new Float32Array(len)
    let lp = 0
    for (let pass = ring ? 0 : 1; pass < 2; pass++) for (let i = 0; i < n; i++) {
      const v = line[i % len]
      lp = v + (lp - v) * damp
      line[i % len] = (x[i] ?? 0) + lp * g
      if (pass) sum[i] += v * 0.25
    }
  }
  let y = sum
  for (const d of [0.005, 0.0017]) {
    const len = Math.round(d * SR)
    const line = new Float32Array(len)
    y = y.map((v, i) => { const b = line[i % len]; const w = v + b * 0.6; line[i % len] = w; return b - w * 0.6 })
  }
  for (let i = 0; i < n; i++) out[i] = (x[i] ?? 0) + y[i] * wet
  return out
}
const drive = (x, k) => x.map((v) => Math.tanh(v * k) / Math.tanh(k))
const peak = (x, to = 0.9) => { let m = 0; for (const v of x) m = Math.max(m, Math.abs(v)); return x.map((v) => (v / (m || 1)) * to) }
const fade = (x, s = 0.012) => { const n = Math.min(x.length, Math.round(s * SR)); for (let i = 0; i < n; i++) x[x.length - 1 - i] *= i / n; return x }

// A throat: two rough buzzes through moving resonances.
function voice(s, { f, rough = 0.4, form = () => 700, form2 = () => 1500, breath = 0.3, shape, wob = 7 }) {
  let p = 0, p2 = 0, jit = 1
  const a = sweep('bp', form, 3)
  const b = sweep('bp', form2, 4)
  const c = sweep('bp', (t) => form(t) * 3.6, 2)
  return make(s, (t, i) => {
    if (i % 90 === 0) jit = 1 + (rnd() - 0.5) * rough
    const hz = f(t) * jit * (1 + 0.05 * Math.sin(TAU * wob * t))
    p = (p + hz / SR) % 1
    p2 = (p2 + (hz * 0.497) / SR) % 1
    const src = (p * 2 - 1) * 0.6 + (p2 < 0.3 ? 1 : -0.4) * 0.6 + noise() * breath
    return (a(src, t) * 1.3 + b(src, t) * 0.8 + c(src, t) * 0.35) * shape(t, s)
  })
}
const swell = (t, s) => Math.sin(Math.PI * Math.min(1, t / s) ** 0.6) ** 1.2

// --- Effects ------------------------------------------------------------------------------------------
const sfx = {}
const put = (name, x, level = 0.8) => { sfx[name] = fade(peak(x, level)) }
for (let i = 0; i < 4; i++) {
  const f = 300 + i * 34
  put(`step${i}`, room(add(add(metal(0.22, f, GRATE, 0.035, 1.3), thump(0.12, 150, 70, 0.03), 0, 0.9), hiss(0.09, 'bp', 2600, 0.8, 0.001, 0.014), 0, 0.5), 0.12, 0.7, 0.5, 0.18), 0.5)
  const g = 205 + i * 17
  put(`grip${i}`, room(add(add(metal(0.34, g, PIPE, 0.07, 1.1), hiss(0.06, 'bp', 1500 + i * 140, 0.9, 0.001, 0.012), 0, 1.5), thump(0.08, 210, 110, 0.02), 0, 0.8), 0.16, 0.9, 0.45, 0.3), 0.6)
}
put('grab', room(add(add(metal(0.6, 148, PIPE, 0.17, 0.8), hiss(0.1, 'bp', 1200, 0.7, 0.001, 0.02), 0, 1.8), thump(0.2, 170, 72, 0.05), 0, 1.3), 0.25, 1.1, 0.4, 0.5), 0.85)
put('leap', hiss(0.34, 'bp', 900, 0.8, 0.07, 0.075), 0.42)
put('jump', add(hiss(0.2, 'bp', 700, 0.7, 0.03, 0.05), thump(0.1, 130, 80, 0.03), 0, 0.5), 0.35)
put('whoosh', (() => { const k = sweep('bp', (t) => 500 + 2600 * Math.exp(-(((t - 0.13) / 0.08) ** 2)), 1.4); return make(0.4, (t) => k(noise(), t) * Math.exp(-(((t - 0.14) / 0.075) ** 2))) })(), 0.7)
put('thud', room(add(add(thump(0.5, 120, 38, 0.13), metal(0.9, 96, GRATE, 0.2, 0.8), 0, 0.55), hiss(0.2, 'lp', 900, 0.7, 0.001, 0.05), 0, 1), 0.35, 1.5, 0.35, 0.9), 0.95)
put('land', add(thump(0.2, 140, 60, 0.05), metal(0.2, 250, GRATE, 0.04), 0, 0.35), 0.6)
put('ladder', room(add(metal(0.25, 520, PIPE, 0.05), hiss(0.04, 'bp', 2200, 1, 0.001, 0.01), 0, 1), 0.15, 0.8, 0.4, 0.2), 0.4)
put('slip', (() => { let p = 0; return make(0.5, (t) => { p += (620 + 380 * Math.sin(t * 46) + 500 * t) / SR; return (Math.sin(TAU * p) + 0.5 * Math.sin(TAU * p * 2.03)) * env(t, 0.02, 0.14) * (0.6 + 0.4 * Math.sin(t * 190)) }) })(), 0.5)
put('rope', (() => { const k = biquad('bp', 1700, 1.6); return make(0.9, (t) => k(noise()) * (0.4 + 0.6 * Math.max(0, Math.sin(t * 34))) * swell(t, 0.9)) })(), 0.4)
put('buzz', make(0.5, (t) => (Math.sin(TAU * 100 * t) > 0.2 ? 1 : -1) * 0.3 * (rnd() < 0.985 ? 1 : 0) * (Math.sin(t * 83) > -0.2 ? 1 : 0.1) * env(t, 0.002, 0.2) + noise() * 0.12 * env(t, 0.001, 0.05)), 0.32)
// Interface: soft wood and bells.
const bell = (n, d, s = 0.6) => make(s, (t) => (Math.sin(TAU * midi(n) * t) + 0.35 * Math.sin(TAU * midi(n) * 3.01 * t) * Math.exp(-t * 14) + 0.2 * Math.sin(TAU * midi(n) * 2 * t)) * Math.min(1, t * 400) * Math.exp(-t / d))
put('coin', add(add(buf(0.55), bell(84, 0.09)), bell(91, 0.17), 0.075), 0.5)
put('click', make(0.08, (t) => Math.sin(TAU * (900 - 5200 * t) * t) * Math.exp(-t / 0.014)), 0.5)
put('open', add(add(buf(0.4), bell(67, 0.07)), bell(74, 0.1), 0.06), 0.45)
put('deny', make(0.24, (t) => Math.sign(Math.sin(TAU * (t < 0.1 ? 185 : 147) * t)) * 0.4 * (t % 0.1 < 0.085 ? 1 : 0) * Math.exp(-t * 3)).map(biquad('lp', 1300)), 0.42)
put('spawn', add(add(add(buf(0.9), bell(60, 0.16)), bell(67, 0.18), 0.09), bell(72, 0.3), 0.18), 0.4)
put('checkpoint', room([64, 71, 76, 80, 83].reduce((o, n, i) => add(o, bell(n, 0.34, 1), i * 0.085, 0.8), buf(1.5)), 0.3, 1.2, 0.3, 0.8), 0.7)
put('pad', add(add(buf(0.4), bell(76, 0.08)), bell(69, 0.1), 0.07), 0.4)
// Monster.
const growl = (s, base, o = {}) => drive(voice(s, { f: (t) => base * (1 + 0.25 * Math.sin((t / s) * Math.PI)), rough: 0.7, breath: 0.55, wob: 19, form: (t) => 330 + 260 * Math.sin((t / s) * Math.PI), form2: () => 940, shape: swell, ...o }), 2.4)
put('growl0', room(growl(1.5, 44), 0.35, 1.5, 0.45, 0.8), 0.8)
put('growl1', room(growl(1.1, 53), 0.35, 1.5, 0.45, 0.8), 0.8)
put('growl2', room(growl(1.9, 38), 0.35, 1.6, 0.45, 0.8), 0.8)
put('sniff', [0, 0.17, 0.42].reduce((o, at) => add(o, make(0.13, (t) => noise() * Math.sin((Math.PI * t) / 0.13)).map(biquad('bp', 1900, 1.2)), at), buf(0.7)), 0.4)
put('roar', room(drive(voice(1.7, { f: (t) => 92 + 110 * Math.exp(-(((t - 0.35) / 0.3) ** 2)) - 24 * t, rough: 0.9, breath: 0.8, wob: 27, form: (t) => 560 + 700 * Math.exp(-(((t - 0.4) / 0.35) ** 2)), form2: (t) => 1700 - 300 * t, shape: (t, s) => Math.min(1, t * 16) * (1 - t / s) ** 0.7 }), 3.2), 0.5, 1.8, 0.3, 1.2), 0.97)
put('screech', room(drive(voice(1.3, { f: (t) => 340 + 230 * Math.sin(t * 5) + 40 * Math.sin(t * 90), rough: 0.5, breath: 0.6, wob: 31, form: (t) => 1500 + 700 * Math.sin(t * 3), form2: () => 3100, shape: (t, s) => Math.min(1, t * 20) * (1 - t / s) }), 2.2), 0.5, 1.7, 0.25, 1.1), 0.8)
put('bite', add(add(add(buf(0.75), hiss(0.09, 'bp', 950, 0.8, 0.001, 0.02), 0, 2.2), thump(0.3, 110, 45, 0.07), 0, 1.4), growl(0.6, 66), 0.08, 0.7), 0.95)
put('scream', (() => { const o = drive(voice(1.15, { f: (t) => 520 + 700 * Math.exp(-t * 3) + 60 * Math.sin(t * 120), rough: 0.35, breath: 0.9, wob: 40, form: () => 1300, form2: () => 2900, shape: (t, s) => Math.min(1, t * 60) * (1 - t / s) ** 1.2 }), 3); add(o, thump(0.6, 95, 36, 0.18), 0, 1.1); return room(o, 0.35, 1.3, 0.3, 0.6) })(), 0.95)
put('whisper', (() => { const a = sweep('bp', (t) => 1300 + 900 * Math.sin(t * 17), 3); const b = sweep('bp', (t) => 2700 + 700 * Math.sin(t * 23 + 1), 4); return make(0.9, (t) => { const n = noise(); return (a(n, t) + b(n, t) * 0.6) * swell(t, 0.9) * (0.45 + 0.55 * Math.abs(Math.sin(t * 15))) }) })(), 0.5)
for (let i = 0; i < 3; i++) put(`claw${i}`, room(add(add(metal(0.16, 420 + i * 60, GRATE, 0.022, 1.5), thump(0.14, 100, 52, 0.035), 0, 1.2), hiss(0.05, 'hp', 3000, 0.7, 0.001, 0.008), 0, 0.5), 0.2, 1.1, 0.4, 0.3), 0.6)
put('scratch', [0, 0.15, 0.33, 0.45].reduce((o, at, i) => { const k = sweep('bp', (t) => 2300 + 1500 * t * 8 - i * 200, 5); return add(o, make(0.16, (t) => k(noise(), t) * swell(t, 0.16)), at) }, buf(0.75)), 0.6)
put('creak', (() => { let p = 0; const k = biquad('bp', 800, 2); return make(0.6, (t) => { p = (p + (58 + 30 * Math.sin(t * 7)) / SR) % 1; return k(p < 0.06 ? 1 : 0) * swell(t, 0.6) }) })(), 0.4)
put('heart', add(add(buf(0.5), thump(0.2, 78, 42, 0.055)), thump(0.2, 70, 38, 0.06), 0.17, 0.75), 0.9)

// Tools, lights and the chain.
for (let i = 0; i < 2; i++) put(`clang${i}`, room(add(add(metal(0.8, 610 + i * 120, GRATE, 0.16, 1), metal(0.5, 1480 + i * 200, PIPE, 0.09), 0, 0.5), hiss(0.05, 'hp', 3000, 0.7, 0.001, 0.008), 0, 0.8), 0.4, 1.5, 0.3, 0.7), 0.85)
put('smash', room([0, 0.02, 0.05, 0.09, 0.15, 0.22].reduce((o, at, i) => add(o, metal(0.3, 2300 + i * 710, [1, 1.41, 2.3], 0.05, 1.4), at, 0.7), add(buf(0.9), hiss(0.35, 'hp', 3600, 0.7, 0.001, 0.07), 0, 1.6)), 0.35, 1.4, 0.3, 0.6), 0.9)
put('rattle', [0, 0.07, 0.13, 0.21, 0.27, 0.36, 0.43, 0.52].reduce((o, at, i) => add(o, metal(0.1, 900 + (i % 3) * 330, GRATE, 0.018, 1.4), at, 0.6 + (i % 2) * 0.4), buf(0.7)), 0.6)
put('horn', room(drive((() => { let p = [0, 0, 0]; return make(1.0, (t) => { p = p.map((v, i) => (v + [466, 588, 699][i] / SR) % 1); return p.reduce((y, v) => y + (v < 0.45 ? 1 : -1), 0) * 0.3 * Math.min(1, t * 40) * Math.min(1, (1 - t) * 9) }) })(), 1.6), 0.3, 1.4, 0.3, 0.6), 0.9)
put('clip', add(add(buf(0.3), metal(0.2, 1900, PIPE, 0.03)), metal(0.2, 1300, PIPE, 0.05), 0.07), 0.6)
put('chain', [0, 0.05, 0.11, 0.16, 0.24, 0.33].reduce((o, at, i) => add(o, metal(0.2, 1250 + ((i * 377) % 700), PIPE, 0.03, 1.3), at, 0.9 - i * 0.1), buf(0.6)), 0.6)
put('red', make(0.7, (t) => (Math.sign(Math.sin(TAU * 220 * t)) + Math.sign(Math.sin(TAU * 233 * t))) * 0.3 * Math.min(1, t * 60) * Math.min(1, (0.7 - t) * 8)).map(biquad('lp', 1500)), 0.6)
put('green', add(add(buf(0.6), bell(72, 0.14)), bell(79, 0.2), 0.1), 0.5)

// The dangers of the later worlds: steam, breaking rust, water, ice.
put('hiss', (() => { const a = biquad('hp', 2400, 0.7); const b = biquad('bp', 5200, 0.8); return make(1.75, (t) => { const n = noise(); return (a(n) * 0.7 + b(n)) * Math.min(1, t * 18) * Math.min(1, (1.75 - t) * 3.2) * (0.85 + 0.15 * Math.sin(t * 61)) }) })(), 0.55)
put('crack', room(add(add(add(buf(1.1), hiss(0.12, 'bp', 1700, 0.8, 0.001, 0.02), 0, 2.4), metal(0.9, 172, PIPE, 0.2, 1), 0.02, 1), metal(0.5, 640, GRATE, 0.07, 1.4), 0.09, 0.7), 0.35, 1.4, 0.35, 0.7), 0.9)
put('splash', (() => { const k = sweep('bp', (t) => 700 + 1500 * Math.exp(-t * 14), 1.1); return make(0.36, (t) => k(noise(), t) * env(t, 0.012, 0.075) + 0.3 * Math.sin(TAU * (420 + 900 * t) * t) * env(t, 0.03, 0.04)) })(), 0.5)
put('frost', [0, 0.05, 0.12, 0.16, 0.25].reduce((o, at, i) => add(o, metal(0.12, 2600 + ((i * 531) % 1500), [1, 1.6, 2.4], 0.014, 1.5), at, 0.8), buf(0.4)), 0.45)

// --- Loops ------------------------------------------------------------------------------------------------
// Notes are written into a ring, so the end flows into the start.
class Loop {
  constructor(s) { this.x = buf(s) }
  add(x, at, g = 1) { const n = this.x.length; const s = Math.round(at * SR); for (let i = 0; i < x.length; i++) this.x[(((i + s) % n) + n) % n] += x[i] * g; return this }
}
const pad = (n, s, g = 1) => {
  const f = midi(n)
  const k = biquad('lp', 850, 0.6)
  let p = [rnd(), rnd(), rnd()]
  return make(s, (t) => {
    let y = 0
    p = p.map((v, i) => (v + (f * [0.997, 1, 1.004][i]) / SR) % 1)
    for (const v of p) y += Math.abs(v * 4 - 2) - 1
    const e = Math.min(1, t / (s * 0.35)) * Math.min(1, (s - t) / (s * 0.4))
    return k(y) * e * g * (0.86 + 0.14 * Math.sin(TAU * 0.31 * t + n))
  })
}
const kalimba = (n, d = 0.5) => make(1.9, (t) => (Math.sin(TAU * midi(n) * t) + 0.24 * Math.sin(TAU * midi(n) * 5.4 * t) * Math.exp(-t * 26)) * Math.min(1, t * 500) * Math.exp(-t / d))
const drum = () => add(thump(0.45, 105, 40, 0.12), hiss(0.06, 'lp', 800, 0.7, 0.001, 0.02), 0, 0.5)
const tick = (f = 5200, d = 0.018) => hiss(0.1, 'hp', f, 0.7, 0.001, d)
const loops = {}

{ // Calm: slow minor chords, a few plucked notes, water drops.
  seed = 7
  const L = new Loop(32)
  const chords = [[45, 52, 57, 60], [41, 48, 53, 57], [38, 45, 53, 57], [40, 47, 52, 56]]
  chords.forEach((c, i) => c.forEach((n, k) => L.add(pad(n, 11, k ? 0.16 : 0.24), i * 8 - 1.5)))
  const tune = [[1, 76], [2.5, 72], [4, 69], [9, 77], [10.5, 72], [13, 69], [17, 74], [18.5, 77], [20, 76], [22, 72], [25, 71], [26.5, 76], [28, 68], [30, 71]]
  for (const [t, n] of tune) L.add(kalimba(n), t, 0.2)
  loops['music-calm'] = peak(room(L.x, 0.5, 1.6, 0.3, 0, true), 0.62)
}
{ // Tense: a low pulse, a rubbing semitone, irregular taps.
  seed = 19
  const L = new Loop(24)
  for (let b = 0; b < 12; b++) {
    L.add(pad(33 + (b % 6 === 5 ? 1 : 0), 2.6, 0.32), b * 2 - 0.3)
    L.add(drum(), b * 2, 0.5)
    L.add(drum(), b * 2 + 0.42, 0.24)
  }
  for (const [t, n] of [[0, 64], [6, 65], [12, 63], [18, 65]]) (L.add(pad(n, 7, 0.09), t - 0.5), L.add(pad(n + 1, 7, 0.05), t))
  for (let i = 0; i < 48; i++) if (rnd() < 0.42) L.add(tick(3800 + rnd() * 2500), i * 0.5 + (rnd() < 0.2 ? 0.25 : 0), 0.07 + rnd() * 0.1)
  for (const [t, n] of [[3, 69], [9, 70], [15, 68], [21, 75]]) L.add(kalimba(n, 0.8), t, 0.12)
  loops['music-tense'] = peak(room(L.x, 0.42, 1.5, 0.35, 0, true), 0.7)
}
{ // Chase: 144 beats a minute, driving toms and a rising saw line.
  seed = 23
  const beat = 60 / 144
  const L = new Loop(beat * 32)
  const line = [33, 33, 45, 33, 34, 33, 46, 34]
  for (let i = 0; i < 64; i++) {
    const at = (i * beat) / 2
    const n = line[i % 8] + (Math.floor(i / 16) === 3 ? 3 : Math.floor(i / 16) === 2 ? 1 : 0)
    let p = 0
    const k = sweep('lp', (t) => 260 + 1500 * Math.exp(-t * 16), 1.4)
    L.add(make(0.19, (t) => { p = (p + midi(n) / SR) % 1; return k(p * 2 - 1, t) * Math.min(1, t * 300) * Math.min(1, (0.19 - t) * 40) }), at, 0.42)
    if (i % 2 === 0) L.add(drum(), at, i % 8 === 0 ? 0.85 : 0.55)
    if (i % 8 === 6 || i % 16 === 13) L.add(thump(0.22, 210, 95, 0.06), at, 0.6)
    L.add(tick(6500, i % 4 === 2 ? 0.035 : 0.012), at, i % 4 === 2 ? 0.26 : 0.13)
  }
  for (let b = 0; b < 4; b++) for (const n of [57, 58, 64]) L.add(pad(n + (b === 3 ? 3 : b === 2 ? 1 : 0), beat * 9, 0.09), b * beat * 8)
  loops['music-chase'] = peak(drive(room(L.x, 0.2, 1.1, 0.4, 0, true), 1.3), 0.78)
}
{ // Hall ambience: lamp hum, slow air, distant drips and groans of pipes.
  seed = 31
  const L = new Loop(20)
  const n = L.x.length
  const air = biquad('lp', 260, 0.6)
  const raw = make(20 + 1, () => air(noise()))
  for (let i = 0; i < n; i++) {
    const t = i / SR
    const k = Math.min(1, i / SR) // crossfade the noise over the seam
    L.x[i] = (raw[i] * k + (i < SR ? raw[i + n] * (1 - k) : 0)) * 2.6 * (0.75 + 0.25 * Math.sin((TAU * t) / 10))
    L.x[i] += 0.03 * Math.sin(TAU * 100 * t) + 0.018 * Math.sin(TAU * 200 * t) + 0.007 * Math.sin(TAU * 300 * t)
  }
  for (let i = 0; i < 7; i++) L.add(make(0.09, (t) => Math.sin(TAU * (1500 + 1900 * t * 9) * t) * Math.exp(-t / 0.014)), rnd() * 20, 0.05 + rnd() * 0.06)
  for (let i = 0; i < 3; i++) L.add(metal(1.6, 62 + rnd() * 30, PIPE, 0.6, 0.6), 2 + i * 6.3, 0.05)
  loops['amb-hall'] = peak(room(L.x, 0.4, 1.7, 0.35, 0, true), 0.5)
}

// --- MP3 -------------------------------------------------------------------------------------------------------
function encode(x, kbps) {
  const enc = new Mp3Encoder(1, SR, kbps)
  const pcm = Int16Array.from(x, (v) => Math.max(-1, Math.min(1, v)) * 32767)
  const out = []
  for (let i = 0; i < pcm.length; i += 1152) out.push(Buffer.from(enc.encodeBuffer(pcm.subarray(i, i + 1152))))
  out.push(Buffer.from(enc.flush()))
  return Buffer.concat(out)
}
const dir = new URL('../public/audio/', import.meta.url)
mkdirSync(dir, { recursive: true })
const GAP = 0.09
let at = 0.25
const map = {}
for (const [k, x] of Object.entries(sfx)) {
  map[k] = [Math.round(at * 1e4) / 1e4, Math.round((x.length / SR) * 1e4) / 1e4]
  at += x.length / SR + GAP
}
const all = buf(at + 0.2)
all[Math.round(0.1 * SR)] = 1
all[Math.round(0.1 * SR) + 1] = -1
for (const [k, x] of Object.entries(sfx)) add(all, x, map[k][0])
let total = 0
const save = (name, data) => { total += data.length; writeFileSync(new URL(name, dir), data); console.log(name, `${(data.length / 1024).toFixed(0)} KB`) }
save('sfx.mp3', encode(all, 96))
const pads = {}
for (const [k, x] of Object.entries(loops)) {
  const p = Math.round(0.12 * SR)
  const y = new Float32Array(x.length + p * 2)
  for (let i = 0; i < y.length; i++) y[i] = x[(i - p + x.length * 2) % x.length]
  pads[k] = x.length / SR
  save(`${k}.mp3`, encode(y, 64))
}
save('sfx.json', Buffer.from(JSON.stringify({ marker: 0.1, sounds: map, loops: pads })))
console.log(`${Object.keys(sfx).length} effects, ${(total / 1024).toFixed(0)} KB in all`)
