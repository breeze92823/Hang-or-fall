// Particles: dust, sparks and floating motes. One pooled point cloud each, so any amount of
// effects costs two draw calls. Nothing is allocated while playing.
import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, NormalBlending, Points, ShaderMaterial, Vector3 } from 'three'
import { quality } from '../core/quality.js'
import { worldUniforms } from './material.js'

const MAX = 420
const MOTES = 220
const BOX = 18 // motes live in a box of this size that follows the camera

const vertex = /* glsl */ `
  attribute float size;
  attribute vec4 tone;
  varying vec4 vTone;
  uniform float uScale;
  void main() {
    vTone = tone;
    vec4 v = viewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * v;
    gl_PointSize = min(64.0, size * uScale / max(0.2, -v.z));
  }
`
const fragment = /* glsl */ `
  varying vec4 vTone;
  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    float a = vTone.a * smoothstep(1.0, 0.15, d);
    if (a < 0.01) discard;
    gl_FragColor = vec4(vTone.rgb, a);
    #include <colorspace_fragment>
  }
`
const scale = { value: 600 }

export class Effects {
  constructor(scene) {
    this.p = new Float32Array(MAX * 3)
    this.v = new Float32Array(MAX * 3)
    this.life = new Float32Array(MAX)
    this.max = new Float32Array(MAX)
    this.size0 = new Float32Array(MAX)
    this.grow = new Float32Array(MAX)
    this.fall = new Float32Array(MAX)
    this.size = new Float32Array(MAX)
    this.tone = new Float32Array(MAX * 4)
    this.base = new Float32Array(MAX)
    this.next = 0
    this.live = 0
    const g = new BufferGeometry()
    const attr = (name, a, n) => g.setAttribute(name, new BufferAttribute(a, n).setUsage(DynamicDrawUsage))
    attr('position', this.p, 3)
    attr('size', this.size, 1)
    attr('tone', this.tone, 4)
    this.points = new Points(g, new ShaderMaterial({ uniforms: { uScale: scale }, vertexShader: vertex, fragmentShader: fragment, transparent: true, depthWrite: false, blending: NormalBlending }))
    this.points.frustumCulled = false
    this.points.renderOrder = 4
    scene.add(this.points)

    // Motes drift on the GPU: position wraps round the camera.
    const m = new BufferGeometry()
    const mp = new Float32Array(MOTES * 3)
    for (let i = 0; i < mp.length; i++) mp[i] = Math.random() * BOX
    m.setAttribute('position', new BufferAttribute(mp, 3))
    this.motes = new Points(m, new ShaderMaterial({
      uniforms: { uScale: scale, uTime: { value: 0 }, uCam: { value: new Vector3() }, uPower: worldUniforms.uPower },
      vertexShader: /* glsl */ `
        uniform float uScale, uTime;
        uniform vec3 uCam;
        varying float vA;
        void main() {
          vec3 q = position + vec3(sin(uTime * 0.21 + position.y), uTime * 0.06 + sin(uTime * 0.3 + position.x) * 0.4, cos(uTime * 0.17 + position.z)) ;
          vec3 w = uCam + mod(q - uCam, ${BOX.toFixed(1)}) - ${(BOX / 2).toFixed(1)};
          vec4 v = viewMatrix * vec4(w, 1.0);
          float d = -v.z;
          vA = smoothstep(0.4, 1.6, d) * (1.0 - smoothstep(5.0, ${(BOX / 2).toFixed(1)}, d)) * (0.35 + 0.65 * fract(position.x * 7.31));
          gl_Position = projectionMatrix * v;
          gl_PointSize = clamp(0.028 * uScale / max(0.3, d), 1.0, 7.0);
        }`,
      fragmentShader: /* glsl */ `
        varying float vA;
        uniform float uPower;
        void main() {
          float a = vA * 0.32 * uPower * smoothstep(1.0, 0.2, length(gl_PointCoord - 0.5) * 2.0);
          gl_FragColor = vec4(1.0, 0.86, 0.55, a);
          #include <colorspace_fragment>
        }`,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    }))
    this.motes.frustumCulled = false
    this.motes.renderOrder = 3
    scene.add(this.motes)
  }

