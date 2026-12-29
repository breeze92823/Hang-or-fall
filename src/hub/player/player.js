// The local player in the hub: walking, running, jumping, collisions, and the camera behind them.
import { HALL, DOOR, CIRCLES, STALLS, collide, floorAt, padAt, SPAWN } from '../shared/layout.js'
import { WALK } from '../shared/config.js'

const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt))
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a))

export function createPlayer(hooks) {
  const p = { x: SPAWN.x, y: 0, z: SPAWN.z, vx: 0, vz: 0, vy: 0, yaw: Math.PI, speed: 0, grounded: true, coyote: 0, buffer: 0, stride: 0, air: 0, floor: 0 }
  return {
    p,
    place(x, y, z) { Object.assign(p, { x, y, z, vx: 0, vz: 0, vy: 0 }) },
    update(dt, input, camYaw, frozen) {
      const mx = frozen ? 0 : input.x
      const mz = frozen ? 0 : input.z
      const mag = Math.min(1, Math.hypot(mx, mz))
      const top = (input.run ? WALK.run : WALK.speed) * mag
      const s = Math.sin(camYaw)
      const c = Math.cos(camYaw)
      const wx = mag ? ((mx * c - mz * s) / mag) * top : 0
      const wz = mag ? ((-mx * s - mz * c) / mag) * top : 0
      const a = WALK.accel * (p.grounded ? 1 : 0.4) * dt
      const dx = wx - p.vx
      const dz = wz - p.vz
      const d = Math.hypot(dx, dz)
      const k = d > a ? a / d : 1
      p.vx += dx * k
      p.vz += dz * k
      if (mag > 0.05) p.yaw += wrap(Math.atan2(wx, wz) - p.yaw) * (1 - Math.exp(-13 * dt))
      p.buffer = input.jump && !frozen ? 0.14 : p.buffer - dt
      input.jump = false
      p.coyote = p.grounded ? 0.11 : p.coyote - dt
      if (p.buffer > 0 && p.coyote > 0) {
        p.vy = WALK.jump
        p.grounded = false
        p.buffer = p.coyote = 0
        hooks.jump()
      }
      // Small steps, so nobody slips through a counter on a slow frame.
      const n = Math.max(1, Math.ceil(dt / 0.02))
      const h = dt / n
      for (let i = 0; i < n; i++) {
        const x0 = p.x
        const z0 = p.z
        p.x += p.vx * h
        p.z += p.vz * h
        collide(p, WALK.radius, p.y)
        // Sliding along a wall is not running into it.
        if (h > 0) { p.rx = (p.x - x0) / h; p.rz = (p.z - z0) / h }
        p.floor = floorAt(p.x, p.z, p.y)
        if (p.grounded && p.y - p.floor > 0.32) p.grounded = false
        if (!p.grounded) {
          p.vy -= WALK.gravity * h
          p.y += p.vy * h
          if (p.y <= p.floor && p.vy <= 0) {
            const v = -p.vy
            p.y = p.floor
            p.vy = 0
            p.grounded = true
            hooks.land(v)
          }
        } else p.y = p.floor
      }
      p.speed = Math.hypot(p.rx ?? 0, p.rz ?? 0)
      if (p.grounded && p.speed > 1) {
        p.stride += p.speed * dt
        if (p.stride > 1.35 + p.speed * 0.09) { p.stride = 0; hooks.step(p.speed) }
      }
    },
  }
}

// Third person camera: follows softly, never leaves the hall or enters a column.
export function createCamera(camera) {
  const c = { yaw: 0, pitch: 0.16, zoom: 6.2, dist: 6.2, x: SPAWN.x, y: 1.6, z: SPAWN.z, shake: 0, t: 0, fov: 62, wide: 1, seat: 0, intro: 1 }
  const free = (x, y, z, room) => {
    if (y < 0.22 || y > HALL.h - 0.7) return false
    if (Math.abs(z) > HALL.hz - 0.75) return false
    if (Math.abs(x) > HALL.hx - 0.5) {
      if (room < 0 || y > DOOR.h - 0.3 || Math.abs(x) > HALL.hx + DOOR.depth - 0.35) return false
      if (padAt(x, z, -0.28) !== room) return false
    } else if (Math.abs(x) > HALL.hx - 1.25 && y > 5.2 && padAt(Math.sign(x) * (HALL.hx - 1), z) >= 0) return false // the screens
    for (const q of CIRCLES) if (y < q.h && Math.hypot(x - q.x, z - q.z) < q.r + 0.3) return false
    for (const s of STALLS) if (z > s.z - 1.5 && Math.abs(x - s.x) < s.hw + 0.4 && y < 4.8) return false
    return true
  }
  return {
    c,
    look(dx, dy, sens) {
      c.yaw -= dx * 0.0042 * sens
      c.pitch = Math.max(-0.62, Math.min(1.15, c.pitch + dy * 0.0036 * sens))
    },
    wheel(d) { c.zoom = Math.max(2.6, Math.min(9, c.zoom + d * 0.6)) },
    shake(k) { c.shake = Math.min(1, c.shake + k) },
    portrait(on) { c.wide = on ? 1.22 : 1 },
    // near: 0..1 how much to lean in (stalls). calm: no shake, no zoom moves.
    update(dt, p, near, calm, launch) {
      c.t += dt
      c.x = damp(c.x, p.x, 16, dt)
      c.z = damp(c.z, p.z, 16, dt)
      c.y = damp(c.y, p.y + 1.62, 11, dt)
      c.seat = damp(c.seat, calm ? 0 : near, 3.2, dt)
      c.intro = damp(c.intro, 0, 2.2, dt)
      const want = (c.zoom * (1 - c.seat * 0.22) + (calm ? 0 : c.intro * 3)) * (c.wide > 1 ? 1.12 : 1) * (1 - launch * 0.45)
      const cp = Math.cos(c.pitch)
      const dx = Math.sin(c.yaw) * cp
      const dy = Math.sin(c.pitch)
      const dz = Math.cos(c.yaw) * cp
      // Walk out from the head until something is in the way.
      const room = padAt(p.x, p.z)
      let far = 0.5
      const n = 18
      for (let i = 1; i <= n; i++) {
        const d = 0.5 + ((want - 0.5) * i) / n
        if (!free(c.x + dx * d, c.y + dy * d, c.z + dz * d, room)) break
        far = d
      }
      c.dist = far < c.dist ? damp(c.dist, far, 26, dt) : damp(c.dist, far, 5, dt)
      if (c.dist > far + 0.35) c.dist = far + 0.35
      c.shake = Math.max(0, c.shake - dt * 1.7)
      const k = calm ? 0 : c.shake * c.shake * 0.11
      camera.position.set(c.x + dx * c.dist + Math.sin(c.t * 47) * k, c.y + dy * c.dist + Math.sin(c.t * 39 + 1) * k, c.z + dz * c.dist)
      camera.rotation.set(-c.pitch, c.yaw, 0, 'YXZ')
      const fov = (62 - c.seat * 5 + launch * (calm ? 0 : 9)) * c.wide
      if (Math.abs(fov - c.fov) > 0.02) { c.fov = damp(c.fov, fov, 9, dt); camera.fov = c.fov; camera.updateProjectionMatrix() }
    },
  }
}
