// Synthesises every hub sound (own work, no samples) into public/hub:
//   sfx.mp3 + sfx.json (all effects in one file, with a marker click to measure the decoder's delay)
//   music.mp3, ambience.mp3 (seamless loops: tails wrap round to the start)
import { mkdirSync, writeFileSync } from 'node:fs'
import { Mp3Encoder } from '@breezystack/lamejs'
const SR = 32000
const TAU = Math.PI * 2
let seed = 11
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
const noise = () => rnd() * 2 - 1
const hz = (n) => 440 * 2 ** ((n - 69) / 12)
const buf = (s) => new Float32Array(Math.round(s * SR))
const make = (s, f) => { const o = buf(s); for (let i = 0; i < o.length; i++) o[i] = f(i / SR, i); return o }
const add = (o, x, at = 0, g = 1) => { const s = Math.round(at * SR); for (let i = 0; i < x.length && i + s < o.length; i++) o[i + s] += x[i] * g; return o }
const addRing = (o, x, at, g) => { const s = Math.round(at * SR); for (let i = 0; i < x.length; i++) o[(i + s) % o.length] += x[i] * g }
const env = (t, a, d) => (t < a ? t / a : Math.exp(-(t - a) / d))
function bq(type, f, q = 0.7) {
  const w = (TAU * Math.min(f, SR * 0.45)) / SR, a = Math.sin(w) / (2 * q), c = Math.cos(w)
  let b0, b1, b2
  if (type === 'lp') { b1 = 1 - c; b0 = b2 = b1 / 2 } else if (type === 'hp') { b1 = -1 - c; b0 = b2 = -b1 / 2 } else { b0 = a; b1 = 0; b2 = -a }
  const a0 = 1 + a
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0
  return (x) => { const y = (b0 * x + b1 * x1 + b2 * x2 + 2 * c * y1 - (1 - a) * y2) / a0; x2 = x1; x1 = x; y2 = y1; y1 = y; return y }
}
const hiss = (s, type, f, q, a, d) => { const k = bq(type, f, q); return make(s, (t) => k(noise()) * env(t, a, d)) }
const thump = (s, f0, f1, d) => { let p = 0; return make(s, (t) => { p += (TAU * (f1 + (f0 - f1) * Math.exp(-t * 24))) / SR; return Math.sin(p) * Math.exp(-t / d) }) }
const bell = (n, d, s = d * 5) => make(s, (t) => (Math.sin(TAU * hz(n) * t) + 0.35 * Math.sin(TAU * hz(n) * 3.01 * t) * Math.exp(-t * 14) + 0.22 * Math.sin(TAU * hz(n) * 2 * t)) * Math.min(1, t * 500) * Math.exp(-t / d))
const wood = (n, d = 0.07, s = 0.4) => make(s, (t) => (Math.sin(TAU * hz(n) * t) + 0.3 * Math.sin(TAU * hz(n) * 3.93 * t) * Math.exp(-t * 60)) * Math.min(1, t * 900) * Math.exp(-t / d))
// Plucked string (Karplus-Strong): pizzicato for the tune and the bass.
function pluck(n, s, bright = 0.5, damp = 0.996) {
  const len = Math.round(SR / hz(n)), line = Float32Array.from({ length: len }, noise)
  let lp = 0
  for (let i = 0; i < len; i++) { lp += (line[i] - lp) * bright; line[i] = lp }
  return make(s, (t, i) => { const k = i % len, v = line[k]; line[k] = (v + line[(k + 1) % len]) * 0.5 * damp; return v * Math.min(1, (s - t) * 30) })
}
function room(x, wet, tail = 0.6, ring = false) {
  const n = ring ? x.length : x.length + Math.round(tail * SR), sum = new Float32Array(n)
  for (const [d, g] of [[0.0371, 0.8], [0.0411, 0.78], [0.0437, 0.765], [0.0297, 0.82]]) {
    const len = Math.round(d * SR), line = new Float32Array(len)
    let lp = 0
    for (let pass = ring ? 0 : 1; pass < 2; pass++) for (let i = 0; i < n; i++) { const v = line[i % len]; lp = v + (lp - v) * 0.4; line[i % len] = (x[i] ?? 0) + lp * g; if (pass) sum[i] += v * 0.25 }
  }
  return sum.map((v, i) => (x[i] ?? 0) + v * wet)
}
const peak = (x, to) => { let m = 0; for (const v of x) m = Math.max(m, Math.abs(v)); return x.map((v) => (v / (m || 1)) * to) }
const fade = (x, s = 0.012) => { const n = Math.min(x.length, Math.round(s * SR)); for (let i = 0; i < n; i++) x[x.length - 1 - i] *= i / n; return x }

