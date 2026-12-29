// The hall itself: tiled walls with six doorways, floor, columns, pipes, beams, lamps, plants,
// the broken wall, the cave drawings. Everything here is static and merged per material.
import { AdditiveBlending, BufferAttribute, BufferGeometry, Group, Mesh, MeshBasicMaterial, PlaneGeometry, Shape, ShapeGeometry } from 'three'
import { COLUMNS, DOOR, HALL, PADS, PLANTS } from '../shared/layout.js'
import { Batch, bakedColors, full, mat, plain } from './kit.js'
import { caveDrawing, cracks, floorTile, mosaic, radial, titleTexture } from './paint.js'
import { buildStalls } from './stalls.js'

export const C = {
  tile: '#f3ebbd', tileGreen: '#a8dfb2', ceiling: '#cdc59c', floor: '#fdfcf6',
  black: '#1c2222', blackLit: '#2a3232', wood: '#8a5a2c', leaf: '#2fa43c', leafDark: '#14692a', navy: '#0a1226',
}
const TILE = 1.76 // metres per mosaic picture (8 tiles)

// Outline of the hole in the stall wall (wall coordinates: x to the right seen from the hall is -x).
export const HOLE = [[-4.9, 6.2], [-4.3, 5.5], [-3.5, 5.25], [-2.7, 5.35], [-1.9, 4.95], [-0.8, 5.1], [0.2, 4.85], [1.2, 5.15], [2.1, 4.95], [3.1, 5.35], [4.0, 5.3], [4.6, 5.9], [5.05, 6.6], [4.75, 7.3], [5.0, 8.0], [4.2, 8.65], [3.2, 8.55], [2.4, 8.95], [1.1, 8.75], [0, 9.0], [-1.2, 8.8], [-2.3, 9.0], [-3.2, 8.6], [-4.2, 8.7], [-4.7, 7.9], [-5.1, 7.1]]

