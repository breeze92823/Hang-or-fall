// Where the two hands hold the pipe. Used for the local player and, from nothing but a
// position and a speed, for every remote player, so both look the same.
import { HANG } from '../shared/rules.js'

const LEAD = 0.66 // how far ahead of the body the front hand grips
const REST = 0.17 // half distance between the hands when hanging still
const ease = (t) => t * t * (3 - 2 * t)

export class Hands {
  constructor() {
    this.grip = [vec(), vec()] // what the arms reach for this frame
    this.from = [vec(), vec()]
    this.to = [vec(), vec()]
    this.t = [1, 1]
    this.dur = [0.1, 0.1]
    this.next = 0
    this.travel = 0
    this.still = 0
    this.active = false
    this.pulse = 0 // 0..1: strongest pull in the middle of a swing
  }

  // Both hands onto the pipe at once (a catch).
  grab(net, pipe, s, dir) {
    for (const i of [0, 1]) {
      this.point(net, pipe, s + (i ? -REST : REST) * dir, this.to[i])
      if (!this.active) copy(this.from[i], this.to[i]), (this.from[i].y -= 0.5)
      else copy(this.from[i], this.grip[i])
      this.t[i] = 0
      this.dur[i] = 0.09 + i * 0.05
    }
    this.active = true
    this.travel = 0
    this.still = 0
  }

  release() {
    this.active = false
  }

  // Point on the pipe, running round the corner is not needed: grips stop at the joint.
  point(net, pipe, s, out) {
    return net.pointAt(pipe, Math.min(pipe.len - 0.05, Math.max(0.05, s)), out)
  }

  // `v` = signed speed along the pipe. Returns the index of a hand that just gripped, or -1.
  update(dt, net, pipe, s, v) {
    const speed = Math.abs(v)
    const dir = v < 0 ? -1 : 1
    let gripped = -1
    if (speed > 0.25) {
      this.still = 0
      this.travel += speed * dt
      if (this.travel >= HANG.gripPitch) {
        this.travel -= HANG.gripPitch
        const i = this.next
        this.next ^= 1
        copy(this.from[i], this.grip[i])
        this.point(net, pipe, s + dir * (LEAD + 0.1), this.to[i])
        this.t[i] = 0
        this.dur[i] = Math.min(0.34, (HANG.gripPitch / speed) * 0.82)
      }
    } else {
      this.still += dt
      // Settle both hands around the body.
      if (this.still > 0.12 && this.t[0] >= 1 && this.t[1] >= 1) {
        for (const i of [0, 1]) {
          const p = this.point(net, pipe, s + (i ? -REST : REST), TMP)
          if (Math.hypot(p.x - this.to[i].x, p.z - this.to[i].z) < 0.14) continue
          copy(this.from[i], this.grip[i])
          copy(this.to[i], p)
          this.t[i] = 0
          this.dur[i] = 0.2
          break
        }
      }
    }
    this.pulse = 0
    for (const i of [0, 1]) {
      if (this.t[i] < 1) {
        this.t[i] = Math.min(1, this.t[i] + dt / this.dur[i])
        if (this.t[i] >= 1) gripped = i
      }
      const k = ease(this.t[i])
      const g = this.grip[i]
      const a = this.from[i]
      const b = this.to[i]
      const lift = Math.sin(this.t[i] * Math.PI)
      g.x = a.x + (b.x - a.x) * k
      g.y = a.y + (b.y - a.y) * k - lift * 0.13
      g.z = a.z + (b.z - a.z) * k
      this.pulse = Math.max(this.pulse, lift)
    }
    return gripped
  }
}

const vec = () => ({ x: 0, y: 0, z: 0 })
const TMP = vec()
const copy = (a, b) => ((a.x = b.x), (a.y = b.y), (a.z = b.z))
