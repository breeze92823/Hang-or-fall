// All monsters of the room: smooth positions from the server state, one MonsterView each.
import { quality } from '../core/quality.js'
import { net, onMessage } from '../net/net.js'
import { Track } from '../net/interp.js'
import { others } from '../net/remotePlayers.js'
import { player } from '../player/player.js'
import { S2C, dPos, dSpeed, dYaw } from '../shared/protocol.js'
import { MS } from '../shared/rules.js'
import { loadMonster } from './model.js'
import { MonsterView } from './monsterView.js'

export const monsters = [] // { view, track, state, area, target, x, y, z, distance }
let scene = null
let model = null
let latest = null

function sync(state) {
  latest = state
  if (!model || !state?.monsters) return
  const now = performance.now() / 1000
  state.monsters.forEach((s, i) => {
    let m = monsters[i]
    if (!m) {
      m = monsters[i] = { view: new MonsterView(model), track: new Track(), state: s.st, x: 0, y: 0, z: 0, distance: 999, since: 0 }
      scene.add(m.view.root)
      hooks.added?.(m, i)
    }
    m.area = s.area
    m.target = s.target
    if (m.state !== s.st) {
      hooks.state?.(m, s.st, m.state)
      m.state = s.st
      m.since = 0
    }
    m.reported = dSpeed(s.sp)
    if (state.t !== m.key) {
      m.key = state.t
      m.track.push(now, state.t, dPos(s.x), dPos(s.y), dPos(s.z), dYaw(s.yaw))
    }
  })
}
let hooks = {}

export async function installMonsters(sceneRef, h = {}) {
  scene = sceneRef
  hooks = h
  onMessage('joined', (room) => {
    room.onStateChange(sync)
    sync(room.state)
  })
  const clear = () => {
    for (const m of monsters.splice(0)) {
      m.view.root.removeFromParent()
      m.view.skeleton.dispose()
      hooks.removed?.(m)
    }
  }
  onMessage('left', clear)
  onMessage(S2C.stage, clear) // another hall, other monsters
  try {
    model = await loadMonster()
    if (latest) sync(latest)
  } catch (err) {
    console.error('[monster]', err)
  }
}

const pose = { x: 0, y: 0, z: 0, yaw: 0, state: 0, speed: 0, prey: null, distance: 0 }
export function updateMonsters(dt, camera) {
  const now = performance.now() / 1000
  for (const m of monsters) {
    if (!m.track.update(now, dt)) continue
    m.since += dt
    m.x = m.track.x
    m.y = m.track.y
    m.z = m.track.z
    const c = camera.position
    m.distance = Math.hypot(m.x - c.x, m.y - c.y, m.z - c.z)
    const seen = m.distance < quality.preset.view
    m.view.root.visible = seen
    if (!seen) continue
    pose.x = m.x
    pose.y = m.y
    pose.z = m.z
    pose.yaw = m.track.yaw
    pose.state = m.state
    pose.speed = m.state === MS.swing ? m.reported : Math.hypot(m.track.vx, m.track.vz)
    pose.distance = m.distance
    pose.prey = null
    if (m.target) pose.prey = m.target === net.id ? player.render : others.get(m.target)?.track ?? null
    m.view.update(dt, pose)
  }
}
// The nearest monster in the player's hall (for the fear effect and music).
export function nearestMonster(p) {
  let best = null
  for (const m of monsters) {
    const d = Math.hypot(m.x - p.x, (m.y - p.y) * 0.8, m.z - p.z)
    if (!best || d < best.d) best = { m, d }
  }
  return best
}
