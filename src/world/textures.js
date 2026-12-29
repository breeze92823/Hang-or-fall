// All surface textures, painted at start-up (nothing is downloaded). Each one is a
// layer of a single texture array, so the whole world shares one material.
import { DataArrayTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat, SRGBColorSpace, UnsignedByteType } from 'three'
import { mulberry32 } from '../shared/rules.js'

export const LAYER = { plain: 0, tile: 1, concrete: 2, slab: 3, grate: 4, panel: 5, metal: 6, planks: 7, mottle: 8 }
// Metres covered by one repeat of each layer.
export const SPAN = [2, 3.3, 6.5, 4.2, 1.95, 2.2, 1.6, 1.2, 7]
const LAYERS = 9

// Tileable value noise, `cells` per side.
function noise(rnd, cells) {
  const g = new Float32Array(cells * cells)
  for (let i = 0; i < g.length; i++) g[i] = rnd()
  return (u, v) => {
    const x = u * cells
    const y = v * cells
    const x0 = Math.floor(x)
    const y0 = Math.floor(y)
    let fx = x - x0
    let fy = y - y0
    fx = fx * fx * (3 - 2 * fx)
    fy = fy * fy * (3 - 2 * fy)
    const a = (((x0 % cells) + cells) % cells)
    const b = (a + 1) % cells
    const c = (((y0 % cells) + cells) % cells) * cells
    const d = ((((y0 + 1) % cells) + cells) % cells) * cells
    return (g[a + c] * (1 - fx) + g[b + c] * fx) * (1 - fy) + (g[a + d] * (1 - fx) + g[b + d] * fx) * fy
  }
}

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v)
const smooth = (a, b, v) => {
  const t = clamp01((v - a) / (b - a))
  return t * t * (3 - 2 * t)
}

