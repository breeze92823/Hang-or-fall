// Everybody else in the hub: avatar, name, animation and party status, played back smoothly.
import { CanvasTexture, LinearFilter, SRGBColorSpace, Sprite, SpriteMaterial } from 'three'
import { CharacterView } from '../../avatar/characterView.js'
import { loadLook } from '../../avatar/look.js'
import { Track } from '../../net/interp.js'
import { dPos, dSpeed, dYaw } from '../../shared/protocol.js'
import { ST } from '../../shared/rules.js'
import { ROUND, comic } from '../world/paint.js'

// A name tag; the second line shows the party.
export class Tag {
  constructor(scene) {
    this.c = document.createElement('canvas')
    this.c.width = 512
    this.c.height = 112
    this.t = new CanvasTexture(this.c)
    this.t.colorSpace = SRGBColorSpace
    this.t.generateMipmaps = false
    this.t.minFilter = LinearFilter
    this.s = new Sprite(new SpriteMaterial({ map: this.t, transparent: true, depthWrite: false }))
    this.s.renderOrder = 6
    this.key = ''
    scene.add(this.s)
  }
  set(name, sub = '', color = '#fff') {
    const key = `${name}|${sub}|${color}`
    if (key === this.key) return
    this.key = key
    const g = this.c.getContext('2d')
    g.clearRect(0, 0, 512, 112)
    comic(g, name, 256, sub ? 36 : 60, 44, { font: ROUND, stroke: '#1a2327', width: 0.22, max: 490 })
    if (sub) comic(g, sub, 256, 84, 34, { fill: color, stroke: '#1a2327', width: 0.22, max: 490 })
    this.t.needsUpdate = true
  }
  place(x, y, z, d, away) {
    const k = Math.max(1, d / 9)
    this.s.position.set(x, y, z)
    this.s.scale.set(2.05 * k, 0.448 * k, 1)
    this.s.material.opacity = Math.min(1, Math.max(0, (30 - d) / 6)) * (away ? 0.4 : 1) * Math.min(1, Math.max(0, (d - 0.8) / 0.8))
    this.s.visible = this.s.material.opacity > 0.02
  }
  dispose() { this.s.removeFromParent(); this.t.dispose(); this.s.material.dispose() }
}
// Frees what belongs to one character only; meshes and pictures shared through the avatar cache stay.
export function freeView(view) {
  view.model?.traverse((o) => {
    if (o.userData.owned) o.geometry.dispose()
    for (const m of o.material ? [].concat(o.material) : []) m.dispose()
  })
  view.dispose()
}

class Remote {
  constructor(id, s, scene) {
    this.id = id
    this.track = new Track()
    this.view = new CharacterView()
    this.view.group.visible = false
    scene.add(this.view.group)
    this.tag = new Tag(scene)
    this.pose = { x: 0, y: 0, z: 0, yaw: 0, state: 0, grounded: true, speed: 0, vy: 0, sway: null, hands: null, climb: 0, pitch: 0 }
    this.body = { x: dPos(s.x), y: 0, z: dPos(s.z), floor: 0 }
    this.stride = 0
    this.owed = 0
    this.wasAir = false
    this.emoteN = s.emoteN
  }
  read(s, hooks) {
    this.s = s
    if (s.t !== this.t) {
      this.t = s.t
      this.track.push(performance.now() / 1000, s.t, dPos(s.x), dPos(s.y), dPos(s.z), dYaw(s.yaw), !this.track.started)
    }
    if (s.avatar !== this.look) {
      this.look = s.avatar
      this.dress?.dispose()
      this.dress = loadLook(this.view, s.avatar)
      hooks.look(this, this.dress.equipped)
    }
    if (s.emoteN !== this.emoteN) { this.emoteN = s.emoteN; hooks.emote(this, s.emote) }
  }
  dispose() { this.dress?.dispose(); freeView(this.view); this.tag.dispose() }
}

export function createPlayers(scene, hooks) {
  const all = new Map()
  const list = []
  const refresh = () => { list.length = 0; for (const r of all.values()) list.push(r) }
  const clear = () => { for (const r of all.values()) r.dispose(); all.clear(); refresh() }
  return {
    all, list, clear,
    read(state, own) {
      if (!state?.players) return
      for (const [id, s] of state.players) {
        if (id === own) continue
        let r = all.get(id)
        if (!r) {
          all.set(id, (r = new Remote(id, s, scene)))
          refresh()
          hooks.joined(r, s)
        }
        r.read(s, hooks)
      }
      for (const [id, r] of all) if (!state.players.has(id)) { r.dispose(); all.delete(id); refresh(); hooks.left(r) }
    },
    // status(s) -> [text, colour] for the tag's second line.
    update(dt, camera, preset, status) {
      const now = performance.now() / 1000
      for (const r of list) {
        const t = r.track
        if (!r.s || !t.update(now, dt)) continue
        const o = r.pose
        o.x = r.body.x = t.x
        o.y = r.body.y = t.y
        o.z = r.body.z = t.z
        o.yaw = t.yaw
        const air = r.s.st === ST.air
        o.state = r.s.st
        o.grounded = !air
        o.speed = air ? 3 : Math.min(Math.hypot(t.vx, t.vz), dSpeed(r.s.sp) + 1)
        o.vy = t.vy
        const c = camera.position
        const d = Math.hypot(t.x - c.x, t.y + 1 - c.y, t.z - c.z)
        r.distance = d
        r.view.group.visible = d > 0.9
        const [sub, color] = status(r.s)
        r.tag.set(r.s.name, sub, color)
        r.tag.place(t.x, t.y + 2.28 + (sub ? 0.08 : 0), t.z, d, r.s.away)
        if (!air && o.speed > 1.2) { r.stride += o.speed * dt; if (r.stride > 1.35 + o.speed * 0.09) { r.stride = 0; hooks.step(r, o.speed) } }
        if (r.wasAir && !air) hooks.land(r)
        r.wasAir = air
        // Characters far away move at half rate on weak devices.
        r.owed += dt
        r.odd = !r.odd
        if (d > preset.farRate && r.odd) continue
        r.view.update(r.owed, o)
        r.owed = 0
      }
    },
    dispose: clear,
  }
}
