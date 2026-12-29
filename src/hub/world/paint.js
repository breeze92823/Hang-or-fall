// Every picture in the hub, drawn in code (own work): tiles, signs, the cave drawings, cracks,
// the map picture, screens and boards.
import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, SRGBColorSpace } from 'three'

export const COMIC = "'Luckiest Guy', 'Fredoka Hub', system-ui, sans-serif"
export const ROUND = "'Fredoka Hub', 'Montserrat', system-ui, sans-serif"

let seed = 7
const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646 }
export const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')] }
export function texture(c, { repeat = false, aniso = 4, mip = true } = {}) {
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  t.anisotropy = aniso
  if (repeat) t.wrapS = t.wrapT = RepeatWrapping
  t.generateMipmaps = mip
  t.minFilter = mip ? LinearMipmapLinearFilter : LinearFilter
  return t
}

// Outlined comic lettering.
export function comic(g, text, x, y, size, { fill = '#fff', stroke = '#13232b', width = 0.22, align = 'center', font = COMIC, max = 0, depth = 0 } = {}) {
  g.font = `${font === COMIC ? 400 : 600} ${size}px ${font}`
  if (max) {
    const w = g.measureText(text).width
    if (w > max) { size *= max / w; g.font = `${font === COMIC ? 400 : 600} ${size}px ${font}` }
  }
  g.textAlign = align
  g.textBaseline = 'middle'
  g.lineJoin = 'round'
  if (width) {
    g.strokeStyle = stroke
    g.lineWidth = size * width
    for (let d = depth; d >= 0; d -= 2) g.strokeText(text, x, y + d)
  }
  g.fillStyle = fill
  g.fillText(text, x, y)
  return size
}

// Small glazed mosaic: 8 x 8 tiles, seamless.
export function mosaic(aniso) {
  const N = 8
  const S = 512
  const [c, g] = canvas(S, S)
  g.fillStyle = '#c9c6b8'
  g.fillRect(0, 0, S, S)
  const t = S / N
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const k = 236 + rnd() * 19
    const w = rnd() * 6 - 3
    g.fillStyle = `rgb(${k + w},${k},${k - w})`
    g.beginPath()
    g.roundRect(x * t + 2.5, y * t + 2.5, t - 5, t - 5, 5)
    g.fill()
    const s = g.createLinearGradient(x * t, y * t, x * t, y * t + t)
    s.addColorStop(0, 'rgba(255,255,255,0.32)')
    s.addColorStop(0.35, 'rgba(255,255,255,0)')
    s.addColorStop(1, 'rgba(70,60,20,0.10)')
    g.fillStyle = s
    g.fill()
  }
  return texture(c, { repeat: true, aniso })
}
// Big white floor tile with a beige joint.
export function floorTile(aniso) {
  const S = 512
  const [c, g] = canvas(S, S)
  g.fillStyle = '#d3cdb4'
  g.fillRect(0, 0, S, S)
  g.fillStyle = '#fbfaf4'
  g.beginPath()
  g.roundRect(7, 7, S - 14, S - 14, 6)
  g.fill()
  for (let i = 0; i < 70; i++) {
    g.fillStyle = `rgba(150,140,110,${rnd() * 0.012})`
    g.beginPath()
    g.ellipse(rnd() * S, rnd() * S, 20 + rnd() * 70, 12 + rnd() * 40, rnd() * 3, 0, 7)
    g.fill()
  }
  g.strokeStyle = 'rgba(255,255,255,0.9)'
  g.lineWidth = 3
  g.strokeRect(10, 10, S - 20, S - 20)
  return texture(c, { repeat: true, aniso })
}

