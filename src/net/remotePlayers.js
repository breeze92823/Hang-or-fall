// Everyone else in the room: their avatar, name tag and animation, drawn from the room state.
import { CanvasTexture, Sprite, SpriteMaterial, SRGBColorSpace, Vector3 } from 'three'
import { CharacterView } from '../avatar/characterView.js'
import { loadLook } from '../avatar/look.js'
import { FONT_UI } from '../config.js'
import { quality } from '../core/quality.js'
import { Hands } from '../player/hands.js'
import { dPos, dSpeed, dYaw } from '../shared/protocol.js'
import { HANG, ST } from '../shared/rules.js'
import { netAt } from '../world/world.js'
import { net, onMessage } from './net.js'
import { Track } from './interp.js'

export const others = new Map() // sessionId -> Remote
let scene = null
const v = new Vector3()

function nameTag(name) {
  const c = document.createElement('canvas')
  const ctx = c.getContext('2d')
  const font = `600 44px ${FONT_UI}`
  ctx.font = font
  c.width = Math.ceil(Math.min(700, ctx.measureText(name).width) + 24)
  c.height = 64
  ctx.font = font
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.lineJoin = 'round'
  ctx.lineWidth = 9
  ctx.strokeStyle = 'rgba(30,20,8,0.9)'
  ctx.strokeText(name, c.width / 2, 34, c.width - 16)
  ctx.fillStyle = '#fff'
  ctx.fillText(name, c.width / 2, 34, c.width - 16)
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  const s = new Sprite(new SpriteMaterial({ map: t, transparent: true, depthWrite: false, fog: false }))
  s.scale.set((c.width / c.height) * 0.26, 0.26, 1)
  s.renderOrder = 5
  return s
}

class Remote {
  constructor(id, p) {
    this.id = id
    this.p = p
    this.track = new Track()
    this.view = new CharacterView()
    this.hands = new Hands()
    this.state = p.st
    this.pipe = null
    this.s = 0
    this.sway = { x: 0, z: 0, vx: 0, vz: 0 }
    this.climb = 0
    this.look = null
    this.lookKey = null
    this.name = ''
    this.tag = null
    this.blink = 0
    this.pose = { x: 0, y: 0, z: 0, yaw: 0, state: 0, grounded: true, speed: 0, vy: 0, sway: this.sway, hands: null, climb: 0, pitch: 0, emote: null }
    scene.add(this.view.group)
    this.sync(true)
  }

  sync(jump = false) {
    const p = this.p
    if (p.t !== this.key || jump) {
      this.key = p.t
      this.track.push(performance.now() / 1000, p.t, dPos(p.x), dPos(p.y), dPos(p.z), dYaw(p.yaw), jump)
    }
    this.state = p.st
    if (p.name !== this.name) {
      this.name = p.name
      this.tag?.material.map.dispose()
      this.tag?.material.dispose()
      this.tag?.removeFromParent()
      this.tag = nameTag(p.name)
      scene.add(this.tag)
    }
    if (p.avatar !== this.lookKey) {
      this.lookKey = p.avatar
      this.look?.dispose()
      this.look = loadLook(this.view, p.avatar)
      hooks.look?.(this, this.look.equipped)
    }
  }

