// The five leaderboards on the title wall. Real rows from the server; loading and empty states
// say so. The Best Times board goes through the stages with the arrows (tap or click).
import { BoxGeometry, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry } from 'three'
import { BOARD_ROWS } from '../shared/config.js'
import { STAGES } from '../../shared/stages.js'
import { HALL } from '../shared/layout.js'
import { Batch, bakedColors, full, mat, plain } from './kit.js'
import { ROUND, canvas, comic, texture } from './paint.js'

const Z = -HALL.hz
export const clock = (ms) => { const t = Math.round(ms); const p = (n, l = 2) => String(n).padStart(l, '0'); return `${p(Math.floor(t / 60000))}:${p(Math.floor(t / 1000) % 60)}.${p(t % 1000, 3)}` }
export const hours = (s) => (s >= 3600 ? `${Math.floor(s / 3600)}h ${String(Math.floor(s / 60) % 60).padStart(2, '0')}m` : `${Math.max(1, Math.floor(s / 60))}m`)
const stageCode = (n) => STAGES.find((q) => q.n === n)?.code ?? '-'

const SPECS = [
  { id: 'played', title: 'MOST TIME PLAYED', c: ['#a862e8', '#7a35c4'], x: -3.0, y: 5.5, w: 5.8, h: 2.7, show: hours },
  { id: 'tower', title: 'ENDLESS TOWER THIS WEEK', c: ['#e6bd2c', '#b98a0c'], x: 3.0, y: 5.5, w: 5.8, h: 2.7, show: (n) => `FLOOR ${n}` },
  { id: 'stages', title: 'HIGHEST STAGE', c: ['#4fbf6e', '#2c8f49'], x: -4.85, y: 2.4, w: 4.6, h: 2.75, show: stageCode, foot: true },
  { id: 'times', title: 'BEST TIMES', c: ['#3f8fe0', '#2566b4'], x: 0, y: 2.4, w: 4.6, h: 2.75, show: clock, modes: true, foot: true, ring: '#4db4f0' },
  { id: 'stars', title: 'MOST STARS', c: ['#e6892c', '#b85d10'], x: 4.85, y: 2.4, w: 4.6, h: 2.75, show: String, foot: true },
]

