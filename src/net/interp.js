// Smooth playback of positions that arrive a dozen times a second, on any connection.
// Every sample carries its sender's clock, so jitter on the way does not distort the
// motion. Playback runs a little behind: just enough to cover the delays seen lately.
// Past the newest sample the motion carries on for a moment, then stops.
const MIN_DELAY = 0.1
const MAX_DELAY = 0.7
const INTERVAL = 0.085 // s between samples
const EXTRAPOLATE = 0.2
const WRAP = 65536

export class Track {
  constructor() {
    this.samples = [] // { t (sender seconds), x, y, z, yaw }
    this.delay = 0.16
    this.spread = 0.03
    this.offset = null // smallest arrival - sent seen lately
    this.clock = 0 // unwrapped sender time, s
    this.lastRaw = null
    this.x = this.y = this.z = this.yaw = 0
    this.vx = this.vy = this.vz = 0
    this.started = false
  }

  // `now` = local seconds, `raw` = sender's milliseconds modulo 65536. `jump`: do not glide there.
  push(now, raw, x, y, z, yaw, jump = false) {
    const s = this.samples
    let step = this.lastRaw === null ? 0 : (raw - this.lastRaw + WRAP) % WRAP
    this.lastRaw = raw
    if (this.offset === null || step > 6000) {
      // First sample, or another clock took over (the server moves rescued players itself).
      const hold = this.started && !jump ? { t: this.clock - 0.06, x: this.x, y: this.y, z: this.z, yaw: this.yaw } : null
      this.offset = now - this.clock
      this.spread = Math.max(this.spread, 0.03)
      s.length = 0
      if (hold) s.push(hold)
      step = 0
    }
    this.clock += step / 1000
    const t = this.clock
    const late = now - t - this.offset
    if (late < 0) this.offset += late
    else {
      this.offset += Math.min(late, 0.0004) // follows clocks that drift apart
      this.spread = Math.max(late, this.spread * 0.985)
    }
    const last = s[s.length - 1]
    if (jump || (last && Math.hypot(x - last.x, y - last.y, z - last.z) > 7)) s.length = 0
    if (s.length && t <= s[s.length - 1].t) s.pop()
    s.push({ t, x, y, z, yaw })
    if (s.length > 40) s.shift()
    this.started = true
  }

  update(now, dt) {
    const s = this.samples
    if (!s.length) return false
    // Stretch or squeeze time gently toward the delay the line needs; never jump.
    const want = Math.min(MAX_DELAY, Math.max(MIN_DELAY, this.spread + INTERVAL * 1.15))
    const slew = (want > this.delay ? 0.25 : 0.06) * dt
    this.delay += Math.max(-slew, Math.min(slew, want - this.delay))
    if (want - this.delay > 0.3) this.delay = want - 0.3
    const t = now - this.offset - this.delay
    while (s.length > 2 && s[1].t <= t) s.shift()
    const a = s[0]
    const b = s[1]
    const px = this.x
    const py = this.y
    const pz = this.z
    if (!b || t <= a.t) set(this, a, a, 0)
    else {
      // After a pause the old sample is ancient: move over the last bit only.
      const from = Math.max(a.t, b.t - 0.3)
      const span = Math.max(1e-3, b.t - from)
      const k = (t - from) / span
      // Past the end: glide on, slowing to a stop.
      const over = Math.max(0, t - b.t)
      set(this, a, b, k <= 1 ? Math.max(0, k) : 1 + (EXTRAPOLATE * (1 - Math.exp(-over / EXTRAPOLATE))) / span)
    }
    if (dt > 0) {
      const f = 1 - Math.exp(-14 * dt)
      this.vx += ((this.x - px) / dt - this.vx) * f
      this.vy += ((this.y - py) / dt - this.vy) * f
      this.vz += ((this.z - pz) / dt - this.vz) * f
    }
    return true
  }
}

function set(o, a, b, k) {
  o.x = a.x + (b.x - a.x) * k
  o.y = a.y + (b.y - a.y) * k
  o.z = a.z + (b.z - a.z) * k
  const d = Math.atan2(Math.sin(b.yaw - a.yaw), Math.cos(b.yaw - a.yaw))
  o.yaw = a.yaw + d * Math.min(1, k)
}
