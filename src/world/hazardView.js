// What the dangers look like: rusty and moving pipes (their own small meshes, drawn with the world
// material and its baked light), steam (one instanced draw call) and the water on the floor (one).
import { ConeGeometry, DoubleSide, NormalBlending, ShaderMaterial, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry, Quaternion, Vector3 } from 'three'
import { HALL, pitEnd, pitStart } from '../shared/layout.js'
import { STEAM } from '../shared/hazards.js'
import { LAYER } from './textures.js'
import { withHallFog, worldUniforms } from './material.js'

// Steam: a cone that is densest at the vent, soft at its rim and full of rising swirls.
const steamMaterial = () => new ShaderMaterial({
  uniforms: { uTime: { value: 0 }, uFogColor: worldUniforms.uFogColor, uPower: worldUniforms.uPower },
  vertexShader: /* glsl */ `
    varying vec3 vN; varying vec3 vV; varying vec2 vUv; varying float vD; varying float vSeed;
    void main() {
      vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0);
      vUv = uv;
      vSeed = instanceMatrix[3].x + instanceMatrix[3].z;
      vN = normalize(normalMatrix * normal);
      vec4 v = viewMatrix * w;
      vV = normalize(-v.xyz);
      vD = -v.z;
      gl_Position = projectionMatrix * v;
    }`,
  fragmentShader: /* glsl */ `
    uniform float uTime; uniform vec3 uFogColor; uniform float uPower;
    varying vec3 vN; varying vec3 vV; varying vec2 vUv; varying float vD; varying float vSeed;
    void main() {
      float down = 1.0 - vUv.y; // 0 at the vent, 1 at the wide end
      float rim = pow(abs(dot(normalize(vN), vV)), 1.7);
      float t = uTime * 2.6 + vSeed;
      float swirl = 0.62 + 0.38 * sin(vUv.x * 25.13 + down * 9.0 - t * 2.2) * sin(vUv.x * 12.57 - down * 15.0 + t * 3.1);
      float a = rim * swirl * (1.0 - smoothstep(0.25, 1.0, down)) * exp(-vD * 0.045);
      vec3 c = mix(vec3(0.93, 0.97, 0.98), uFogColor, 0.18) * (0.55 + 0.45 * uPower);
      gl_FragColor = vec4(c, clamp(a * 1.15, 0.0, 0.9));
      #include <colorspace_fragment>
    }`,
  transparent: true, depthWrite: false, side: DoubleSide, blending: NormalBlending,
})

const RUSTY = '#b3482a'
const FROST = '#a9dcf5'
const YELLOW = '#e0a818'
export const pipeTint = (p) => (p.ice ? FROST : null)

// Pipes that move or break: called by hall.js with a Baker; one cell each, so each is one mesh.
export function bakeLoose(b, net, R) {
  const loose = net.pipes.filter((p) => p.rust || p.mover)
  for (const p of loose) {
    b.fixedCell = `pipe${p.id}`
    const { A, B, dx, dz } = p
    const color = p.mover ? YELLOW : RUSTY
    const opt = { layer: LAYER.metal, color, sides: 10, rings: 3 }
    const at = (s) => [A.x + dx * s, 0, A.z + dz * s]
    const y = (s) => net.heightAt(p, s)
    const pts = p.bend ? [0, p.len / 2 - 0.26, p.len / 2 + 0.26, p.len] : [0, p.len]
    for (let i = 1; i < pts.length; i++) {
      const [u, v] = [at(pts[i - 1]), at(pts[i])]
      b.tube([u[0], y(pts[i - 1]), u[2]], [v[0], y(pts[i]), v[2]], R * (p.mover ? 1.12 : 1), { ...opt, caps: 'ab' })
    }
    // Rust: dark broken bands. Shuttles: black ends, so the length is easy to read.
    const band = (s, w, r, c) => { const [u, v] = [at(s - w), at(s + w)]; b.tube([u[0], y(s), u[2]], [v[0], y(s), v[2]], r, { ...opt, color: c, rings: 1, caps: 'ab' }) }
    if (p.mover) for (const s of [0.55, p.len - 0.55]) {
      // The carriage: two rods with rollers on the ceiling rail.
      const c = at(s)
      const top = HALL.height - 0.16
      b.box(c[0], (p.A.y + top) / 2, c[2], 0.045, (top - p.A.y) / 2, 0.045, { layer: LAYER.metal, color: '#3a3f43' })
      b.box(c[0], top, c[2], 0.13, 0.07, 0.13, { layer: LAYER.metal, color: YELLOW })
    }
    if (p.mover) for (const s of [0.14, p.len / 2, p.len - 0.14]) band(s, 0.13, R + 0.07, '#2a2a28')
    else if (!p.bend) for (const s of [0.9, 1.9, 3.1, 4.2]) if (s < p.len - 0.4) band(s + ((p.id * 7 + s) % 0.5), 0.07 + ((p.id + s * 3) % 0.09), R + 0.018, s % 2 < 1 ? '#5a2416' : '#7a3018')
  }
  b.fixedCell = null
  // The rail it runs on stays where it is.
  for (const p of loose) if (p.mover) {
    const reach = p.len / 2 + p.mover[3] + 0.3
    const mx = (p.A.x + p.B.x) / 2
    const mz = (p.A.z + p.B.z) / 2
    const [hx, hz] = [Math.abs(p.dx) * reach + 0.09, Math.abs(p.dz) * reach + 0.09]
    b.box(mx, HALL.height - 0.05, mz, hx, 0.05, hz, { layer: LAYER.metal, color: '#33383c', step: 1.5, skip: '+y' })
  }
  return loose
}

