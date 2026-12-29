// The decal atlas: sign lettering and the red wall drawing, painted on one canvas.
import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter, SRGBColorSpace } from 'three'
import { FONT_COMIC } from '../config.js'
import { mulberry32 } from '../shared/rules.js'

const W = 2048
const H = 1024
// name -> [x, y, w, h] in atlas pixels
export const ATLAS = {
  drawing: [0, 0, 1200, 560],
  person: [1216, 0, 820, 200],
  step: [1216, 210, 820, 130],
  shop: [1216, 350, 400, 170],
  upgrades: [0, 570, 760, 200],
  equipment: [770, 570, 700, 170],
  lobby: [0, 780, 1200, 160],
  soon: [1216, 780, 820, 160],
}
export const uvRect = (name) => {
  const [x, y, w, h] = ATLAS[name]
  return [x / W, 1 - (y + h) / H, (x + w) / W, 1 - y / H]
}
export const aspectOf = (name) => ATLAS[name][2] / ATLAS[name][3]

function text(ctx, name, str, { fill, stroke = null, line = 14, slant = 0, pad = 14, font = FONT_COMIC }) {
  const [x, y, w, h] = ATLAS[name]
  ctx.save()
  ctx.beginPath()
  ctx.rect(x, y, w, h)
  ctx.clip()
  let size = h * 0.92
  ctx.font = `${size}px ${font}`
  const m = ctx.measureText(str).width
  const fit = (w - pad * 2) / m
  if (fit < 1) size *= fit
  ctx.font = `${size}px ${font}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.translate(x + w / 2, y + h / 2 + size * 0.06)
  ctx.transform(1, 0, slant, 1, 0, 0)
  ctx.lineJoin = 'round'
  if (stroke) {
    ctx.strokeStyle = stroke
    ctx.lineWidth = line
    ctx.strokeText(str, 0, 0)
  }
  ctx.fillStyle = fill
  ctx.fillText(str, 0, 0)
  ctx.restore()
}

// Chalky brush strokes: every segment is drawn a few times with a little wobble.
function brush(ctx, rnd, color) {
  const seg = (pts, w) => {
    for (let pass = 0; pass < 3; pass++) {
      ctx.strokeStyle = color
      ctx.globalAlpha = 0.55 + rnd() * 0.35
      ctx.lineWidth = w * (0.6 + rnd() * 0.5)
      ctx.beginPath()
      pts.forEach(([x, y], i) => {
        const j = w * 0.22
        const px = x + (rnd() - 0.5) * j
        const py = y + (rnd() - 0.5) * j
        if (i) ctx.lineTo(px, py)
        else ctx.moveTo(px, py)
      })
      ctx.stroke()
    }
    ctx.globalAlpha = 1
  }
  const blob = (x, y, r) => {
    ctx.fillStyle = color
    for (let k = 0; k < 4; k++) {
      ctx.globalAlpha = 0.6
      ctx.beginPath()
      ctx.ellipse(x + (rnd() - 0.5) * r * 0.3, y + (rnd() - 0.5) * r * 0.3, r, r * 0.95, 0, 0, 7)
      ctx.fill()
    }
    ctx.globalAlpha = 1
  }
  return { seg, blob }
}

function drawing(ctx) {
  const rnd = mulberry32(11)
  const { seg, blob } = brush(ctx, rnd, '#ffffff')
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  const rays = (cx, cy, r0, r1, from, to, n, w = 6) => {
    for (let i = 0; i < n; i++) {
      const a = from + ((to - from) * i) / (n - 1)
      seg([[cx + Math.cos(a) * r0, cy + Math.sin(a) * r0], [cx + Math.cos(a) * r1, cy + Math.sin(a) * r1]], w)
    }
  }
  const arrow = (x, y, l = 54) => {
    seg([[x, y], [x + l, y]], 7)
    seg([[x + l - 18, y - 14], [x + l, y], [x + l - 18, y + 14]], 7)
  }

  // Row 1: walk off the ledge -> hang from the pipe -> fall.
  for (let k = 0; k < 5; k++) seg([[30, 210 + k * 7], [215, 206 + k * 7]], 9)
  for (let k = 0; k < 11; k++) seg([[36 + k * 17, 238], [28 + k * 17 + rnd() * 10, 262 + rnd() * 14]], 6)
  blob(128, 84, 15)
  seg([[126, 100], [118, 150]], 17)
  seg([[124, 112], [146, 132], [160, 124]], 8)
  seg([[122, 112], [100, 134], [104, 150]], 8)
  seg([[118, 150], [140, 176], [136, 204]], 10)
  seg([[117, 150], [100, 178], [84, 202]], 10)
  rays(140, 90, 44, 82, -1.25, 0.05, 5)
  arrow(262, 170)
  seg([[352, 104], [560, 96], [745, 92]], 13)
  for (const x of [420, 640]) {
    seg([[x, 100], [x, 74]], 9)
    seg([[x - 18, 72], [x + 18, 72]], 9)
  }
  blob(548, 140, 15)
  seg([[540, 158], [520, 212]], 17)
  seg([[546, 160], [540, 128], [536, 98]], 8)
  seg([[536, 162], [558, 130], [572, 98]], 8)
  seg([[520, 212], [536, 240], [510, 262]], 10)
  seg([[518, 210], [492, 236], [474, 232]], 10)
  arrow(648, 188)
  seg([[770, 92], [985, 84], [1010, 84], [1012, 134], [1090, 132]], 13)
  for (const x of [838]) {
    seg([[x, 90], [x, 64]], 9)
    seg([[x - 18, 62], [x + 18, 62]], 9)
  }
  for (let k = 0; k < 5; k++) seg([[812 + k * 34, 132 + (k % 2) * 16], [826 + k * 34, 172 + (k % 2) * 18]], 6)
  blob(908, 236, 15)
  seg([[922, 246], [972, 262]], 17)
  seg([[926, 244], [938, 206], [962, 196]], 8)
  seg([[934, 252], [916, 276], [934, 290]], 8)
  seg([[970, 260], [1006, 236], [1018, 204]], 10)
  seg([[972, 264], [1010, 262], [1044, 278]], 10)

  // Row 2: the fallen player makes noise -> the beast hears it -> the beast eats.
  const fallen = (x, y) => {
    seg([[x - 70, y + 14], [x + 80, y + 10]], 9)
    blob(x + 40, y - 8, 13)
    seg([[x + 28, y - 2], [x - 26, y]], 16)
    seg([[x - 26, y], [x - 62, y + 8]], 9)
    seg([[x + 14, y], [x + 34, y + 10], [x + 58, y + 8]], 8)
  }
  fallen(98, 494)
  rays(104, 476, 40, 104, -2.75, -0.4, 6)
  arrow(214, 452, 46)
  const beast = (x, y, down) => {
    const spine = [[x, y - 8], [x + 34, y - 38], [x + 84, y - 40], [x + 134, y - 24], [x + 172, y - 2]]
    seg(spine, 24)
    for (const [px, py] of spine) for (let k = -1; k < 2; k++) seg([[px + k * 13, py - 10], [px + k * 13 + 3, py - 27]], 8)
    // Ribs
    for (let k = 0; k < 6; k++) {
      const px = x + 34 + k * 20
      const py = y - 36 + k * 5
      seg([[px, py], [px + 11, py + 28], [px + 2, py + 52]], 7)
    }
    seg([[x + 40, y + 24], [x + 96, y + 26], [x + 146, y + 28]], 8)
    // Hind legs, front legs
    seg([[x + 6, y - 4], [x + 26, y + 40], [x - 14, y + 78], [x - 4, y + 118], [x + 16, y + 122]], 14)
    seg([[x + 20, y + 2], [x + 48, y + 42], [x + 16, y + 82], [x + 26, y + 118], [x + 46, y + 120]], 11)
    seg([[x + 146, y + 4], [x + 132, y + 58], [x + 166, y + 112], [x + 200, y + 120]], 13)
    seg([[x + 164, y + 8], [x + 176, y + 58], [x + 222, y + 104], [x + 258, y + 112]], 11)
    // Head
    const hx = x + 206
    const hy = y + (down ? 40 : 6)
    seg([[x + 170, y - 2], [hx - 8, hy - 8]], 20)
    seg([[hx - 14, hy - 6], [hx + 16, hy + 2], [hx + 42, hy + (down ? 30 : 12)]], 25)
    seg([[hx + 4, hy + 18], [hx + 34, hy + (down ? 46 : 32)]], 9)
  }
  beast(320, 392, false)
  for (let k = 0; k < 3; k++) {
    const r = 34 + k * 24
    const pts = []
    for (let a = -0.7; a <= 0.75; a += 0.2) pts.push([576 + Math.cos(a) * r, 374 + Math.sin(a) * r * 1.25])
    seg(pts, 7)
  }
  arrow(690, 440, 52)
  beast(808, 386, true)
  fallen(1102, 500)
  rays(1096, 470, 30, 74, -1.4, -0.35, 3)
  // Scratches: rub a little paint off so it sits in the wall.
  ctx.globalCompositeOperation = 'destination-out'
  for (let k = 0; k < 2600; k++) {
    ctx.globalAlpha = rnd() * 0.5
    ctx.fillRect(rnd() * 1200, rnd() * 560, 1 + rnd() * 5, 1 + rnd() * 2)
  }
  ctx.globalCompositeOperation = 'source-over'
  ctx.globalAlpha = 1
}

export function paintDecals(scale = 1) {
  const canvas = document.createElement('canvas')
  canvas.width = W * scale
  canvas.height = H * scale
  const ctx = canvas.getContext('2d')
  ctx.scale(scale, scale)
  drawing(ctx)
  text(ctx, 'person', '3RD PERSON', { fill: '#4fb4dc' })
  text(ctx, 'step', 'STEP IN TO SWITCH', { fill: '#e6dfcc' })
  text(ctx, 'shop', 'SHOP', { fill: '#fbf6e8', stroke: '#2a1a0c', line: 20 })
  text(ctx, 'upgrades', 'UPGRADES', { fill: '#efe9da', stroke: '#2a1a0c', line: 20, slant: -0.22 })
  text(ctx, 'equipment', 'EQUIPMENT', { fill: '#fbf6e8', stroke: '#20302a', line: 18 })
  text(ctx, 'lobby', 'BACK TO LOBBY', { fill: '#4fd6bd' })
  text(ctx, 'soon', 'YOU MADE IT!', { fill: '#f3e3a8' })
  const t = new CanvasTexture(canvas)
  t.colorSpace = SRGBColorSpace
  t.minFilter = LinearMipmapLinearFilter
  t.magFilter = LinearFilter
  t.anisotropy = 4
  return t
}