// `ask(stage)`: fetch the times of a stage; they arrive through times().
export function buildBoards(group, own, quality) {
  let ask = () => {}
  const timesOf = new Map() // stage -> rows
  const frame = new Batch(plain)
  const hits = []
  const list = SPECS.map((s) => {
    const W = 640
    const H = Math.round((W * s.h) / s.w)
    const [c, g] = canvas(W, H)
    const map = own(texture(c, { aniso: quality.aniso, mip: true }))
    const m = new Mesh(own(new PlaneGeometry(s.w, s.h)), own(new MeshBasicMaterial({ map })))
    m.position.set(s.x, s.y, Z + 0.36)
    m.updateMatrix()
    m.matrixAutoUpdate = false
    group.add(m)
    frame.rbox(s.x, s.y, Z + 0.24, s.w + 0.16, s.h + 0.16, 0.2, '#11171a', { r: 0.03 })
    // Stand.
    if (s.foot) for (const x of [-1.2, 1.2]) { frame.box(s.x + x, 0.55, Z + 0.24, 0.14, 1.1, 0.12, '#15191b'); frame.box(s.x + x, 0.04, Z + 0.42, 0.24, 0.08, 0.7, '#15191b') }
    else for (const x of [-1.6, 1.6]) frame.box(s.x + x, 4.05, Z + 0.22, 0.12, 0.5, 0.1, '#15191b')
    const b = { ...s, c2: c, g, map, W, H, mode: 0, mesh: m, press: 0 }
    if (s.modes) {
      // Stopwatch on top.
      const y = s.y + s.h / 2 + 0.3
      frame.cyl(s.x, y, Z + 0.42, 0.36, 0.36, 0.16, s.ring, { rx: Math.PI / 2, seg: 28 })
      frame.cyl(s.x, y, Z + 0.5, 0.29, 0.29, 0.05, '#fbfbf7', { rx: Math.PI / 2, seg: 28, light: full })
      frame.rbox(s.x, y + 0.42, Z + 0.42, 0.13, 0.14, 0.12, s.ring, { r: 0.03 })
      frame.rbox(s.x + 0.27, y + 0.3, Z + 0.42, 0.1, 0.1, 0.1, s.ring, { r: 0.03, rz: -0.75 })
      b.watch = [s.x, y]
    }
    hits.push(m)
    return b
  })
  const fm = own(bakedColors(new MeshBasicMaterial()))
  const f = frame.mesh(fm)
  own(f.geometry)
  group.add(f)
  const hands = new InstancedMesh(own(new BoxGeometry(0.035, 0.2, 0.02).translate(0, 0.09, 0)), own(new MeshBasicMaterial({ color: '#1c2224' })), 1)
  hands.frustumCulled = false
  group.add(hands)

  let data // undefined = loading, null = unavailable
  const rowsOf = (b) => (data ? (b.modes ? timesOf.get(b.mode + 1) : data[b.id]) ?? [] : null)

  function draw(b) {
    const { g, W, H } = b
    g.fillStyle = '#080f22'
    g.fillRect(0, 0, W, H)
    const head = b.modes ? 62 : 58
    const l = g.createLinearGradient(0, 0, 0, head)
    l.addColorStop(0, b.c[0])
    l.addColorStop(1, b.c[1])
    g.fillStyle = l
    g.fillRect(0, 0, W, head)
    comic(g, b.title, W / 2, head / 2 + 4, 42, { fill: '#f2f2ee', stroke: '#1c2226', width: 0.2, max: W - 40 })
    let y = head + 10
    if (b.modes) {
      // < CHAINED [STANDARD] HYPER >
      for (const [x, d] of [[26, '<'], [W - 26, '>']]) {
        g.fillStyle = '#16346a'
        g.beginPath()
        g.roundRect(x - 22, y, 44, 42, 8)
        g.fill()
        g.strokeStyle = '#7fd4ff'
        g.lineWidth = 5
        g.lineCap = g.lineJoin = 'round'
        g.beginPath()
        const s = d === '<' ? -1 : 1
        g.moveTo(x - s * 6, y + 10)
        g.lineTo(x + s * 7, y + 21)
        g.lineTo(x - s * 6, y + 32)
        g.stroke()
      }
      const at = (i) => STAGES[(b.mode + i + STAGES.length) % STAGES.length].code
      comic(g, at(-1), 134, y + 23, 30, { fill: '#8f9bb0', stroke: '#0b1430', max: 150 })
      comic(g, at(1), W - 134, y + 23, 30, { fill: '#8f9bb0', stroke: '#0b1430', max: 150 })
      g.fillStyle = b.c[1]
      g.beginPath()
      g.roundRect(W / 2 - 96, y, 192, 42, 8)
      g.fill()
      comic(g, at(0), W / 2, y + 23, 32, { max: 176 })
      y += 52
    }
    const rows = rowsOf(b)
    const step = (H - y - 6) / BOARD_ROWS
    for (let i = 0; i < BOARD_ROWS; i++) {
      g.fillStyle = i % 2 ? '#0b1530' : '#0e1b3c'
      g.fillRect(10, y + i * step + 1, W - 20, step - 2)
    }
    if (!rows?.length) {
      const msg = data === undefined ? 'Loading…' : data === null ? 'Boards are resting. Back soon!' : b.modes ? (timesOf.has(b.mode + 1) ? 'No time yet. Be the first!' : 'Loading…') : 'Nobody here yet. Be the first!'
      comic(g, msg, W / 2, y + (H - y) / 2 - 4, 34, { fill: '#a9c4e6', width: 0.16, stroke: '#081022', font: ROUND, max: W - 60 })
    } else rows.slice(0, BOARD_ROWS).forEach(([name, value], i) => {
      const cy = y + (i + 0.5) * step + 1
      const color = ['#ffd62e', '#e8edf2', '#f0964a'][i] ?? '#e2e8ee'
      const size = Math.min(30, step * 0.74)
      comic(g, `#${i + 1}`, 30, cy, size, { fill: color, width: 0, align: 'left', font: ROUND })
      comic(g, name, 108, cy, size, { fill: '#eef2f5', width: 0, align: 'left', font: ROUND, max: W - 340 })
      comic(g, b.show(value), W - 28, cy, size, { fill: color, width: 0, align: 'right', font: ROUND })
    })
    b.map.needsUpdate = true
  }
  list.forEach(draw)
  const M = new Matrix4()
  let tick = -1
  return {
    hits, list,
    set(next) { data = next; list.forEach(draw) },
    // The board starts at the stage the player is on.
    follow(n, fn) { ask = fn; const b = list.find((x) => x.modes); b.mode = n - 1; ask(n); draw(b) },
    times(n, rows) { timesOf.set(n, rows ?? []); const b = list.find((x) => x.modes); if (b.mode === n - 1) draw(b) },
    redraw() { list.forEach(draw) },
    // A click on a board: returns true when it hit an arrow (or the tabs next to them).
    click(hit) {
      const b = list.find((x) => x.mesh === hit.object)
      if (!b?.modes) return false
      const u = hit.uv.x
      const y = (1 - hit.uv.y) * b.H
      if (y > 150) return false
      const d = u < 0.36 ? -1 : u > 0.64 ? 1 : 0
      if (!d) return false
      b.mode = (b.mode + d + STAGES.length) % STAGES.length
      ask(b.mode + 1)
      draw(b)
      return true
    },
    update(time) {
      // The watch hands tick once a second.
      const s = Math.floor(time)
      if (s === tick) return
      tick = s
      list.filter((b) => b.watch).forEach((b, i) => hands.setMatrixAt(i, M.copy(mat(b.watch[0], b.watch[1], Z + 0.54, 0, 0, -((s * (i + 1)) % 60) * (Math.PI / 30)))))
      hands.instanceMatrix.needsUpdate = true
    },
    dispose() { hands.dispose() },
  }
}
