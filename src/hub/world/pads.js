// The moving part of the six doorways: light strip, glowing zone, sliding doors, the screen
// above and the floating text. Colour and text follow the state the server sends.
import { AdditiveBlending, BoxGeometry, Color, DoubleSide, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry, ShaderMaterial, Sprite, SpriteMaterial, Vector3 } from 'three'
import { DIFFICULTIES, MODES, PARTY, byId } from '../shared/config.js'
import { DOOR, HALL, PADS } from '../shared/layout.js'
import { PAD } from '../shared/protocol.js'
import { stageOf, worldOf } from '../../shared/stages.js'
import { mat } from './kit.js'
import { ROUND, canvas, comic, mapPicture, texture } from './paint.js'

const CYAN = new Color('#19f4ff')
const GREEN = new Color('#2dffa0')
const YELLOW = new Color('#fff000')
const GREY = new Color('#6fb8c4')
const M = new Matrix4()
const col = new Color()

export const padColor = (pad, spec) => (pad.st === PAD.waiting ? YELLOW : pad.st === PAD.starting || pad.st === PAD.closed ? GREEN : pad.st === PAD.creating ? GREY : spec.kind === 'solo' ? GREEN : CYAN)
// The words on the pad, shared by the screen and the floating text.
export function padText(pad, spec, hostName) {
  const d = byId(DIFFICULTIES, pad.difficulty) ?? DIFFICULTIES[0]
  const mode = pad.mode === 'standard' ? '' : byId(MODES, pad.mode)?.label ?? ''
  const count = `${pad.members.length}/${pad.size}`
  if (spec.kind === 'solo') return { title: 'PLAY SOLO', count: pad.st === PAD.empty ? '0/1' : '1/1', status: pad.st === PAD.empty ? 'Step in to continue' : pad.st === PAD.closed ? 'Here we go!' : `Starting ${pad.left}s`, tone: 'green', big: 'PLAY SOLO', small: pad.st === PAD.empty ? 'Your next stage · 3s' : pad.st === PAD.closed ? 'GO!' : `Starting ${pad.left}s` }
  if (pad.st === PAD.empty) return { title: 'PARTY', count: `0/${PARTY.max}`, status: 'Touch to create a party', tone: 'white' }
  if (pad.st === PAD.creating) return { title: 'PARTY', count: '...', status: 'Creating party…', tone: 'grey' }
  const extra = [mode, pad.monsters > 1 ? `${pad.monsters} monsters` : ''].filter(Boolean).join(' · ')
  const q = pad.tower ? { code: 'ENDLESS TOWER' } : stageOf(pad.stage) ?? stageOf(1)
  const name = pad.tower ? q.code : `STAGE ${q.code}`
  return {
    title: `${name} · ${d.name}`, count, tone: pad.st === PAD.waiting ? 'yellow' : 'green',
    status: pad.st === PAD.closed ? 'Here we go!' : `${pad.st === PAD.waiting ? 'Waiting' : 'Starting'} ${pad.left}s`,
    head: `${name}  /  ${d.name}`, host: `Host: ${hostName}`, extra,
  }
}
const TONE = { green: '#3fe573', white: '#e9ecea', yellow: '#f2c81b', grey: '#9fc3ca' }