// --- The cave drawing: what happens to you in this game -----------------------------------------------
function scratch(g, pts, w, close = false) {
  // A dry brush: a few uneven strokes on top of each other.
  for (let k = 0; k < 3; k++) {
    g.lineWidth = w * (0.55 + rnd() * 0.5)
    g.globalAlpha = 0.75
    g.beginPath()
    pts.forEach(([x, y], i) => {
      const a = x + (rnd() - 0.5) * w * 0.55
      const b = y + (rnd() - 0.5) * w * 0.55
      if (i) g.lineTo(a, b)
      else g.moveTo(a, b)
    })
    if (close) g.closePath()
    g.stroke()
  }
  g.globalAlpha = 1
}
const blob = (g, x, y, rx, ry, a = 0) => { g.beginPath(); g.ellipse(x, y, rx, ry, a, 0, 7); g.fill() }
function beast(g, x, y, s, eat) {
  g.save()
  g.translate(x, y)
  g.scale(s, s)
  scratch(g, [[0, -46], [30, -62], [72, -58], [112, -40], [140, -20]], 15)
  scratch(g, [[4, -40], [34, -40], [80, -34], [120, -18]], 9)
  for (let i = 0; i < 8; i++) scratch(g, [[14 + i * 14, -54 + i * 2], [10 + i * 14, -28 + i * 2]], 4)
  for (let i = 0; i < 9; i++) scratch(g, [[2 + i * 15, -56 + Math.abs(i - 3) * 3], [6 + i * 15, -72 + Math.abs(i - 3) * 4]], 4)
  scratch(g, [[4, -44], [-18, -20], [2, 10], [-10, 36], [8, 38]], 8)
  scratch(g, [[16, -40], [14, -12], [34, 12], [26, 38], [44, 38]], 7)
  scratch(g, [[116, -26], [128, 4], [156, 22], [190, 36]], 8)
  scratch(g, [[106, -26], [104, 4], [128, 26], [160, 40]], 7)
  scratch(g, [[128, -26], [150, -22], [170, eat ? 4 : -14]], 13)
  blob(g, eat ? 176 : 168, eat ? 8 : -14, 20, 12, eat ? 0.9 : 0.2)
  scratch(g, eat ? [[182, 14], [196, 30]] : [[176, -8], [192, -2]], 6)
  g.restore()
}
function man(g, x, y, s, pose) {
  g.save()
  g.translate(x, y)
  g.scale(s, s)
  blob(g, 0, -48, 9, 10)
  const P = {
    walk: [[[0, -40], [0, -10]], [[0, -34], [-14, -18]], [[0, -34], [15, -24]], [[0, -10], [-13, 14], [-18, 18]], [[0, -10], [12, 6], [16, 20]]],
    hang: [[[0, -40], [2, -6]], [[0, -36], [-13, -62], [-10, -84]], [[0, -36], [13, -60], [14, -84]], [[2, -6], [-10, 16], [-4, 34]], [[2, -6], [14, 12], [10, 32]]],
    fall: [[[0, -40], [16, -14]], [[4, -36], [-20, -40], [-30, -56]], [[4, -36], [24, -52], [40, -50]], [[16, -14], [34, -26], [50, -20]], [[16, -14], [20, 8], [42, 10]]],
  }[pose]
  for (const l of P) scratch(g, l, 8)
  g.restore()
}
export function caveDrawing(aniso) {
  const [c, g] = canvas(1024, 640)
  g.strokeStyle = g.fillStyle = '#7a1610'
  g.lineCap = g.lineJoin = 'round'
  const arrow = (x, y) => { scratch(g, [[x, y], [x + 46, y]], 6); scratch(g, [[x + 32, y - 13], [x + 48, y], [x + 32, y + 13]], 6) }
  const rays = (x, y, n, r0, r1, a0, a1) => { for (let i = 0; i < n; i++) { const a = a0 + ((a1 - a0) * i) / (n - 1); scratch(g, [[x + Math.cos(a) * r0, y + Math.sin(a) * r0], [x + Math.cos(a) * r1, y + Math.sin(a) * r1]], 5) } }
  // Row 1: off the ledge, onto a pipe, down.
  for (let i = 0; i < 5; i++) scratch(g, [[40 + rnd() * 10, 222 + i * 7], [216 - rnd() * 14, 218 + i * 7]], 9)
  scratch(g, [[60, 250], [56, 284]], 9)
  scratch(g, [[196, 250], [204, 280]], 9)
  man(g, 118, 196, 1.15, 'walk')
  rays(126, 128, 5, 34, 66, -1.7, -0.1)
  arrow(252, 200)
  scratch(g, [[320, 104], [650, 78]], 13)
  for (const x of [396, 560]) { scratch(g, [[x, 96 - (x - 320) * 0.05], [x, 60]], 9); scratch(g, [[x - 18, 58], [x + 18, 56]], 9) }
  man(g, 474, 184, 1.12, 'hang')
  arrow(590, 200)
  scratch(g, [[676, 76], [930, 46], [934, 104], [986, 104]], 13)
  scratch(g, [[748, 66], [748, 34]], 9)
  man(g, 868, 268, 1.05, 'fall')
  for (let i = 0; i < 5; i++) scratch(g, [[800 + i * 22, 130 + i * 9], [790 + i * 25, 178 + i * 9]], 5)
  // Row 2: a noise, something hears it, dinner.
  scratch(g, [[70, 548], [130, 540], [196, 552]], 14)
  blob(g, 62, 536, 11, 11)
  scratch(g, [[40, 560], [230, 562]], 7)
  rays(122, 524, 6, 30, 78, -2.8, -0.4)
  arrow(236, 512)
  beast(g, 320, 548, 1.28, false)
  for (let i = 0; i < 3; i++) { g.lineWidth = 6; g.beginPath(); g.arc(566, 516, 26 + i * 18, -1.0, 0.35); g.stroke() }
  arrow(640, 540)
  beast(g, 720, 552, 1.22, true)
  scratch(g, [[916, 604], [1004, 612]], 12)
  rays(962, 590, 4, 26, 52, -1.9, -0.6)
  // Weathered: bits of paint are missing.
  g.globalCompositeOperation = 'destination-out'
  for (let i = 0; i < 900; i++) { g.globalAlpha = 0.35 + rnd() * 0.5; blob(g, rnd() * 1024, rnd() * 640, 1 + rnd() * 3, 1 + rnd() * 2) }
  return texture(c, { aniso })
}