const sfx = {}
const put = (n, x, l) => { sfx[n] = fade(peak(x, l)) }
const seq = (len, ...notes) => notes.reduce((o, [x, at, g = 1]) => add(o, x, at, g), buf(len))
for (let i = 0; i < 4; i++) put(`step${i}`, seq(0.13, [thump(0.1, 190 + i * 16, 95, 0.022), 0], [hiss(0.07, 'bp', 1900 + i * 260, 0.9, 0.001, 0.011), 0, 0.7]), 0.4)
put('jump', seq(0.24, [hiss(0.2, 'bp', 760, 0.8, 0.03, 0.05), 0], [make(0.18, (t) => Math.sin(TAU * (240 + 900 * t) * t) * Math.exp(-t / 0.06)), 0, 0.5]), 0.4)
put('land', seq(0.2, [thump(0.18, 170, 62, 0.045), 0], [hiss(0.08, 'lp', 1400, 0.7, 0.001, 0.02), 0, 0.8]), 0.55)
put('click', seq(0.1, [wood(79, 0.018, 0.09), 0], [wood(67, 0.02, 0.09), 0.012, 0.6]), 0.5)
put('hover', wood(86, 0.012, 0.05), 0.22)
put('open', seq(0.42, [hiss(0.2, 'bp', 1300, 0.9, 0.05, 0.05), 0, 0.35], [bell(67, 0.06), 0.02], [bell(74, 0.07), 0.07], [bell(79, 0.1), 0.12]), 0.5)
put('close', seq(0.34, [bell(74, 0.05), 0], [bell(67, 0.08), 0.06], [hiss(0.14, 'bp', 900, 0.9, 0.02, 0.04), 0, 0.3]), 0.42)
put('select', seq(0.22, [wood(76, 0.03), 0], [bell(83, 0.05), 0.025, 0.7]), 0.48)
put('locked', seq(0.3, [wood(55, 0.04), 0], [wood(52, 0.05), 0.09], [hiss(0.05, 'bp', 2600, 2, 0.001, 0.01), 0, 0.5], [hiss(0.05, 'bp', 2300, 2, 0.001, 0.01), 0.09, 0.5]), 0.45)
put('error', seq(0.4, [make(0.16, (t) => Math.tanh(3 * Math.sin(TAU * 196 * t)) * Math.exp(-t * 9)).map(bq('lp', 1200)), 0], [make(0.24, (t) => Math.tanh(3 * Math.sin(TAU * 155 * t)) * Math.exp(-t * 9)).map(bq('lp', 1100)), 0.12]), 0.42)
put('coin', seq(0.45, [bell(88, 0.05), 0], [bell(95, 0.1), 0.055]), 0.4)
put('buy', room(seq(0.9, [bell(76, 0.08), 0], [bell(80, 0.08), 0.06], [bell(83, 0.1), 0.12], [bell(88, 0.2), 0.18], [hiss(0.3, 'hp', 5000, 0.7, 0.01, 0.07), 0.16, 0.3]), 0.25, 0.4), 0.6)
put('unlock', room(seq(1.5, ...[64, 68, 71, 76, 80, 83, 88].map((n, i) => [bell(n, 0.22), i * 0.075, 0.85]), [hiss(0.7, 'hp', 6000, 0.7, 0.2, 0.16), 0.3, 0.25]), 0.35, 0.6), 0.68)
put('create', room(seq(1.1, [thump(0.4, 170, 58, 0.12), 0, 1.2], ...[60, 67, 72, 76, 79].map((n, i) => [bell(n, 0.2), 0.03 + i * 0.045]), [hiss(0.5, 'bp', 3000, 0.8, 0.06, 0.12), 0, 0.35]), 0.3, 0.5), 0.68)
put('join', seq(0.4, [wood(72, 0.05), 0], [bell(79, 0.09), 0.07]), 0.5)
put('leave', seq(0.4, [bell(76, 0.06), 0], [wood(69, 0.07), 0.08]), 0.42)
put('tick', seq(0.2, [wood(81, 0.03), 0], [bell(93, 0.03), 0, 0.35]), 0.45)
put('go', room(seq(1.2, [bell(72, 0.22), 0], [bell(76, 0.22), 0], [bell(84, 0.3), 0.02], [thump(0.5, 150, 45, 0.16), 0, 1.3], [hiss(0.8, 'bp', 1500, 0.6, 0.32, 0.14), 0.05, 0.8]), 0.35, 0.6), 0.72)
put('whoosh', hiss(0.6, 'bp', 700, 0.8, 0.2, 0.12), 0.45)
put('crumble', seq(1.1, ...Array.from({ length: 12 }, (_, i) => [thump(0.12, 260 + rnd() * 300, 90, 0.02), i * 0.07 + rnd() * 0.05, 0.3 + rnd() * 0.6]), [hiss(1, 'lp', 1600, 0.7, 0.05, 0.25), 0, 0.5]), 0.5)
for (const [i, base, len] of [[0, 46, 1.9], [1, 38, 2.4]]) {
  let p = 0, j = 1
  const f1 = bq('bp', 380, 2.2), f2 = bq('bp', 880, 3)
  put(`growl${i}`, room(make(len, (t, k) => {
    if (k % 80 === 0) j = 1 + (rnd() - 0.5) * 0.55
    p = (p + (base * j * (1 + 0.25 * Math.sin((t / len) * Math.PI)) * (1 + 0.05 * Math.sin(TAU * 17 * t))) / SR) % 1
    const s = (p * 2 - 1) + noise() * 0.5
    return Math.tanh((f1(s) * 2 + f2(s)) * 2) * Math.sin(Math.PI * Math.min(1, t / len) ** 0.7) ** 1.3
  }), 0.5, 0.8), 0.72)
}

