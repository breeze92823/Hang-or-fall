// Rapier world: static colliders (added per world section) and the player's kinematic
// capsule (player/player.js). Ticks at a fixed rate; rendering interpolates by `alpha`.
import RAPIER from '@dimforge/rapier3d-compat'
import { PHYSICS } from '../config.js'

export { RAPIER }
export let world = null
export let alpha = 0 // 0..1 of the way from the last tick to the next one
const tickListeners = []
let accumulator = 0

export async function initPhysics() {
  await RAPIER.init()
  world = new RAPIER.World({ x: 0, y: 0, z: 0 })
  world.timestep = PHYSICS.fixedStep
  return world
}

// fn(dt) runs before every physics tick (the player controller moves here).
export const onTick = (fn) => tickListeners.push(fn)

export function stepPhysics(frameDt) {
  accumulator = Math.min(accumulator + frameDt, PHYSICS.fixedStep * PHYSICS.maxSubSteps)
  while (accumulator >= PHYSICS.fixedStep) {
    for (const fn of tickListeners) fn(PHYSICS.fixedStep)
    world.step()
    accumulator -= PHYSICS.fixedStep
  }
  alpha = accumulator / PHYSICS.fixedStep
}

export const removeCollider = (c) => world.removeCollider(c, false)
export const colliderCount = () => world?.colliders.len() ?? 0

// First static collider between two points, as a 0..1 fraction of the segment (1 = clear).
let ray = null
export function segmentClear(ax, ay, az, bx, by, bz) {
  if (!world) return 1
  const dx = bx - ax
  const dy = by - ay
  const dz = bz - az
  const len = Math.hypot(dx, dy, dz)
  if (len < 1e-4) return 1
  ray ??= new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 })
  ray.origin.x = ax
  ray.origin.y = ay
  ray.origin.z = az
  ray.dir.x = dx / len
  ray.dir.y = dy / len
  ray.dir.z = dz / len
  const hit = world.castRay(ray, len, true, RAPIER.QueryFilterFlags.EXCLUDE_KINEMATIC | RAPIER.QueryFilterFlags.EXCLUDE_SENSORS)
  return hit ? hit.timeOfImpact / len : 1
}