// Cracks spreading from the hole in the stall wall. u, v = wall coordinates 0..1.
export function cracks(list) {
  const [c, g] = canvas(1024, 512)
  g.strokeStyle = '#2b2417'
  g.lineCap = 'round'
  const grow = (x, y, a, len, w) => {
    while (len > 0) {
      const s = 12 + rnd() * 22
      const nx = x + Math.cos(a) * s
      const ny = y + Math.sin(a) * s
      g.lineWidth = Math.max(0.8, w)
      g.beginPath()
      g.moveTo(x, y)
      g.lineTo(nx, ny)
      g.stroke()
      if (rnd() < 0.3 && w > 1.2) grow(nx, ny, a + (rnd() < 0.5 ? 0.9 : -0.9), len * 0.45, w * 0.55)
      x = nx
      y = ny
      len -= s
      w *= 0.86
      a += (rnd() - 0.5) * 1.3
    }
  }
  for (const [u, v, a, len] of list) grow(u * 1024, v * 512, a, len, 4.2)
  return texture(c, {})
}

// The map picture: a warm hall of pillars and pipes.
export function mapPicture(w = 512, h = 288) {
  const [c, g] = canvas(w, h)
  const G = (y0, y1, ...s) => { const l = g.createLinearGradient(0, y0 * h, 0, y1 * h); s.forEach((x, i) => l.addColorStop(i / (s.length - 1), x)); return l }
  g.fillStyle = G(0, 1, '#4a3111', '#9a6b22', '#c48a33', '#8a5c1c')
  g.fillRect(0, 0, w, h)
  // Ceiling and beams run to a vanishing point.
  const vx = w * 0.52
  const vy = h * 0.55
  g.strokeStyle = '#2c1c09'
  for (const x of [-0.6, -0.25, 0.1, 0.42, 0.62, 0.95, 1.3, 1.65]) {
    g.lineWidth = 5
    g.beginPath()
    g.moveTo(x * w, 0)
    g.lineTo(vx + (x * w - vx) * 0.12, vy - h * 0.09)
    g.stroke()
  }
  for (const [y, l] of [[0.1, 9], [0.24, 6], [0.33, 4], [0.39, 3]]) { g.lineWidth = l; g.beginPath(); g.moveTo(0, y * h); g.lineTo(w, y * h + 4); g.stroke() }
  for (const [x, y, s] of [[0.2, 0.17, 1], [0.78, 0.15, 1.1], [0.42, 0.285, 0.55], [0.63, 0.285, 0.55]]) {
    g.fillStyle = '#fff3c4'
    g.shadowColor = '#ffe9a0'
    g.shadowBlur = 26 * s
    g.fillRect(x * w - 30 * s, y * h, 60 * s, 7 * s)
    g.shadowBlur = 0
  }
  for (const [x, s] of [[0.36, 0.5], [0.68, 0.48], [0.5, 0.3], [0.13, 1], [0.92, 1.12]]) {
    const pw = w * 0.13 * s
    const top = vy - h * 0.46 * s
    const l = g.createLinearGradient(x * w - pw / 2, 0, x * w + pw / 2, 0)
    ;['#7a541d', '#d9a850', '#e6bb66', '#a87729', '#5d3f14'].forEach((q, i) => l.addColorStop(i / 4, q))
    g.fillStyle = l
    g.fillRect(x * w - pw / 2, top, pw, h)
  }
  g.fillStyle = G(0.55, 1, 'rgba(60,38,10,0)', 'rgba(40,24,6,0.75)')
  g.fillRect(0, 0, w, h)
  return c
}

export function sign(text, bg, slant = 0) {
  const [c, g] = canvas(768, 224)
  const l = g.createLinearGradient(0, 0, 0, 224)
  l.addColorStop(0, bg[0])
  l.addColorStop(1, bg[1])
  g.fillStyle = '#f7f5ee'
  g.fillRect(0, 0, 768, 224)
  g.fillStyle = l
  g.fillRect(16, 16, 736, 192)
  g.save()
  g.transform(1, 0, slant, 1, -slant * 118, 0)
  comic(g, text, 384, 122, 148, { fill: '#f4f3ee', stroke: '#151515', width: 0.17, max: 660, depth: 6 })
  g.restore()
  return texture(c, { aniso: 8 })
}
export function titleTexture() {
  const [c, g] = canvas(1536, 256)
  comic(g, 'HANG OR FALL', 768, 140, 218, { fill: '#1fd3cb', stroke: '#0e3a3c', width: 0.09, max: 1440 })
  return texture(c, { aniso: 8 })
}
export function radial(stops, S = 128) {
  const [c, g] = canvas(S, S)
  const r = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2)
  stops.forEach(([k, col]) => r.addColorStop(k, col))
  g.fillStyle = r
  g.fillRect(0, 0, S, S)
  return texture(c)
}