// --- Music: tiptoeing pizzicato in A minor with a wrong note or two, 108 bpm swing, 16 bars ------------------
const BEAT = 60 / 108
const LOOP = BEAT * 4 * 16
const L = buf(LOOP), R = buf(LOOP)
const at = (bar, beat) => { const b = Math.floor(beat), f = beat - b; return (bar * 4 + b + (f >= 0.5 ? 0.5 + (f - 0.5) + 0.1 : f * 1.2)) * BEAT } // light swing
const hit = (x, t, g, pan = 0) => { addRing(L, x, t, g * Math.cos((pan + 1) * Math.PI / 4)); addRing(R, x, t, g * Math.sin((pan + 1) * Math.PI / 4)) }
const CH = [[45, [57, 60, 64]], [45, [57, 60, 64]], [41, [57, 60, 65]], [40, [56, 59, 64]], [45, [57, 60, 64]], [46, [58, 62, 65]], [40, [56, 62, 64]], [45, [57, 60, 64]],
  [50, [57, 62, 65]], [50, [57, 62, 65]], [45, [57, 60, 64]], [45, [57, 60, 63]], [41, [57, 60, 65]], [46, [58, 62, 65]], [40, [56, 59, 62]], [40, [56, 62, 64]]]
const TUNE = [[[0, 76], [0.5, 75], [1, 76], [2, 72], [2.5, 71], [3, 69]], [[0.5, 64], [1, 69], [1.5, 71], [2, 72], [3, 71]], [[0, 77], [0.5, 76], [1, 77], [2, 72], [3, 69]], [[0, 68], [0.5, 71], [1, 74], [2, 76]],
  [[0, 76], [0.5, 75], [1, 76], [2, 81], [2.5, 80], [3, 76]], [[0, 77], [1, 74], [1.5, 70], [2, 74], [3, 77]], [[0, 76], [0.5, 74], [1, 71], [1.5, 68], [2, 71], [3, 74]], [[0, 72], [1, 69], [2, 57]],
  [[0, 81], [1, 80], [1.5, 81], [2, 77], [3, 74]], [[0.5, 74], [1, 77], [1.5, 81], [2, 86], [3, 84]], [[0, 83], [0.5, 84], [1, 81], [2, 76], [3, 72]], [[0, 75], [1, 75], [1.5, 76], [2, 72]],
  [[0, 77], [0.5, 79], [1, 81], [2, 77], [3, 72]], [[0, 74], [1, 70], [2, 77], [2.5, 76], [3, 74]], [[0, 71], [0.5, 74], [1, 80], [2, 83], [3, 80]], [[0, 76], [1, 68], [2, 64]]]