  update(dt, now, camera) {
    const t = this.track
    if (!t.update(now, dt)) return
    const o = this.pose
    v.set(t.x, t.y + 1, t.z)
    const dist = v.distanceTo(camera.position)
    const seen = dist < quality.preset.view
    this.view.group.visible = seen
    this.distance = dist
    const speed = Math.hypot(t.vx, t.vz)
    o.x = t.x
    o.y = t.y
    o.z = t.z
    o.yaw = t.yaw
    o.state = this.state
    o.grounded = this.state === ST.ground
    o.speed = this.state === ST.ground ? Math.min(speed, dSpeed(this.p.sp) + 1.5) : speed
    o.vy = t.vy
    o.hands = null
    if (this.tag) {
      this.tag.visible = seen && dist < 34 && this.state !== ST.dead
      this.tag.position.set(t.x, t.y + (this.state === ST.hang ? 2.5 : 2.25), t.z)
      const k = Math.max(1, dist / 11)
      this.tag.scale.y = 0.26 * k
      this.tag.scale.x = ((0.26 * this.tag.material.map.image.width) / this.tag.material.map.image.height) * k
      this.tag.material.opacity = this.p.away ? 0.4 : Math.min(1, (36 - dist) / 8)
    }
    if (!seen) return

    const hanging = this.state === ST.hang || this.state === ST.rescuer
    if (hanging) {
      const g = netAt(t.z)
      const hit = g?.nearest(t.x, t.y + HANG.reach, t.z, 1.3, 1.3, 1.3)
      if (hit) {
        const along = t.vx * hit.pipe.dx + t.vz * hit.pipe.dz
        if (!this.hands.active) {
          this.hands.grab(g, hit.pipe, hit.s, along < 0 ? -1 : 1)
          this.sway.vx = t.vx * 0.4
          this.sway.vz = t.vz * 0.4
        }
        if (this.hands.update(dt, g, hit.pipe, hit.s, along) >= 0 && Math.abs(along) > 0.5) {
          this.sway.vx += hit.pipe.dx * Math.sign(along) * 0.3
          this.sway.vz += hit.pipe.dz * Math.sign(along) * 0.3
          this.onGrip?.(this)
        }
        o.hands = this.hands.grip
        // Settle exactly under the pipe.
        const at = g.pointAt(hit.pipe, hit.s, TMP)
        o.x = at.x
        o.y = at.y - HANG.reach
        o.z = at.z
      }
      const w = this.sway
      w.vx += (-w.x * 11 - w.vx * 2.1) * dt
      w.vz += (-w.z * 11 - w.vz * 2.1) * dt
      w.x = Math.max(-0.7, Math.min(0.7, w.x + w.vx * dt))
      w.z = Math.max(-0.7, Math.min(0.7, w.z + w.vz * dt))
    } else this.hands.release()
    if (this.state === ST.ladder) this.climb += t.vy * dt
    o.climb = this.climb
    // Just revived: blink.
    this.blink += dt
    this.view.group.visible = !this.p.shield || Math.sin(this.blink * 18) > -0.4
    // Far characters move their limbs at half rate.
    this.owed = (this.owed ?? 0) + dt
    this.odd = !this.odd
    if (dist > 20 && this.odd) return
    this.view.update(this.owed, o)
    this.owed = 0
  }

  dispose() {
    this.look?.dispose()
    this.view.dispose()
    this.tag?.material.map.dispose()
    this.tag?.material.dispose()
    this.tag?.removeFromParent()
  }
}
const TMP = { x: 0, y: 0, z: 0 }

let hooks = {}
export function installRemotePlayers(sceneRef, h = {}) {
  scene = sceneRef
  hooks = h
  const clear = () => {
    for (const r of others.values()) r.dispose()
    others.clear()
  }
  const read = (state) => {
    if (!state?.players) return
    for (const [id, p] of state.players) {
      if (id === net.id) continue
      let r = others.get(id)
      if (!r) {
        r = new Remote(id, p)
        others.set(id, r)
        hooks.joined?.(r)
      } else {
        r.p = p
        r.sync()
      }
      if (p.emoteN !== r.emoteN) {
        const first = r.emoteN === undefined
        r.emoteN = p.emoteN
        if (!first || p.emote) hooks.emote?.(r, p.emote)
      }
    }
    for (const [id, r] of others) if (!state.players.has(id)) {
      r.dispose()
      others.delete(id)
      hooks.left?.(r)
    }
  }
  onMessage('joined', (room) => {
    clear()
    room.onStateChange(read)
    read(room.state)
  })
  onMessage('left', clear)
}

export function updateRemotePlayers(dt, camera) {
  const now = performance.now() / 1000
  // Only the nearest few get full detail on weak devices.
  const list = [...others.values()]
  for (const r of list) r.update(dt, now, camera)
  if (list.length > quality.preset.avatars) {
    list.sort((a, b) => a.distance - b.distance)
    list.forEach((r, i) => { if (i >= quality.preset.avatars) r.view.group.visible = false })
  }
}
