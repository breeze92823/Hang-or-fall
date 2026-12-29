// Particles (one pooled draw call), soft shadows under everybody, and dust in the light.
import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, InstancedMesh, Matrix4, MeshBasicMaterial, NormalBlending, PlaneGeometry, Points, ShaderMaterial } from 'three'
import { HALL } from '../shared/layout.js'
import { radial } from './paint.js'

const MAX = 420
const CONFETTI = ['#ffd23f', '#ff5a7a', '#41d8ff', '#6bea7c', '#c07bff', '#ff9a3d'].map((c) => new Color(c))
const c = new Color()

export class Fx {
  constructor(scene, quality) {
    this.scene = scene
    this.share = quality.particles
    this.n = 0
    this.next = 0
    const g = (this.geo = new BufferGeometry())
    this.pos = new Float32Array(MAX * 3)
    this.data = new Float32Array(MAX * 4) // size, alpha, spin, shape (0 soft, 1 flake)
    this.color = new Float32Array(MAX * 3)
    this.v = new Float32Array(MAX * 3)
    this.life = new Float32Array(MAX * 2) // left, total
    this.kind = new Float32Array(MAX * 3) // gravity, drag, growth
    for (const [n, a, s] of [['position', this.pos, 3], ['data', this.data, 4], ['tint', this.color, 3]]) g.setAttribute(n, new BufferAttribute(a, s).setUsage(DynamicDrawUsage))
    this.mat = new ShaderMaterial({
      transparent: true, depthWrite: false, blending: NormalBlending,
      uniforms: { uScale: { value: 600 } },
      vertexShader: 'attribute vec4 data; attribute vec3 tint; varying vec4 vD; varying vec3 vC; uniform float uScale; void main(){ vD = data; vC = tint; vec4 p = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * p; gl_PointSize = min(160.0, data.x * uScale / max(0.2, -p.z)); }',
      fragmentShader: `varying vec4 vD; varying vec3 vC; void main(){ vec2 q = gl_PointCoord - 0.5; float a;
        if (vD.w > 0.5) { float s = sin(vD.z), k = cos(vD.z); q = mat2(k, -s, s, k) * q; q.y /= max(0.15, abs(cos(vD.z * 1.7))); a = step(max(abs(q.x) * 1.4, abs(q.y)), 0.36); }
        else a = smoothstep(0.5, 0.05, length(q));
        if (a * vD.y < 0.01) discard; gl_FragColor = vec4(vC, a * vD.y);
        #include <colorspace_fragment>
        }`,
    })
    this.points = new Points(g, this.mat)
    this.points.frustumCulled = false
    this.points.renderOrder = 3
    scene.add(this.points)
    for (let i = 0; i < MAX; i++) this.pos[i * 3 + 1] = -50

    // Shadows: a soft blot per body.
    this.blotMap = radial([[0, 'rgba(30,26,14,0.62)'], [0.45, 'rgba(30,26,14,0.38)'], [1, 'rgba(30,26,14,0)']], 64)
    this.blots = new InstancedMesh(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new MeshBasicMaterial({ map: this.blotMap, transparent: true, depthWrite: false }), 16)
    this.blots.count = 0
    this.blots.frustumCulled = false
    this.blots.renderOrder = 2
    scene.add(this.blots)

    // Motes drifting in the lamp light: moved entirely by the shader.
    const N = Math.round(150 * quality.particles)
    const mg = (this.moteGeo = new BufferGeometry())
    const mp = new Float32Array(N * 3)
    for (let i = 0; i < N; i++) mp.set([(Math.random() - 0.5) * HALL.hx * 1.9, Math.random() * 8, (Math.random() - 0.5) * HALL.hz * 1.95], i * 3)
    mg.setAttribute('position', new BufferAttribute(mp, 3))
    this.moteMat = new ShaderMaterial({
      transparent: true, depthWrite: false, blending: AdditiveBlending,
      uniforms: { uTime: { value: 0 }, uScale: { value: 600 } },
      vertexShader: 'uniform float uTime; uniform float uScale; varying float vA; void main(){ vec3 q = position; float s = fract(position.x * 7.13 + position.z * 3.7); q.y = mod(q.y - uTime * (0.05 + s * 0.09), 8.6); q.x += sin(uTime * 0.21 + s * 40.0) * 0.6; q.z += cos(uTime * 0.17 + s * 70.0) * 0.6; vec4 p = modelViewMatrix * vec4(q, 1.0); gl_Position = projectionMatrix * p; gl_PointSize = clamp((0.018 + s * 0.022) * uScale / max(0.5, -p.z), 1.0, 9.0); vA = (0.25 + 0.4 * s) * smoothstep(20.0, 8.0, -p.z) * smoothstep(0.4, 1.6, -p.z); }',
      fragmentShader: 'varying float vA; void main(){ float a = smoothstep(0.5, 0.0, length(gl_PointCoord - 0.5)) * vA; gl_FragColor = vec4(1.0, 0.95, 0.75, a); }',
    })
    this.motes = new Points(mg, this.moteMat)
    this.motes.frustumCulled = false
    scene.add(this.motes)
  }
  setScale(px) { this.mat.uniforms.uScale.value = this.moteMat.uniforms.uScale.value = px }