const cache = new Map()
const P = (n, s, b) => { const k = `${n},${s},${b}`; if (!cache.has(k)) cache.set(k, pluck(n, s, b)); return cache.get(k) }
CH.forEach(([bass, notes], bar) => {
  hit(P(bass, 0.9, 0.35), at(bar, 0), 0.95)
  hit(P(bass + 7, 0.6, 0.35), at(bar, 2), 0.75)
  if (bar % 4 === 3) hit(P(bass + 11, 0.4, 0.35), at(bar, 3.5), 0.6)
  for (const b of [1, 3]) notes.forEach((n, i) => hit(P(n, 0.3, 0.6), at(bar, b) + i * 0.006, 0.24, 0.35))
  for (const [b, n] of TUNE[bar]) { hit(P(n, 0.55, 0.75), at(bar, b), 0.62, -0.2); if (bar >= 8 || bar % 4 < 2) hit(bell(n + 12, 0.16), at(bar, b), 0.085, 0.4) }
  for (let k = 0; k < 8; k++) hit(hiss(0.05, 'hp', 7000, 0.7, 0.001, k % 2 ? 0.008 : 0.016), at(bar, k / 2), k % 2 ? 0.1 : 0.16, 0.25)
  hit(thump(0.2, 130, 52, 0.06), at(bar, 0), 0.55)
  for (const b of [1, 3]) hit(wood(bar % 8 === 7 ? 74 : 79, 0.02, 0.1), at(bar, b), 0.16, -0.4)
})
// The eerie edge: a far-off wobbling voice above, swelling every few bars.
for (const [bar, n] of [[2, 81], [6, 80], [11, 87], [14, 83]]) {
  let p = 0
  const s = BEAT * 7
  hit(make(s, (t) => { p += hz(n + 0.35 * Math.sin(TAU * 5.1 * t)) / SR; return Math.sin(TAU * p) * Math.sin((Math.PI * t) / s) ** 2 }), bar * 4 * BEAT, 0.07, 0.5)
}
const wetL = room(L, 0.22, 0, true), wetR = room(R, 0.25, 0, true)

const AMB = 16
const amb = buf(AMB)
{
  // Air and mains hum: whole periods only, so the loop closes; noise is crossfaded over its end.
  const k = bq('lp', 240, 0.7), k2 = bq('bp', 900, 0.8), extra = 2
  const n = make(AMB + extra, (t) => k(noise()) * 2.2 + k2(noise()) * 0.16 * (1 + 0.6 * Math.sin((TAU * t * 2) / AMB)))
  for (let i = 0; i < amb.length; i++) { const f = i / (extra * SR); amb[i] = f < 1 ? n[i] * Math.sqrt(f) + n[i + amb.length] * Math.sqrt(1 - f) : n[i] }
  for (let i = 0; i < amb.length; i++) { const t = i / SR; amb[i] += Math.sin(TAU * 50 * t) * 0.07 + Math.sin(TAU * 100 * t) * 0.035 + Math.sin(TAU * 0.125 * t) * Math.sin(TAU * 62 * t) * 0.09 }
  for (const at0 of [2.3, 7.9, 12.6]) { const f = 1300 + rnd() * 500; addRing(amb, room(make(0.2, (t) => Math.sin(TAU * f * (1 + t * 2) * t) * Math.exp(-t / 0.02)), 0.8, 1.2), at0, 0.13) }
}

function mp3(chs, kbps) {
  const enc = new Mp3Encoder(chs.length, SR, kbps), out = [], B = 1152
  const i16 = chs.map((c) => Int16Array.from(c, (v) => Math.max(-32768, Math.min(32767, v * 32767))))
  for (let i = 0; i < i16[0].length; i += B) { const d = enc.encodeBuffer(...i16.map((c) => c.subarray(i, i + B))); if (d.length) out.push(Buffer.from(d)) }
  const e = enc.flush()
  if (e.length) out.push(Buffer.from(e))
  return Buffer.concat(out)
}
const PAD = 0.2
const loopPad = (x) => { const n = Math.round(PAD * SR), o = new Float32Array(x.length + n * 2); for (let i = 0; i < o.length; i++) o[i] = x[(i - n + x.length * 2) % x.length]; return o }
const dir = new URL('../public/hub/', import.meta.url)
mkdirSync(dir, { recursive: true })
const map = { marker: 0.1, pad: PAD, sounds: {}, loops: { music: LOOP, ambience: AMB } }
let total = 0.35
for (const [n, x] of Object.entries(sfx)) { map.sounds[n] = [+total.toFixed(4), +(x.length / SR).toFixed(4)]; total += x.length / SR + 0.06 }
const all = buf(total)
all[Math.round(0.1 * SR)] = 0.95
for (const [n, x] of Object.entries(sfx)) add(all, x, map.sounds[n][0])
const mx = Math.max(...[wetL, wetR].map((c) => c.reduce((m, v) => Math.max(m, Math.abs(v)), 0)))
const files = { 'sfx.mp3': mp3([all], 80), 'music.mp3': mp3([wetL, wetR].map((c) => loopPad(c.map((v) => Math.tanh((v / mx) * 1.5) * 0.8))), 96), 'ambience.mp3': mp3([loopPad(peak(amb, 0.6))], 48), 'sfx.json': Buffer.from(JSON.stringify(map)) }
for (const [n, b] of Object.entries(files)) { writeFileSync(new URL(n, dir), b); console.log(n, (b.length / 1024).toFixed(0), 'KB') }