export function buildPads(group, own, quality) {
  const n = PADS.length
  const strip = new InstancedMesh(own(new BoxGeometry(DOOR.hw * 2, 0.11, 0.1)), own(new MeshBasicMaterial()), n)
  const bars = new InstancedMesh(own(new BoxGeometry(1, 0.05, 1)), own(new MeshBasicMaterial()), n * 3)
  const doors = new InstancedMesh(own(new BoxGeometry(DOOR.hw, DOOR.h, 0.12)), own(new MeshBasicMaterial({ color: '#2b3a3c' })), n * 2)
  const trim = new InstancedMesh(own(new BoxGeometry(0.09, DOOR.h * 0.86, 0.02)), own(new MeshBasicMaterial()), n * 2)
  // The filled zone: brighter toward its edges, with a slow wave running to the door.
  const fillMat = own(new ShaderMaterial({
    transparent: true, depthWrite: false, side: DoubleSide,
    uniforms: { uTime: { value: 0 } },
    vertexShader: 'varying vec2 vUv; varying vec3 vC; attribute float power; varying float vP; void main(){ vUv = uv; vC = instanceColor; vP = power; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float uTime; varying vec2 vUv; varying vec3 vC; varying float vP;
      void main(){ vec2 e = min(vUv, 1.0 - vUv) * vec2(4.3, 3.3); float edge = exp(-min(e.x, min(e.y, vUv.y * 3.3)) * 2.2);
      float wave = smoothstep(0.86, 1.0, sin(vUv.y * 9.0 - uTime * 2.4) * 0.5 + 0.5);
      gl_FragColor = vec4(vC, (0.13 + edge * 0.3 + wave * 0.07 * (0.4 + vP)) * (0.75 + vP * 0.6));
      #include <colorspace_fragment>
      }`,
  }))
  const fillGeo = own(new PlaneGeometry(1, 1))
  const fill = new InstancedMesh(fillGeo, fillMat, n)
  const power = new Float32Array(n)
  // Light falling from the strip onto the frame and floor.
  const haloMat = own(new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending,
    vertexShader: 'varying vec2 vUv; varying vec3 vC; void main(){ vUv = uv; vC = instanceColor; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying vec2 vUv; varying vec3 vC; void main(){ vec2 d = (vUv - 0.5) * 2.0; float a = max(0.0, 1.0 - abs(d.x)) * max(0.0, 1.0 - abs(d.y)); gl_FragColor = vec4(vC, a * a * 0.55);\n#include <colorspace_fragment>\n}',
  }))
  const halo = new InstancedMesh(own(new PlaneGeometry(1, 1)), haloMat, n)
  const picture = mapPicture()

  const list = PADS.map((spec, i) => {
    const base = mat(spec.side * HALL.hx, 0, spec.z, 0, spec.side < 0 ? Math.PI / 2 : -Math.PI / 2)
    const put = (m, index, local) => m.setMatrixAt(index, M.multiplyMatrices(base, local))
    put(strip, i, mat(0, DOOR.h - 0.1, 0.45))
    put(halo, i, mat(0, DOOR.h - 0.12, 0.52, 0, 0, 0, 6.2, 1.3, 1))
    put(fill, i, mat(0, 0.03, DOOR.zone / 2 + 0.2, -Math.PI / 2, 0, 0, DOOR.hw * 2, DOOR.zone - 0.4, 1))
    const zl = DOOR.zone - 0.4
    put(bars, i * 3, mat(-DOOR.hw, 0.03, 0.4 + zl / 2 - 0.2, 0, 0, 0, 0.11, 1, zl))
    put(bars, i * 3 + 1, mat(DOOR.hw, 0.03, 0.4 + zl / 2 - 0.2, 0, 0, 0, 0.11, 1, zl))
    put(bars, i * 3 + 2, mat(0, 0.03, 0.2 + zl, 0, 0, 0, DOOR.hw * 2 + 0.11, 1, 0.11))
    // Screen: its top leans out over the hall.
    const [c, g] = canvas(512, 448)
    const map = own(texture(c, { aniso: quality.aniso, mip: !quality.low }))
    const screen = new Mesh(own(new PlaneGeometry(4.75, 4.156)), own(new MeshBasicMaterial({ map })))
    screen.applyMatrix4(base.clone().multiply(mat(0, 7.42, 0.62, 0.13)))
    const shell = new Mesh(own(new BoxGeometry(5.0, 4.36, 0.16)), own(new MeshBasicMaterial({ color: '#141b1f' })))
    shell.applyMatrix4(base.clone().multiply(mat(0, 7.42, 0.53, 0.13)))
    group.add(screen, shell)
    const [fc, fg] = canvas(768, 448)
    const ft = own(texture(fc, { mip: false }))
    const float = new Sprite(own(new SpriteMaterial({ map: ft, transparent: true, depthWrite: false })))
    float.scale.set(4.6, 4.6 * (448 / 768), 1)
    float.position.set(spec.side * (HALL.hx - 1.1), 1.75, spec.z)
    float.renderOrder = 4
    group.add(float)
    return { spec, base, g, map, fg, ft, float, key: '', close: 0, near: 0, flash: 0, shown: -1, color: new Color(CYAN) }
  })
  for (const m of [strip, bars, doors, trim, fill, halo]) { m.frustumCulled = false; group.add(m) }
  fill.renderOrder = 1
  halo.renderOrder = 2
  fillGeo.setAttribute('power', new InstancedBufferAttribute(power, 1))
  strip.instanceMatrix.needsUpdate = bars.instanceMatrix.needsUpdate = true
  for (let i = 0; i < n; i++) { strip.setColorAt(i, CYAN); halo.setColorAt(i, CYAN); fill.setColorAt(i, CYAN); for (let k = 0; k < 3; k++) bars.setColorAt(i * 3 + k, CYAN); trim.setColorAt(i * 2, CYAN); trim.setColorAt(i * 2 + 1, CYAN) }

  function draw(p, t) {
    const { g } = p
    g.fillStyle = '#070d20'
    g.fillRect(0, 0, 512, 448)
    comic(g, t.title, 256, 42, 46, { fill: '#ffd62e', width: 0.12, stroke: '#1a1500', max: 470 })
    g.save()
    g.beginPath()
    g.roundRect(34, 76, 444, 226, 10)
    g.clip()
    g.drawImage(picture, 34, 64, 444, 250)
    g.fillStyle = 'rgba(6,9,18,0.82)'
    g.fillRect(34, 262, 444, 42)
    g.restore()
    g.strokeStyle = '#25d9e6'
    g.lineWidth = 5
    g.beginPath()
    g.roundRect(34, 76, 444, 226, 10)
    g.stroke()
    comic(g, p.tower ? 'ENDLESS TOWER' : p.stage ? `${stageOf(p.stage).code}  ${stageOf(p.stage).title}` : worldOf(1).name, 56, 285, 27, { fill: '#fff', width: 0, align: 'left', font: ROUND })
    comic(g, t.count, 256, 348, 66, { fill: '#e4e6e4', width: 0.12, stroke: '#000' })
    comic(g, t.status, 256, 412, 38, { fill: TONE[t.tone], width: 0, font: ROUND, max: 480 })
    p.map.needsUpdate = true

    const f = p.fg
    f.clearRect(0, 0, 768, 448)
    if (t.head) {
      comic(f, t.head, 384, 48, 60, { fill: '#e8e8e4', stroke: '#171c1f', max: 740 })
      comic(f, t.host, 384, 116, 48, { fill: '#e4e4e0', stroke: '#171c1f', font: ROUND, max: 720, width: 0.2 })
      if (t.extra) comic(f, t.extra, 384, 170, 40, { fill: '#ffd84a', stroke: '#171c1f', font: ROUND, max: 720, width: 0.2 })
      comic(f, t.count, 384, t.extra ? 256 : 236, t.extra ? 118 : 140, { fill: '#f1f1ee', stroke: '#171c1f', width: 0.14 })
      comic(f, t.status, 384, 370, 72, { fill: TONE[t.tone], stroke: '#171c1f', font: ROUND, width: 0.17 })
    } else {
      comic(f, t.big ?? t.count, 384, 250, t.big ? 92 : 100, { fill: '#e9e9e5', stroke: '#171c1f', width: 0.18, max: 740 })
      comic(f, t.small ?? t.status, 384, 342, 50, { fill: t.big ? TONE.green : '#f4f4f1', stroke: '#171c1f', font: ROUND, width: 0.2, max: 740 })
    }
    p.ft.needsUpdate = true
  }

  const v = new Vector3()
  return {
    list,
    flash(i) { list[i].flash = 1 },
    // state: PadState list. bodies: [{x, z}] of everybody (doors notice them). calm: no pulsing.
    update(dt, time, pads, nameOf, bodies, camera, calm) {
      let colors = false
      for (const p of list) {
        const i = p.spec.index
        const s = pads?.[i] ?? EMPTY[p.spec.kind]
        p.tower = s.st >= PAD.waiting && s.tower
        p.stage = s.st >= PAD.waiting ? s.stage : 0
        const t = padText(s, p.spec, nameOf(s.host))
        const key = `${t.title}|${t.count}|${t.status}|${t.head}|${t.host}|${t.extra}`
        if (key !== p.key) { p.key = key; draw(p, t) }
        // Somebody close: the light comes up.
        let near = 0
        for (const b of bodies) {
          const d = Math.hypot(b.x - p.spec.side * (HALL.hx - 1.6), b.z - p.spec.z)
          near = Math.max(near, 1 - Math.min(1, Math.max(0, d - 1.5) / 4))
        }
        p.near += (near - p.near) * Math.min(1, dt * 5)
        p.flash = Math.max(0, p.flash - dt * 1.6)
        p.color.lerp(padColor(s, p.spec), Math.min(1, dt * 9))
        const pulse = calm ? 0.94 : 0.9 + 0.1 * Math.sin(time * (s.st === PAD.starting ? 9 : 2.6) + i)
        col.copy(p.color).multiplyScalar(pulse * (0.85 + 0.35 * p.near) + p.flash * 1.5)
        strip.setColorAt(i, col)
        for (let k = 0; k < 3; k++) bars.setColorAt(i * 3 + k, col)
        trim.setColorAt(i * 2, col)
        trim.setColorAt(i * 2 + 1, col)
        fill.setColorAt(i, p.color)
        halo.setColorAt(i, col)
        power[i] = p.near + p.flash * 2
        colors = true
        // Doors: open, a little narrower while counting down, shut at the start.
        const want = s.st === PAD.closed ? 1 : s.st === PAD.starting ? 0.1 : p.near > 0.02 || s.st !== PAD.empty ? 0 : 0.05
        p.close += (want - p.close) * Math.min(1, dt * (s.st === PAD.closed ? 7 : 4))
        if (Math.abs(p.close - p.shown) > 0.001) {
          p.shown = p.close
          for (const side of [-1, 1]) {
            const x = side * (DOOR.hw * 1.5 + 0.05 - p.close * (DOOR.hw + 0.05))
            const k = i * 2 + (side > 0 ? 1 : 0)
            doors.setMatrixAt(k, M.multiplyMatrices(p.base, mat(x, DOOR.h / 2, -0.16)))
            trim.setMatrixAt(k, M.multiplyMatrices(p.base, mat(x - side * (DOOR.hw / 2 - 0.12), DOOR.h / 2, -0.09)))
          }
          doors.instanceMatrix.needsUpdate = trim.instanceMatrix.needsUpdate = true
        }
        // Floating text: fades when the camera is right on top of it.
        const d = v.copy(p.float.position).distanceTo(camera.position)
        p.float.material.opacity = Math.max(0, Math.min(1, (d - 1.6) / 1.5)) * Math.min(1, Math.max(0, (34 - d) / 6))
        p.float.visible = p.float.material.opacity > 0.02
        // Close up, a party's text is never cut off by its own door.
        p.float.material.depthTest = !(s.st >= PAD.waiting && d < 13)
        p.float.position.y = (s.st >= PAD.waiting ? 3 : 1.75) + (calm ? 0 : Math.sin(time * 1.6 + i) * 0.04)
      }
      if (colors) for (const m of [strip, bars, fill, halo, trim]) m.instanceColor.needsUpdate = true
      fillGeo.attributes.power.needsUpdate = true
      fillMat.uniforms.uTime.value = calm ? 0 : time
    },
    dispose() { for (const m of [strip, bars, doors, trim, fill, halo]) m.dispose() },
  }
}
const blank = (kind) => ({ st: 0, members: [], size: kind === 'solo' ? 1 : PARTY.max, host: '', stage: 1, mode: 'standard', difficulty: 'easy', monsters: 1, left: 0 })
const EMPTY = { solo: blank('solo'), party: blank('party') }
