// Puts the whole hall together and keeps it alive. dispose() frees everything.
import { Color, DirectionalLight, HemisphereLight, Scene } from 'three'
import { clearKit } from './kit.js'
import { buildHall } from './hall.js'
import { buildPads } from './pads.js'
import { buildBoards } from './boards.js'
import { HubMonster } from './monster.js'
import { Fx } from './fx.js'

export async function createWorld(quality, step = async () => {}) {
  const scene = new Scene()
  scene.background = new Color('#2a2a20')
  const free = new Set()
  const own = (x) => { free.add(x); return x }
  // For characters and the monster only; the hall's own light is baked.
  scene.add(new HemisphereLight('#fffaf0', '#b5ad8c', 2.5))
  const sun = new DirectionalLight('#fff4dc', 1.35)
  sun.position.set(0.35, 1, -0.55)
  scene.add(sun)
  const hall = buildHall(quality)
  scene.add(hall.group)
  await step(0.55)
  const pads = buildPads(scene, own, quality)
  await step(0.65)
  const boards = buildBoards(scene, own, quality)
  await step(0.72)
  const monster = new HubMonster(scene, own, quality)
  const fx = new Fx(scene, quality)
  let flicker = 0
  let next = 5
  return {
    scene, hall, pads, boards, monster, fx,
    startle() { flicker = 0.9 },
    // Lamps near the monster stutter now and then.
    update(dt, time, calm) {
      next -= dt
      if (next < 0) { next = 6 + Math.random() * 9; flicker = Math.max(flicker, 0.45) }
      flicker = Math.max(0, flicker - dt)
      const off = flicker > 0 && !calm ? (Math.sin(time * 61) * Math.sin(time * 23) > 0.1 ? 0.45 : 1) : 1
      hall.flickerMat.color.setScalar(off)
      boards.update(time)
      fx.update(dt, time)
    },
    dispose() {
      monster.dispose()
      fx.dispose()
      pads.dispose()
      boards.dispose()
      hall.dispose()
      for (const x of free) x.dispose?.()
      scene.clear()
      clearKit()
    },
  }
}
