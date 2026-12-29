// Performance overlay: F3, ?debug in the URL, or the portal's show_fps setting (FPS only).
const el = document.createElement('div')
el.className = 'perf'
el.hidden = true
let full = /[?&]debug\b/.test(location.search)
let fps = full
let frames = 0
let last = performance.now()
let worst = 0
let prev = last
export const perf = { fps: 0, worst: 0, calls: 0, tris: 0, geos: 0, texs: 0, heap: 0 }

export function installDebug() {
  document.body.append(el)
  el.hidden = !fps
  addEventListener('keydown', (e) => {
    if (e.code !== 'F3') return
    e.preventDefault()
    full = !full
    fps = full
    el.hidden = !fps
  })
}
export function showFps(on) {
  fps = on || full
  el.hidden = !fps
}
export function updateDebug(renderer, extra) {
  const now = performance.now()
  worst = Math.max(worst, now - prev)
  prev = now
  frames++
  if (now - last < 500) return
  perf.fps = (frames * 1000) / (now - last)
  perf.worst = worst
  perf.calls = renderer.info.render.calls
  perf.tris = renderer.info.render.triangles
  perf.geos = renderer.info.memory.geometries
  perf.texs = renderer.info.memory.textures
  perf.heap = (performance.memory?.usedJSHeapSize ?? 0) / 1048576
  frames = worst = 0
  last = now
  if (el.hidden) return
  el.textContent = full
    ? `${perf.fps.toFixed(0)} fps  worst ${perf.worst.toFixed(0)} ms\n${perf.calls} calls  ${(perf.tris / 1000).toFixed(0)}k tris\n${perf.geos} geo  ${perf.texs} tex  ${perf.heap.toFixed(0)} MB\n${extra()}`
    : `${perf.fps.toFixed(0)} FPS`
}