export function buildHall(quality) {
  const group = new Group()
  const free = []
  const own = (x) => { free.push(x); return x }
  const { hx, hz, h } = HALL

  const tiles = new Batch()
  tiles.uvScale = TILE
  const flat = new Batch()
  const glow = new Batch(full)

  // --- Floor, ceiling, end walls ------------------------------------------------------------
  const floor = new Batch()
  floor.uvScale = 2.25
  floor.sheet([-hx, 0, -hz], [0, 0, hz * 2], [hx * 2, 0, 0], C.floor, 0.75)
  tiles.sheet([-hx, h, -hz], [hx * 2, 0, 0], [0, 0, hz * 2], C.ceiling, 1.5)
  tiles.sheet([-hx, 0, -hz], [hx * 2, 0, 0], [0, h, 0], C.tile, 1)
  // Stall wall: whole below and beside the hole, a cut shape around it.
  tiles.sheet([hx, 0, hz], [-hx * 2, 0, 0], [0, 4.5, 0], C.tile, 1)
  tiles.sheet([hx, 4.5, hz], [-(hx - 5.6), 0, 0], [0, h - 4.5, 0], C.tile, 1)
  tiles.sheet([-5.6, 4.5, hz], [-(hx - 5.6), 0, 0], [0, h - 4.5, 0], C.tile, 1)
  {
    const s = new Shape([[-5.6, 4.5], [5.6, 4.5], [5.6, h], [-5.6, h]].map(([x, y]) => ({ x, y })))
    s.holes.push(new Shape(HOLE.map(([x, y]) => ({ x, y }))))
    const g = new ShapeGeometry(s)
    tiles.add(g, mat(0, 0, hz, 0, Math.PI, 0), C.tile)
    g.dispose()
  }
  // The thickness of the broken wall and bricks sticking out of it.
  for (let i = 0; i < HOLE.length; i++) {
    const [ax, ay] = HOLE[i]
    const [bx, by] = HOLE[(i + 1) % HOLE.length]
    flat.sheet([-ax, ay, hz], [-(bx - ax), by - ay, 0], [0, 0, 0.7], i % 2 ? '#a98c62' : '#8f7450', 2, plain)
    const k = 0.24 + ((i * 37) % 11) / 34
    flat.box(-(ax + bx) / 2 + (ax > 0 ? -0.1 : 0.1), (ay + by) / 2, hz + 0.16, k * 1.6, k, 0.36, ['#b99a6c', '#8a6b45', '#d6c08c', '#75593a'][i % 4], { rz: i * 1.7, rx: 0.2, light: plain })
    flat.box(-ax * 1.01, ay, hz - 0.02, k * 0.8, k * 0.66, 0.2, ['#d9c997', '#9c7d54'][i % 2], { rz: i * 2.3, light: plain })
  }
  // The room behind it, lit yellow.
  {
    const z0 = hz + 0.5
    const z1 = hz + 6
    const yl = '#e7cf88'
    const lit = (p, n) => plain(p, n) * (0.72 + 0.3 * Math.min(1, Math.max(0, (p.y - 3.5) / 5)))
    tiles.sheet([7, 3.6, z1], [-14, 0, 0], [0, 6.6, 0], yl, 2, lit)
    tiles.sheet([-7, 3.6, z1], [0, 0, z0 - z1], [0, 6.6, 0], yl, 2, lit)
    tiles.sheet([7, 3.6, z0], [0, 0, z1 - z0], [0, 6.6, 0], yl, 2, lit)
    flat.sheet([-7, 10.2, z0], [14, 0, 0], [0, 0, z1 - z0], '#9c8a5a', 3, plain)
    flat.sheet([-7, 3.6, z0], [0, 0, z1 - z0], [14, 0, 0], '#7d6a40', 3, plain)
    for (const x of [-3.6, 0, 3.6]) glow.box(x, 10.05, z0 + 2.6, 1.8, 0.1, 0.5, '#fff6cf')
    // Pipes the two climbers hang from.
    flat.rod([-6.9, 8.3, hz + 1.0], [6.9, 8.3, hz + 1.0], 0.1, '#5b4a30', { light: plain })
    flat.rod([-6.9, 9.35, hz + 2.7], [6.9, 9.35, hz + 2.7], 0.1, '#4a3c26', { light: plain })
    for (const x of [-4.6, -1.6, 1.6, 4.6]) { flat.rod([x, 8.3, hz + 1.0], [x, 10.2, hz + 1.0], 0.05, '#4a3c26', { light: plain }); flat.cyl(x, 8.3, hz + 1.0, 0.16, 0.16, 0.2, '#6d5a3a', { rz: Math.PI / 2, light: plain }) }
  }

  // --- Side walls with doorways ----------------------------------------------------------------------
  for (const side of [-1, 1]) {
    const x = side * hx
    const wall = (z0, z1, y0, y1) => (side < 0 ? tiles.sheet([x, y0, z1], [0, 0, z0 - z1], [0, y1 - y0, 0], C.tile, 1) : tiles.sheet([x, y0, z0], [0, 0, z1 - z0], [0, y1 - y0, 0], C.tile, 1))
    const doors = PADS.filter((p) => p.side === side).sort((a, b) => a.z - b.z)
    let z = -hz
    for (const d of doors) {
      wall(z, d.z0, 0, h)
      wall(d.z0, d.z1, DOOR.h, h)
      skirting(side, z, d.z0 - DOOR.frame)
      z = d.z1
    }
    wall(z, hz, 0, h)
    skirting(side, z, hz, DOOR.frame)
    // Two pipes along the wall, broken by the screens.
    for (const y of [9.05]) {
      flat.rod([x - side * 0.34, y, -hz], [x - side * 0.34, y, hz], 0.13, C.black)
      for (let q = -hz + 1.6; q < hz; q += 3.45) { flat.cyl(x - side * 0.34, y, q, 0.2, 0.2, 0.24, C.blackLit, { rx: Math.PI / 2, seg: 10 }); flat.box(x - side * 0.17, y, q, 0.34, 0.09, 0.09, C.black) }
    }
    const gaps = [[-hz, -12 - 3.1], [-12 + 3.1, -3.1], [3.1, 12 - 3.1], [12 + 3.1, hz]]
    for (const [a, b] of gaps) flat.box(x - side * 0.05, 5.55, (a + b) / 2, 0.12, 0.16, b - a, C.black)
  }
  function skirting(side, z0, z1, off = 0) {
    if (off) z0 += off
    flat.box(side * (hx - 0.07), 0.24, (z0 + z1) / 2, 0.16, 0.48, z1 - z0, C.black)
    flat.box(side * (hx - 0.1), 0.49, (z0 + z1) / 2, 0.22, 0.05, z1 - z0, C.blackLit)
  }
  for (const [z, s] of [[-hz, 1], [hz, -1]]) {
    flat.box(0, 0.24, z + s * 0.07, hx * 2, 0.48, 0.16, C.black)
    flat.rod([-hx, 8.9, z + s * 0.3], [hx, 8.9, z + s * 0.3], 0.12, C.black)
    for (const x of [-hx + 0.32, hx - 0.32]) { flat.rod([x, 0, z + s * 0.32], [x, h, z + s * 0.32], 0.17, C.black); for (const y of [2.1, 5.2, 7.9]) flat.cyl(x, y, z + s * 0.32, 0.24, 0.24, 0.22, C.blackLit, { seg: 12 }) }
  }

  // --- Doorways: black frame, green tiled room, bench, dark screen ---------------------------------------
  for (const p of PADS) {
    const { hw, h: dh, depth, frame } = DOOR
    for (const b of [tiles, flat, glow]) b.push(p.side * hx, 0, p.z, p.side < 0 ? Math.PI / 2 : -Math.PI / 2)
    const lit = (pt, n) => plain(pt, n) * (0.82 + 0.18 * Math.min(1, pt.y / 1.4)) * (Math.abs(pt.x) > hx + depth - 0.4 ? 0.95 : 1)
    tiles.sheet([-hw, 0, -depth], [hw * 2, 0, 0], [0, dh, 0], C.tileGreen, 1, lit)
    tiles.sheet([-hw, 0, -0.33], [0, 0, -depth + 0.33], [0, dh, 0], C.tileGreen, 1, lit)
    tiles.sheet([hw, 0, -depth], [0, 0, depth - 0.33], [0, dh, 0], C.tileGreen, 1, lit)
    flat.sheet([-hw, 0, -depth], [0, 0, depth], [hw * 2, 0, 0], '#cfe4da', 1.2, (pt) => 0.82 + 0.1 * Math.min(1, (hx + depth - Math.abs(pt.x)) / 1.5))
    flat.sheet([-hw, dh, -depth], [hw * 2, 0, 0], [0, 0, depth], '#b9c9bd', 2, plain)
    glow.box(0, dh - 0.07, -depth / 2, 2.5, 0.07, 1.7, '#ffffff')
    flat.box(0, dh - 0.02, -depth / 2, 2.75, 0.1, 1.95, '#6d7a73', { light: plain })
    flat.box(0, 0.19, -depth + 0.07, hw * 2, 0.38, 0.14, C.black, { light: plain })
    for (const s of [-1, 1]) flat.box(s * (hw - 0.05), 0.19, -depth / 2, 0.12, 0.38, depth, C.black, { light: plain })
    flat.rbox(0, 2.75, -depth + 0.07, 3.0, 1.45, 0.14, C.black, { light: plain })
    flat.box(0, 2.75, -depth + 0.15, 2.82, 1.28, 0.02, C.navy, { light: full })
    // Bench.
    for (const k of [-1, 0, 1]) flat.rbox(0, 0.62, -depth + 0.42 + k * 0.2, 2.7, 0.09, 0.18, k ? '#8a5a2c' : '#9a6733', { r: 0.02, light: plain })
    for (const s of [-1, 1]) { flat.box(s * 1.05, 0.3, -depth + 0.42, 0.12, 0.58, 0.5, C.black, { light: plain }); flat.box(s * 1.05, 0.05, -depth + 0.42, 0.34, 0.08, 0.6, C.black, { light: plain }) }
    // Frame, standing a little out of the wall.
    const fz = 0.2
    for (const s of [-1, 1]) flat.box(s * (hw + frame / 2), dh / 2, fz - 0.15, frame, dh, 0.75, ['#141a1a', '#2b3333'], { light: plain })
    flat.box(0, dh + frame / 2, fz - 0.15, hw * 2 + frame * 2, frame, 0.75, '#232a2a', { light: plain })
    flat.box(0, 0.02, 0.05, hw * 2, 0.045, 0.7, '#2a3030', { light: plain })
    for (const b of [tiles, flat, glow]) b.pop()
  }

  // --- Round columns ---------------------------------------------------------------------------------------
  for (const c of COLUMNS) {
    const seg = quality.low ? 20 : 32
    const g = tubeSheet(c.r, h, seg, 10, TILE)
    const shade = (pt, n) => {
      const inward = -Math.sign(c.x) * n.x
      return (0.66 + 0.36 * Math.max(0, inward * 0.85 + n.z * 0.12)) * (0.82 + 0.18 * Math.min(1, pt.y / 1.8)) * (0.84 + 0.16 * Math.min(1, (h - pt.y) / 2.4))
    }
    const keep = tiles.uvScale
    tiles.uvScale = 0
    tiles.add(g, mat(c.x, 0, c.z), C.tile, shade)
    tiles.uvScale = keep
    g.dispose()
    flat.cyl(c.x, 0.3, c.z, c.r + 0.16, c.r + 0.12, 0.6, C.black, { seg: 32 })
    flat.cyl(c.x, 0.64, c.z, c.r + 0.12, c.r + 0.03, 0.08, C.blackLit, { seg: 32 })
    flat.cyl(c.x, h - 0.5, c.z, c.r + 0.05, c.r + 0.16, 0.3, C.black, { seg: 32 })
  }

  // --- Beams and lamps -------------------------------------------------------------------------------------------
  for (let z = -hz + 2.4; z < hz; z += 4.64) {
    flat.box(0, h - 0.16, z, hx * 2, 0.36, 0.42, C.black)
    if (PADS.every((p) => Math.abs(p.z - z) > 3.2)) for (const x of [-hx + 0.6, hx - 0.6]) flat.box(x, h - 0.6, z, 0.16, 1.4, 0.2, C.black, { rz: Math.sign(x) * -0.7 })
  }
  for (const x of [-5.6, 5.6]) flat.box(x, h - 0.2, 0, 0.3, 0.32, hz * 2, C.black)
  const lamps = []
  for (let z = -hz + 4.72; z < hz; z += 4.64) for (const x of [-2.6, 2.6]) {
    flat.box(x, h - 0.05, z, 2.0, 0.12, 2.5, C.blackLit)
    if (Math.abs(z) > hz - 5 && z > 0) lamps.push([x, z]) // these two flicker: own mesh
    else glow.box(x, h - 0.1, z, 1.74, 0.06, 2.24, '#fffbe6')
  }

  // --- Plants ---------------------------------------------------------------------------------------------------------
  for (const p of PLANTS) plant(flat, p.x, p.z)

  buildStalls(flat, glow, group, own)

  // --- Meshes --------------------------------------------------------------------------------------------------------------
  const tileMat = own(bakedColors(new MeshBasicMaterial({ map: own(mosaic(quality.aniso)) })))
  const floorMat = own(bakedColors(new MeshBasicMaterial({ map: own(floorTile(quality.aniso)) })))
  const flatMat = own(bakedColors(new MeshBasicMaterial()))
  const glowMat = own(bakedColors(new MeshBasicMaterial()))
  for (const [b, m, name] of [[tiles, tileMat, 'tiles'], [floor, floorMat, 'floor'], [flat, flatMat, 'props'], [glow, glowMat, 'glow']]) {
    const mesh = b.mesh(m)
    mesh.name = name
    own(mesh.geometry)
    group.add(mesh)
  }
  const flicker = new Batch(full)
  for (const [x, z] of lamps) flicker.box(x, h - 0.1, z, 1.74, 0.06, 2.24, '#fffbe6')
  const flickerMat = own(bakedColors(new MeshBasicMaterial()))
  const flickerMesh = flicker.mesh(flickerMat)
  own(flickerMesh.geometry)
  group.add(flickerMesh)

  // Soft light pools under the lamps on the floor and halos on the ceiling: cheap, no real light.
  const pool = own(new MeshBasicMaterial({ map: own(radial([[0, 'rgba(255,250,225,0.55)'], [0.5, 'rgba(255,250,225,0.2)'], [1, 'rgba(255,250,225,0)']])), transparent: true, depthWrite: false, blending: AdditiveBlending, opacity: 0.5 }))
  const pools = new Batch(full)
  for (let z = -hz + 4.72; z < hz; z += 4.64) for (const x of [-2.6, 2.6]) {
    pools.sheet([x - 3, h - 0.03, z - 3.2], [6, 0, 0], [0, 0, 6.4], '#ffffff', 9)
  }
  const pm = pools.mesh(pool)
  pool.vertexColors = false
  own(pm.geometry)
  pm.renderOrder = 1
  group.add(pm)

  // --- Decals: drawings, cracks, title -----------------------------------------------------------------------------------------
  const drawing = own(new MeshBasicMaterial({ map: own(caveDrawing(quality.aniso)), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }))
  const quads = new Batch(full)
  for (const side of [-1, 1]) for (const z of [-4.78, 4.78]) {
    const w = 3.35
    const y = 1.55
    const x = side * (hx - 0.02)
    if (side < 0) quads.sheet([x, y, z + w / 2], [0, 0, -w], [0, w * 0.625, 0], '#fff', 9)
    else quads.sheet([x, y, z - w / 2], [0, 0, w], [0, w * 0.625, 0], '#fff', 9)
  }
  const dm = quads.mesh(drawing)
  own(dm.geometry)
  group.add(dm)

  const crackMat = own(new MeshBasicMaterial({ map: own(cracks([[0.2, 0.32, 3.4, 170], [0.18, 0.2, 3.9, 150], [0.22, 0.45, 2.5, 190], [0.8, 0.33, -0.2, 170], [0.79, 0.18, -0.8, 150], [0.77, 0.46, 0.7, 180], [0.5, 0.5, 1.4, 150], [0.36, 0.48, 1.9, 130], [0.63, 0.49, 1.2, 140], [0.28, 0.08, 4.3, 60], [0.7, 0.07, -1.1, 60]])), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }))
  const cm = new Mesh(own(new PlaneGeometry(hx * 2, h)), crackMat)
  cm.position.set(0, h / 2, hz - 0.015)
  cm.rotation.y = Math.PI
  group.add(cm)

  // The big title: a few layers behind each other read as thick letters.
  const tt = own(titleTexture())
  const front = own(new MeshBasicMaterial({ map: tt, transparent: true, alphaTest: 0.3 }))
  const back = own(new MeshBasicMaterial({ map: tt, color: '#0f6a6c', alphaTest: 0.5 }))
  const tg = own(new PlaneGeometry(11.6, 11.6 / 6))
  for (let i = 0; i < 6; i++) {
    const m = new Mesh(tg, i === 5 ? front : back)
    m.position.set(0, 8.02, -hz + 0.06 + i * 0.035)
    m.matrixAutoUpdate = false
    m.updateMatrix()
    group.add(m)
  }
  group.traverse((o) => { if (o.isMesh && o.matrixAutoUpdate) { o.updateMatrix(); o.matrixAutoUpdate = false } })
  return {
    group, flickerMat,
    dispose() { for (const x of free) x.dispose?.(); group.removeFromParent() },
  }
}

