// The player's hub settings, kept on this device. Volumes, graphics and sensitivity are also
// Bloxity settings: inside Bloxity its menu is the master and changes there arrive here; changes
// made here are saved to Bloxity (settings.set) so the runs use them too.
import * as bloxity from '../core/bloxity.js'
import { COARSE_POINTER } from '../config.js'

const KEY = 'hof.hub.settings'
const systemCalm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
const DEF = { music: 70, sfx: 85, quality: 'Auto', sensitivity: 1, calm: systemCalm }
export const settings = { ...DEF }
try {
  Object.assign(settings, JSON.parse(localStorage.getItem(KEY) ?? '{}'))
} catch {
  // Storage blocked or broken: the defaults are fine.
}
const listeners = new Set()
export const onSettings = (fn) => { listeners.add(fn); fn(settings); return () => listeners.delete(fn) }
const emit = () => { for (const fn of listeners) fn(settings) }

export function setSetting(key, value) {
  settings[key] = value
  try {
    localStorage.setItem(KEY, JSON.stringify(settings))
  } catch {
    // Lasts for this visit.
  }
  push(key)
  emit()
}
// The runs read bloxity.settings; there the effects volume is the master volume.
function push(key) {
  const s = bloxity.settings
  const out = {}
  if (key === 'music' || key === 'sfx') {
    out.master_volume = settings.sfx
    out.music_volume = Math.min(100, Math.round((settings.music / Math.max(1, settings.sfx)) * 100))
  }
  if (key === 'sensitivity') out.camera_sensitivity = settings.sensitivity
  if (key === 'quality' && settings.quality !== 'Auto') out.graphics_quality = settings.quality
  if (!Object.keys(out).length) return
  Object.assign(s, out)
  try {
    bloxity.sdk()?.settings?.set?.(out)
  } catch {
    // Kept on this device.
  }
}
let busy = false
export function followBloxity() {
  return bloxity.onSetting((key, value) => {
    if (busy || !bloxity.sdk()?.portal?.isEmbeddedInLegion?.()) return
    busy = true
    if (key === 'master_volume') settings.sfx = value
    if (key === 'music_volume' || key === 'master_volume') settings.music = Math.round((bloxity.settings.music_volume * bloxity.settings.master_volume) / 100)
    if (key === 'camera_sensitivity') settings.sensitivity = value
    if (key === 'graphics_quality') settings.quality = value === 'Ultra' ? 'High' : value
    busy = false
    emit()
  })
}
// What the runs start with when nothing came from Bloxity.
export function handOver() { for (const k of ['music', 'sensitivity', 'quality']) push(k) }

// --- Graphics -------------------------------------------------------------------------------------
const LEVELS = {
  Low: { low: true, dpr: 0.9, aniso: 2, particles: 0.35, farRate: 0 },
  Medium: { low: false, dpr: 1.3, aniso: 4, particles: 0.7, farRate: 14 },
  High: { low: false, dpr: 1.9, aniso: 8, particles: 1, farRate: 22 },
}
const ORDER = ['Low', 'Medium', 'High']
const weak = () => (navigator.deviceMemory && navigator.deviceMemory <= 3) || (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4 && COARSE_POINTER)
export function createQuality(apply) {
  let level = settings.quality === 'Auto' ? (COARSE_POINTER ? (weak() ? 'Low' : 'Medium') : 'High') : settings.quality
  let chosen = settings.quality
  let scale = 1
  let hold = 4
  let sum = 0
  let n = 0
  let good = 0
  let raises = 0
  const q = {
    get level() { return level },
    get scale() { return scale },
    get preset() { return LEVELS[level] ?? LEVELS.Medium },
    ratio: () => Math.min(devicePixelRatio || 1, q.preset.dpr) * scale,
    choose(name) {
      if (name === chosen) return
      chosen = name
      if (name !== 'Auto') { level = name; scale = 1 }
      hold = 3
      raises = 0
      apply(q)
    },
    hold(s) { hold = Math.max(hold, s) },
    // Every frame's time in ms. Dynamic resolution works in every mode, levels change only in Auto.
    sample(ms) {
      if (document.hidden || ms > 300) return
      if (hold > 0) { hold -= ms / 1000; sum = n = 0; return }
      sum += ms
      n++
      if (sum < 2000) return
      const avg = sum / n
      sum = n = 0
      const i = ORDER.indexOf(level)
      if (avg > 18.6) {
        good = 0
        if (scale > 0.66) scale = Math.max(0.62, scale - 0.14)
        else if (chosen === 'Auto' && i > 0) { level = ORDER[i - 1]; scale = 0.9 }
        else return
      } else if (avg < 13 && raises < 3) {
        if (++good < 4) return
        good = 0
        if (scale < 1) scale = Math.min(1, scale + 0.14)
        else return
        raises++
      } else { good = 0; return }
      hold = 2.5
      apply(q)
    },
  }
  return q
}
