// Small helpers for the interface: elements, number count-up, coins that fly to the counter.
import css from './hub.css?inline'
import { COIN, DEFS } from './icons.js'

export const el = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild }
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
export const T = (text, cls = '') => `<span class="t ${cls}">${text}</span>`
export const fmt = (n) => Math.round(n).toLocaleString('en-US')
export const coin = `<span class="c">${COIN}</span>`
export const again = (e, cls) => { if (!e) return; e.classList.remove(cls); void e.offsetWidth; e.classList.add(cls); e.addEventListener('animationend', () => e.classList.remove(cls), { once: true }) }

export function createRoot() {
  const root = el(`<div class="hubui">${DEFS}<canvas class="shot"></canvas><div class="hud-in"></div><div class="wins"></div></div>`)
  // The styles leave with the hub: names like .btn and .card mean something else in a run.
  const style = document.createElement('style')
  style.textContent = css
  root.prepend(style)
  document.body.append(root)
  return root
}

// A number that runs to its new value.
export class Counter {
  constructor(get) { this.get = get; this.shown = 0; this.value = 0; this.raf = 0 }
  paint() { for (const e of this.get()) e.textContent = fmt(this.shown) }
  set(v, instant = false) {
    this.value = v
    cancelAnimationFrame(this.raf)
    if (instant || document.hidden) { this.shown = v; return this.paint() }
    const from = this.shown
    const t0 = performance.now()
    const run = (t) => {
      const k = Math.min(1, (t - t0) / 550)
      this.shown = from + (v - from) * (1 - (1 - k) ** 3)
      if (k >= 1) this.shown = v
      this.paint()
      if (k < 1) this.raf = requestAnimationFrame(run)
    }
    this.raf = requestAnimationFrame(run)
  }
  stop() { cancelAnimationFrame(this.raf) }
}

// Coins from one element to another. `each` runs when one lands.
export function flyCoins(root, from, to, n, each) {
  if (!from || !to) return
  const a = from.getBoundingClientRect()
  const b = to.getBoundingClientRect()
  if (!a.width || !b.width) return
  for (let i = 0; i < n; i++) {
    const c = el(`<span class="fly">${COIN}</span>`)
    root.append(c)
    const x0 = a.left + a.width / 2
    const y0 = a.top + a.height / 2
    const x1 = b.left + b.width / 2
    const y1 = b.top + b.height / 2
    const mx = x0 + (Math.random() - 0.5) * 190
    const my = y0 - 40 - Math.random() * 110
    const run = c.animate([
      { transform: `translate(${x0}px, ${y0}px) scale(0.4)`, opacity: 0 },
      { transform: `translate(${mx}px, ${my}px) scale(1.15)`, opacity: 1, offset: 0.35, easing: 'ease-in' },
      { transform: `translate(${x1}px, ${y1}px) scale(0.75)`, opacity: 1 },
    ], { duration: 620 + i * 45, delay: i * 28, fill: 'both', easing: 'ease-out' })
    run.onfinish = () => { c.remove(); each?.(i) }
    run.oncancel = () => c.remove()
  }
}