// Open tube with tile texture coordinates in whole pictures round the column.
function tubeSheet(r, h, seg, rows, tile) {
  const g = new BufferGeometry()
  const P = []
  const N = []
  const U = []
  const I = []
  const turns = Math.round((2 * Math.PI * r) / tile)
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * Math.PI * 2
    P.push(Math.sin(a) * r, (j / rows) * h, Math.cos(a) * r)
    N.push(Math.sin(a), 0, Math.cos(a))
    U.push((i / seg) * turns, ((j / rows) * h) / tile)
    if (i < seg && j < rows) { const k = j * (seg + 1) + i; I.push(k, k + 1, k + seg + 2, k, k + seg + 2, k + seg + 1) }
  }
  g.setAttribute('position', new BufferAttribute(new Float32Array(P), 3))
  g.setAttribute('normal', new BufferAttribute(new Float32Array(N), 3))
  g.setAttribute('uv', new BufferAttribute(new Float32Array(U), 2))
  g.setIndex(I)
  return g
}

function plant(b, x, z) {
  b.push(x, 0, z)
  b.cyl(0, 0.38, 0, 0.34, 0.47, 0.76, ['#101a24', '#24384a'], { seg: 20 })
  b.ring(0, 0.76, 0, 0.46, 0.055, '#2c4356', { rx: Math.PI / 2, seg: 24 })
  b.cyl(0, 0.72, 0, 0.42, 0.42, 0.06, '#3b2616', { seg: 18 })
  // Leaves: folded blades bending outwards.
  for (let i = 0; i < 15; i++) {
    const a = i * 2.399
    const lean = 0.18 + (i % 5) * 0.19
    const len = 1.5 - (i % 5) * 0.12
    const g = leaf(len, 0.17, lean)
    b.add(g, mat(Math.sin(a) * 0.1, 0.72, Math.cos(a) * 0.1, 0, a, 0), i % 3 ? ['#146a2a', '#45c04a'] : ['#0f5a24', '#33a53d'], plain)
    g.dispose()
  }
  b.pop()
}
function leaf(len, w, lean) {
  const g = new BufferGeometry()
  const P = []
  const N = []
  const I = []
  const n = 6
  let y = 0
  let z = 0
  for (let i = 0; i <= n; i++) {
    const t = i / n
    const a = lean + t * t * 0.95
    const k = w * Math.sin(Math.PI * Math.min(1, 0.16 + t * 0.84)) * (1 - t * 0.35)
    for (const [sx, dz] of [[-1, 0.05], [0, -0.03], [1, 0.05]]) {
      P.push(sx * k, y + dz * Math.sin(a), z - dz * Math.cos(a))
      N.push(sx * 0.5, 0.8, 0.35)
    }
    y += (len / n) * Math.cos(a)
    z += (len / n) * Math.sin(a)
    if (i < n) for (const o of [0, 1]) { const k0 = i * 3 + o; I.push(k0, k0 + 1, k0 + 4, k0, k0 + 4, k0 + 3, k0, k0 + 4, k0 + 1, k0, k0 + 3, k0 + 4) }
  }
  g.setAttribute('position', new BufferAttribute(new Float32Array(P), 3))
  g.setAttribute('normal', new BufferAttribute(new Float32Array(N), 3))
  g.setIndex(I)
  return g
}