  spawn(x, y, z, vx, vy, vz, { size = 0.3, alpha = 0.6, life = 0.7, color = '#e8dfc2', flake = 0, gravity = 0, drag = 2, grow = 0 } = {}) {
    const i = this.next
    this.next = (this.next + 1) % MAX
    this.pos.set([x, y, z], i * 3)
    this.v.set([vx, vy, vz], i * 3)
    c.set(color)
    this.color.set([c.r, c.g, c.b], i * 3)
    this.data.set([size, alpha, Math.random() * 6, flake], i * 4)
    this.life[i * 2] = this.life[i * 2 + 1] = life
    this.kind.set([gravity, drag, grow], i * 3)
    this.alpha0 ??= new Float32Array(MAX)
    this.alpha0[i] = alpha
  }
  count(n) { return Math.max(1, Math.round(n * this.share)) }
  puff(x, y, z, k = 1) {
    for (let i = this.count(3 * k); i--;) { const a = Math.random() * 6.3; this.spawn(x, y + 0.06, z, Math.cos(a) * 0.7 * k, 0.35 + Math.random() * 0.4, Math.sin(a) * 0.7 * k, { size: 0.22, alpha: 0.34, life: 0.5, grow: 0.7, color: '#d8cfae' }) }
  }
  dust(x, y, z, n = 8) {
    for (let i = this.count(n); i--;) this.spawn(x + (Math.random() - 0.5) * 1.6, y, z + (Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 0.4, -0.2, -Math.random() * 0.4, { size: 0.1 + Math.random() * 0.26, alpha: 0.5, life: 1.6, gravity: 2.2, drag: 0.8, grow: 0.25, color: i % 3 ? '#cdbb8c' : '#7c6a45' })
  }
  confetti(x, y, z, n = 60) {
    for (let i = this.count(n); i--;) {
      const a = Math.random() * 6.3
      const s = 1.5 + Math.random() * 3.4
      this.spawn(x, y, z, Math.cos(a) * s * 0.7, 3 + Math.random() * 4, Math.sin(a) * s * 0.7, { size: 0.17, alpha: 1, life: 1.9 + Math.random(), flake: 1, gravity: 7, drag: 1.7, color: CONFETTI[i % CONFETTI.length] })
    }
  }
  burst(x, y, z, color, n = 34) {
    for (let i = this.count(n); i--;) { const a = (i / n) * 6.3 * 3; const s = 2 + Math.random() * 3; this.spawn(x, y + Math.random() * 1.5, z, Math.cos(a) * s, 1 + Math.random() * 3.5, Math.sin(a) * s, { size: 0.16 + Math.random() * 0.2, alpha: 0.95, life: 0.9, color, drag: 2.6 }) }
    this.spawn(x, y + 1, z, 0, 0, 0, { size: 2.6, alpha: 0.7, life: 0.45, color, grow: 7 })
  }
  // bodies: [{ x, y, z }] drawn as soft shadows, smaller and fainter in the air.
  shadows(bodies) {
    const m = M
    let n = 0
    for (const b of bodies) {
      if (n >= 16) break
      const k = 1.25 * Math.max(0.35, 1 - b.y * 0.32)
      m.makeScale(k, 1, k)
      m.setPosition(b.x, (b.floor ?? 0) + 0.035, b.z)
      this.blots.setMatrixAt(n++, m)
    }
    this.blots.count = n
    this.blots.instanceMatrix.needsUpdate = true
  }
  update(dt, time) {
    this.moteMat.uniforms.uTime.value = time
    let live = 0
    for (let i = 0; i < MAX; i++) {
      if (this.life[i * 2] <= 0) continue
      const t = (this.life[i * 2] -= dt)
      if (t <= 0) { this.pos[i * 3 + 1] = -50; this.data[i * 4 + 1] = 0; live++; continue }
      live++
      const g = this.kind[i * 3]
      const d = Math.exp(-this.kind[i * 3 + 1] * dt)
      for (let k = 0; k < 3; k++) { this.v[i * 3 + k] *= d; this.pos[i * 3 + k] += this.v[i * 3 + k] * dt }
      this.v[i * 3 + 1] -= g * dt
      if (this.pos[i * 3 + 1] < 0.03 && g) { this.pos[i * 3 + 1] = 0.03; this.v[i * 3] = this.v[i * 3 + 2] = 0 }
      this.data[i * 4] += this.kind[i * 3 + 2] * dt
      this.data[i * 4 + 1] = this.alpha0[i] * Math.min(1, (t / this.life[i * 2 + 1]) * 1.8)
      this.data[i * 4 + 2] += dt * 7
    }
    this.points.visible = live > 0
    if (live) for (const n of ['position', 'data', 'tint']) this.geo.attributes[n].needsUpdate = true
  }
  dispose() {
    for (const o of [this.points, this.motes, this.blots]) { o.removeFromParent(); o.geometry.dispose(); o.material.dispose() }
    this.blots.dispose()
    this.blotMap.dispose()
  }
}
const M = new Matrix4()