  spawn(x, y, z, vx, vy, vz, life, size, grow, fall, color, alpha) {
    const i = this.next
    this.next = (i + 1) % MAX
    const j = i * 3
    this.p[j] = x; this.p[j + 1] = y; this.p[j + 2] = z
    this.v[j] = vx; this.v[j + 1] = vy; this.v[j + 2] = vz
    this.life[i] = this.max[i] = life
    this.size0[i] = size
    this.grow[i] = grow
    this.fall[i] = fall
    this.base[i] = alpha
    this.tone[i * 4] = color.r; this.tone[i * 4 + 1] = color.g; this.tone[i * 4 + 2] = color.b
  }

  count(n) { return Math.max(1, Math.round(n * quality.preset.particles)) }

  // A puff that spreads along the ground.
  dust(x, y, z, power = 1) {
    for (let k = this.count(16 * power); k > 0; k--) {
      const a = Math.random() * 6.283
      const s = (0.5 + Math.random() * 1.7) * power
      this.spawn(x + Math.cos(a) * 0.2, y + 0.05 + Math.random() * 0.15, z + Math.sin(a) * 0.2, Math.cos(a) * s, 0.25 + Math.random() * 0.6 * power, Math.sin(a) * s, 0.7 + Math.random() * 0.6, 0.12 + Math.random() * 0.12, 0.45, 0.4, DUST, 0.34)
    }
  }
  // Flakes from a pipe under a grip.
  flakes(x, y, z, n = 4) {
    for (let k = this.count(n); k > 0; k--) this.spawn(x + rnd(0.15), y - 0.1, z + rnd(0.15), rnd(0.4), -0.2, rnd(0.4), 0.7 + Math.random() * 0.5, 0.022 + Math.random() * 0.02, 0, 6, RUST, 0.9)
  }
  // Styles from the hub: `colors` = three Colors.
  styled(x, y, z, colors, n = 7, up = 0.5, wide = 1.1, life = 0.8, size = 0.04, fall = 2.4) {
    for (let k = this.count(n); k > 0; k--) this.spawn(x + rnd(0.12), y, z + rnd(0.12), rnd(wide), up * (0.4 + Math.random()), rnd(wide), life * (0.6 + Math.random() * 0.7), size * (0.7 + Math.random() * 0.7), -size * 0.3, fall, colors[Math.floor(Math.random() * colors.length)], 0.95)
  }
  sparks(x, y, z, n = 14) {
    for (let k = this.count(n); k > 0; k--) this.spawn(x + rnd(0.1), y, z + rnd(0.1), rnd(2.4), 0.6 - Math.random() * 2, rnd(2.4), 0.35 + Math.random() * 0.5, 0.035 + Math.random() * 0.02, -0.03, 11, SPARK, 1)
  }

  update(dt, camera, time) {
    scale.value = (innerHeight * quality.preset.dpr * quality.dprScale) / (2 * Math.tan((camera.fov * Math.PI) / 360))
    let live = 0
    for (let i = 0; i < MAX; i++) {
      if (this.life[i] <= 0) continue
      this.life[i] -= dt
      const k = Math.max(0, this.life[i] / this.max[i])
      const j = i * 3
      const drag = Math.exp(-2.2 * dt)
      this.v[j] *= drag
      this.v[j + 2] *= drag
      this.v[j + 1] -= this.fall[i] * dt
      this.p[j] += this.v[j] * dt
      this.p[j + 1] += this.v[j + 1] * dt
      this.p[j + 2] += this.v[j + 2] * dt
      this.size[i] = k > 0 ? Math.max(0.004, this.size0[i] + this.grow[i] * (1 - k)) : 0
      this.tone[i * 4 + 3] = this.base[i] * Math.min(1, k * 2)
      live++
    }
    this.points.visible = live > 0
    if (live) for (const a of Object.values(this.points.geometry.attributes)) a.needsUpdate = true
    const u = this.motes.material.uniforms
    u.uTime.value = time
    u.uCam.value.copy(camera.position)
    this.motes.geometry.setDrawRange(0, Math.round(MOTES * quality.preset.particles))
  }
}
const rnd = (v) => (Math.random() - 0.5) * 2 * v
const DUST = new Color('#c9a765')
const RUST = new Color('#5a3b1e')
const SPARK = new Color('#ffdf8a').multiplyScalar(1.6)
