// Picks the graphics level and lowers it when frames stay slow. The player's own choice
// (Bloxity graphics_quality) is the ceiling; automatic steps only ever go below it.
import { AUTO_QUALITY as A, DEFAULT_GRAPHICS, QUALITY_ORDER, graphicsPreset } from '../config.js'

let chosen = DEFAULT_GRAPHICS
let level = DEFAULT_GRAPHICS
let dprScale = 1
let sum = 0
let frames = 0
let clock = 0
let raises = 0
let good = 0
let hold = 6 // s without judging after start or a change
const listeners = new Set()

export const quality = {
  get level() { return level },
  get dprScale() { return dprScale },
  get preset() { return graphicsPreset(level) },
  auto: true,
}
export const onQuality = (fn) => listeners.add(fn)
const emit = () => { hold = 4; for (const fn of listeners) fn(quality.preset, level) }

export function setChosenQuality(name) {
  if (!QUALITY_ORDER.includes(name)) return
  chosen = level = name
  dprScale = 1
  raises = 0
  emit()
}
export const holdQuality = (s) => { hold = Math.max(hold, s) }

// Battery saver: 30 pictures a second (hub settings). Chosen on this device, kept here.
const SAVER = 'hof.saver'
let saver = false
try { saver = localStorage.getItem(SAVER) === '1' } catch { /* storage blocked: off */ }
export const batterySaver = () => saver
export function setBatterySaver(on) {
  saver = on
  hold = 4
  try { localStorage.setItem(SAVER, on ? '1' : '0') } catch { /* lasts for this page */ }
}
// True when this frame is to be left out. A little slack, so 60 Hz screens give a steady 30.
export const skipFrame = (ms) => saver && ms < 29

export function sampleFrame(ms) {
  if (saver) ms *= 0.5 // judged as if at full speed
  if (!quality.auto || document.hidden || ms > 400) return
  if (hold > 0) { hold -= ms / 1000; sum = frames = clock = 0; return }
  sum += ms
  frames++
  clock += ms / 1000
  if (clock < A.window) return
  const avg = sum / frames
  sum = frames = clock = 0
  const i = QUALITY_ORDER.indexOf(level)
  if (avg > A.slowMs) {
    good = 0
    // Fewer pixels first (invisible in play), then a lower level.
    if (dprScale > A.minDprScale + 0.01) dprScale = Math.max(A.minDprScale, dprScale - (avg > A.slowMs * 1.35 ? 0.2 : 0.1)) // far too slow: a bigger step
    else if (i > 0) { level = QUALITY_ORDER[i - 1]; dprScale = 0.8 }
    else return
    emit()
  } else if (avg < A.fastMs && raises < 4) {
    if (++good < 5) return
    good = 0
    raises++
    if (dprScale < 1) dprScale = Math.min(1, dprScale + 0.1)
    else if (i < QUALITY_ORDER.indexOf(chosen)) level = QUALITY_ORDER[i + 1]
    else return
    emit()
  } else good = 0
}