export function createHazardView(ctx, net, maze, section) {
  const meshes = new Map() // pipe id -> { mesh, x, z } (where it was baked)
  for (const m of ctx.group.children) {
    const id = /^pipe(\d+)$/.exec(m.name)?.[1]
    if (id === undefined) continue
    const p = net.pipes[id]
    meshes.set(p.id, { mesh: m, p, x: p.A.x, z: p.A.z, y: 0, vy: 0, gone: 0 })
  }
  const jets = (maze.steam ?? []).map((q) => {
    const p = net.pipes[q[0]]
    const at = net.pointAt(p, q[1])
    return { spec: q, x: at.x, y: at.y, z: at.z, p }
  })
  let clouds = null
  if (jets.length) {
    const g = new ConeGeometry(0.95, 3.1, 20, 6, true).translate(0, -1.55, 0)
    clouds = new InstancedMesh(g, steamMaterial(), jets.length * 2)
    clouds.frustumCulled = false
    clouds.renderOrder = 3
    ctx.group.add(clouds)
  }
  let water = null
  if (maze.flood) {
    const len = pitStart(section) - pitEnd(section)
    water = new Mesh(new PlaneGeometry(HALL.halfX * 2, len, 1, 1).rotateX(-Math.PI / 2), withHallFog(new MeshBasicMaterial({ color: '#2f7d70', transparent: true, opacity: 0.62, depthWrite: false })))
    water.position.set(0, HALL.floorY + 0.34, (pitStart(section) + pitEnd(section)) / 2)
    water.updateMatrixWorld()
    water.renderOrder = 1
    ctx.group.add(water)
  }
  const M = new Matrix4()
  const P = new Vector3()
  const S = new Vector3()
  const Q = new Quaternion()
  return {
    meshes, jets,
    breakPipe(id) { const m = meshes.get(id); if (m) Object.assign(m, { vy: -0.6, gone: 1 }) },
    mend(id) { const m = meshes.get(id); if (m) Object.assign(m, { y: 0, vy: 0, gone: 0 }) },
    // `phase(jet)`: 0..2 (hazards.js steamPhase). `shaking`: pipe id somebody makes creak.
    update(dt, time, phase, shaking) {
      for (const m of meshes.values()) {
        const { mesh, p } = m
        if (m.gone) {
          m.vy -= 16 * dt
          m.y = Math.max(-11, m.y + m.vy * dt)
        }
        const shake = shaking === p.id && !m.gone ? Math.sin(time * 70) * 0.02 : 0
        mesh.position.set(p.A.x - m.x, m.y + shake, p.A.z - m.z)
        mesh.updateMatrix()
        mesh.updateMatrixWorld(true)
        mesh.userData.off = m.y <= -11
      }
      if (clouds) {
        jets.forEach((j, i) => {
          const k = phase(j.spec)
          j.power = k === 2 ? Math.min(1, (j.power ?? 0) + dt * 7) : k === 1 ? 0.16 + 0.1 * Math.sin(time * 40 + i) : Math.max(0, (j.power ?? 0) - dt * 3)
          const f = j.power * (0.92 + 0.08 * Math.sin(time * 31 + i * 2))
          // Two shells, the inner one narrow and fast, give it a body.
          const k0 = Math.max(0.001, f)
          clouds.setMatrixAt(i * 2, M.compose(P.set(j.x, j.y - 0.36, j.z), Q, S.set(k0, k0, k0)))
          clouds.setMatrixAt(i * 2 + 1, M.compose(P, Q, S.set(k0 * 0.5, k0 * 0.8, k0 * 0.5)))
        })
        clouds.material.uniforms.uTime.value = time
        clouds.instanceMatrix.needsUpdate = true
      }
      if (water) water.position.y = HALL.floorY + 0.34 + Math.sin(time * 0.7) * 0.03
      if (water) water.updateMatrixWorld()
    },
  }
}
export const STEAM_REACH = STEAM.reach
