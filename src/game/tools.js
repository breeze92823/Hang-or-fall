// The tools brought from the hub: slots on the HUD, using them, and everything thrown.
// The server decides what a tool does (HallRoom.useTool); this shows it.
import { BoxGeometry, CylinderGeometry, Group, IcosahedronGeometry, Mesh, MeshBasicMaterial, MeshLambertMaterial, RingGeometry } from 'three'
import { onMessage, send } from '../net/net.js'
import * as cam from '../player/camera.js'
import { player } from '../player/player.js'
import { C2S, S2C, dPos } from '../shared/protocol.js'
import { ST } from '../shared/rules.js'
import { withHallFog } from '../world/material.js'

const lit = (color) => withHallFog(new MeshLambertMaterial({ color }))
const WHY = { empty: 'None left. Refill in the hub.', nobody: 'Nothing close enough.', safe: 'Only inside a hall.', once: 'The rope was already used in this hall.', hang: 'Hang on a pipe first.', far: 'Too far away.', busy: 'Not right now.', wait: '' }

export function installTools({ scene, hud, fx, sound }) {
  const mats = { stone: lit('#8a8d90'), glass: lit('#4f9a5a'), red: lit('#c8342a'), gold: lit('#e0a92a'), dark: lit('#2a2a2c') }
  const geo = { stone: new IcosahedronGeometry(0.09, 0), bottle: new CylinderGeometry(0.055, 0.06, 0.2, 8), neck: new CylinderGeometry(0.022, 0.03, 0.1, 8), box: new BoxGeometry(1, 1, 1) }
  const box = (m, w, h, d, x, y, z) => {
    const o = new Mesh(geo.box, m)
    o.scale.set(w, h, d)
    o.position.set(x, y, z)
    return o
  }
  const build = {
    pebbles: () => new Mesh(geo.stone, mats.stone),
    bottles() {
      const g = new Group()
      const neck = new Mesh(geo.neck, mats.glass)
      neck.position.y = 0.14
      g.add(new Mesh(geo.bottle, mats.glass), neck)
      return g
    },
    toy() {
      // A little tin robot with a key in its back.
      const g = new Group()
      g.add(box(mats.red, 0.2, 0.2, 0.16, 0, 0.2, 0), box(mats.gold, 0.15, 0.12, 0.13, 0, 0.37, 0), box(mats.dark, 0.07, 0.1, 0.12, 0.055, 0.05, 0), box(mats.dark, 0.07, 0.1, 0.12, -0.055, 0.05, 0), box(mats.gold, 0.12, 0.03, 0.02, 0, 0.22, -0.12), box(mats.dark, 0.03, 0.03, 0.02, 0.035, 0.38, 0.07), box(mats.dark, 0.03, 0.03, 0.02, -0.035, 0.38, 0.07))
      return g
    },
  }
  const ring = new Mesh(new RingGeometry(0.86, 1, 40).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: '#ffe08a', transparent: true, depthWrite: false, fog: false, side: 2 }))
  ring.visible = false
  scene.add(ring)
  let blast = null

  let slots = []
  const flying = []
  let bootsFor = 0

  function set(list) {
    slots = list ?? []
    hud.setTools(slots)
  }
  function use(i) {
    const s = slots[i]
    if (!s || hud.windowOpen || player.state === ST.dead || player.state === ST.caught) return
    if (!send(C2S.tool, { id: s.id, yaw: cam.getYaw(), pitch: cam.getPitch() })) hud.note('Not connected.')
  }

  onMessage(S2C.tool, ({ id, ok, uses, reason, time }) => {
    const i = slots.findIndex((s) => s.id === id)
    if (i < 0) return
    slots[i].uses = uses
    hud.toolUses(i, uses)
    if (!ok) {
      if (reason !== 'wait') hud.toolDeny(i)
      if (WHY[reason]) hud.note(id === 'rope' && reason === 'nobody' ? 'Nobody to pull up within reach.' : id === 'horn' && reason === 'nobody' ? 'No monster below that you can stun.' : WHY[reason])
      return
    }
    if (time) hud.toolTimer(i, time)
    if (id === 'hook') {
      player.hooked = time
      sound.play('clip')
      hud.note('Clipped on. Nothing can make you fall.')
    } else if (id === 'boots') {
      bootsFor = time
      hud.note('Your steps are silent.')
    } else if (id !== 'horn' && id !== 'rope') sound.play('leap', { rate: 1.3 })
  })
  onMessage(S2C.thrown, (m) => {
    const mesh = build[m.id]?.()
    if (!mesh) return
    scene.add(mesh)
    flying.push({ ...m, mesh, time: 0, next: 0, path: m.path.map((q) => q.map(dPos)) })
  })
  onMessage(S2C.horn, ({ x, y, z, r }) => {
    sound.at('horn', x, y, z)
    blast = { x, y: y - 9.4, z, r, t: 0 }
  })
  onMessage('left', () => {
    for (const f of flying.splice(0)) f.mesh.removeFromParent()
  })

  return {
    set,
    use,
    get quiet() { return bootsFor > 0 },
    update(dt) {
      bootsFor = Math.max(0, bootsFor - dt)
      for (let k = flying.length - 1; k >= 0; k--) {
        const f = flying[k]
        f.time += dt
        const at = f.time / f.step
        const i = Math.min(f.path.length - 1, Math.floor(at))
        const a = f.path[i]
        const b = f.path[Math.min(f.path.length - 1, i + 1)]
        const u = Math.min(1, at - i)
        f.mesh.position.set(a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u)
        const landed = f.id === 'toy' && i >= f.hits[0]
        if (landed) {
          f.mesh.rotation.set(0, Math.atan2(b[0] - a[0], b[2] - a[2]) || f.mesh.rotation.y, Math.sin(f.time * 16) * 0.22)
          f.rattle = (f.rattle ?? 0) - dt
          if (f.rattle <= 0) {
            f.rattle = 0.8
            sound.at('rattle', a[0], a[1], a[2])
          }
        } else f.mesh.rotation.set(f.time * 9, f.time * 5, f.time * 3)
        while (f.next < f.hits.length && at >= f.hits[f.next]) {
          const h = f.path[f.hits[f.next++]]
          fx.sparks(h[0], h[1], h[2], 6)
          sound.at(f.id === 'bottles' ? 'smash' : 'clang', h[0], h[1], h[2])
          if (f.id === 'bottles') f.time = 1e9 // shattered
        }
        if (f.time / f.step >= f.path.length + (f.id === 'pebbles' ? 14 : 2)) {
          f.mesh.removeFromParent()
          flying.splice(k, 1)
        }
      }
      ring.visible = !!blast
      if (blast) {
        blast.t += dt / 0.7
        ring.position.set(blast.x, Math.max(blast.y, -6.5), blast.z)
        ring.scale.setScalar(Math.max(0.01, blast.r * Math.min(1, blast.t * 1.6)))
        ring.material.opacity = Math.max(0, 1 - blast.t)
        if (blast.t >= 1) blast = null
      }
    },
  }
}