// Each painter returns brightness (and an optional warm shift) for u, v in 0..1.
function painters(rnd) {
  const n4 = noise(rnd, 4)
  const n8 = noise(rnd, 8)
  const n24 = noise(rnd, 24)
  const n64 = noise(rnd, 64)
  const n150 = noise(rnd, 150)

  // Mosaic: 16 x 16 tiles, each its own shade, soft grout lines, a lit top edge.
  const T = 16
  const shade = Array.from({ length: T * T }, () => 0.945 + rnd() * 0.07 - (rnd() < 0.08 ? 0.035 : 0))
  const warm = Array.from({ length: T * T }, () => (rnd() - 0.5) * 0.035)
  const tile = (u, v) => {
    const x = u * T
    const y = v * T
    const i = Math.floor(x) % T
    const j = Math.floor(y) % T
    const fx = x - Math.floor(x)
    const fy = y - Math.floor(y)
    const edge = Math.min(fx, fy, 1 - fx, 1 - fy)
    const g = smooth(0.02, 0.075, edge)
    let b = shade[j * T + i] + (n64(u, v) - 0.5) * 0.05
    if (edge < 0.14 && edge > 0.06) b += fy > 0.84 || fx < 0.16 ? 0.03 : -0.025
    return [b * g + 0.82 * (1 - g) + (n8(u, v) - 0.5) * 0.06, warm[j * T + i] * g + 0.01 * (1 - g)]
  }

  // Pockmarked concrete: clouds, fine grain, small dark pores, a few stains.
  const pores = Array.from({ length: 330 }, () => [rnd(), rnd(), 0.0007 + rnd() ** 5 * 0.0032, 0.2 + rnd() * 0.45])
  const grid = new Map()
  const G = 24
  for (const p of pores) for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
    const k = (((Math.floor(p[0] * G) + a + G) % G) + ((Math.floor(p[1] * G) + b + G) % G) * G)
    ;(grid.get(k) ?? grid.set(k, []).get(k)).push(p)
  }
  const wrap = (d) => (d > 0.5 ? d - 1 : d < -0.5 ? d + 1 : d)
  const concrete = (u, v) => {
    let b = 0.93 + (n4(u, v) - 0.5) * 0.13 + (n24(u, v) - 0.5) * 0.07 + (n150(u, v) - 0.5) * 0.045
    const list = grid.get(Math.floor(u * G) + Math.floor(v * G) * G)
    if (list) for (const [px, py, r, k] of list) {
      const d = Math.hypot(wrap(u - px), wrap(v - py) * 1.5)
      if (d < r * 2) b -= k * (1 - smooth(r * 0.6, r * 2, d))
    }
    const stain = smooth(0.78, 0.95, n8(u * 1, v * 1)) * smooth(0.55, 0.9, n64(u, v))
    return [b - stain * 0.22, 0]
  }

  // Large pale floor slabs: one joint cross per repeat, plus faint dashed saw cuts.
  const slab = (u, v) => {
    let b = 0.95 + (n4(u, v) - 0.5) * 0.09 + (n24(u, v) - 0.5) * 0.05 + (n150(u, v) - 0.5) * 0.03
    const j = Math.min(u, 1 - u, v, 1 - v)
    b -= 0.5 * (1 - smooth(0.0015, 0.0045, j))
    const c = Math.min(Math.abs(u - 0.5), Math.abs(v - 0.5))
    const along = Math.abs(u - 0.5) < Math.abs(v - 0.5) ? v : u
    if (c < 0.0022 && (along * 22) % 1 < 0.6) b -= 0.12
    return [b, 0]
  }

  // Platform grating: 8 x 8 square holes with bright bars.
  const grate = (u, v) => {
    const N = 8
    const fx = (u * N) % 1
    const fy = (v * N) % 1
    const e = Math.min(fx, 1 - fx, fy, 1 - fy)
    const bar = 1 - smooth(0.07, 0.105, e)
    const depth = 0.3 + 0.16 * smooth(0.1, 0.5, 1 - fy) * smooth(0.1, 0.4, fx) + (n24(u, v) - 0.5) * 0.08
    const shine = 0.9 + (n64(u, v) - 0.5) * 0.12 + (e < 0.04 ? 0.07 : 0)
    return [shine * bar + depth * (1 - bar), 0.01 * bar + 0.16 * (1 - bar)]
  }

  // Monster floor: one 2.2 m panel with a frame and a fine grid of holes.
  const panel = (u, v) => {
    const f = Math.min(u, 1 - u, v, 1 - v)
    let b = 0.86 + (n8(u, v) - 0.5) * 0.16 + (n64(u, v) - 0.5) * 0.08
    if (f < 0.006) return [b * 0.45, 0]
    if (f > 0.055) {
      const N = 14
      const x = ((u - 0.055) / 0.89) * N
      const y = ((v - 0.055) / 0.89) * N
      const e = Math.min(x % 1, 1 - (x % 1), y % 1, 1 - (y % 1))
      b *= 1 - 0.62 * smooth(0.13, 0.24, e)
    }
    return [b, 0]
  }

  const metal = (u, v) => [0.92 + (n8(u, v) - 0.5) * 0.12 + (n150(u, v * 0.25) - 0.5) * 0.09 - smooth(0.7, 1, n24(u, v)) * 0.06, 0]
  const planks = (u, v) => {
    const N = 4
    const y = v * N
    const f = y % 1
    const grain = (n150(u * 0.12, v) - 0.5) * 0.18 + (n64(u * 0.2, v) - 0.5) * 0.12
    return [0.9 + grain - 0.45 * (1 - smooth(0.02, 0.06, Math.min(f, 1 - f))), 0]
  }
  const plain = (u, v) => [0.97 + (n64(u, v) - 0.5) * 0.04, 0]
  const mottle = (u, v) => [0.93 + (n4(u, v) - 0.5) * 0.12 + (n8(u, v) - 0.5) * 0.12 + (n24(u, v) - 0.5) * 0.12 + (n64(u, v) - 0.5) * 0.06, 0]
  return [plain, tile, concrete, slab, grate, panel, metal, planks, mottle]
}

// Paints one layer per step so the loading screen stays alive: `for (const _ of steps) ...`
export function* paintLayers(size, aniso) {
  const data = new Uint8Array(size * size * 4 * LAYERS)
  const list = painters(mulberry32(77))
  for (let l = 0; l < LAYERS; l++) {
    const paint = list[l]
    let o = l * size * size * 4
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const [b, warm] = paint((x + 0.5) / size, (y + 0.5) / size)
      const k = b * 238
      data[o++] = Math.max(0, Math.min(255, k * (1 + warm)))
      data[o++] = Math.max(0, Math.min(255, k))
      data[o++] = Math.max(0, Math.min(255, k * (1 - warm * 1.5)))
      data[o++] = 255
    }
    yield
  }
  const t = new DataArrayTexture(data, size, size, LAYERS)
  t.format = RGBAFormat
  t.type = UnsignedByteType
  t.colorSpace = SRGBColorSpace
  t.wrapS = t.wrapT = RepeatWrapping
  t.magFilter = LinearFilter
  t.minFilter = LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.anisotropy = aniso
  t.needsUpdate = true
  t.onUpdate = () => { t.image.data = null } // the GPU has it; free the copy
  return t
}
