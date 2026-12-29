// The dangers of the later worlds as the player feels them: rust that breaks, steam, ice, water and
// moving pipes. Runs on the server's clock (shared/hazards.js); the server makes sure of every fall.
import * as cam from '../player/camera.js'
import * as control from '../player/player.js'
import { player } from '../player/player.js'
import { onMessage } from '../net/net.js'
import { ICE, RUST, STEAM, hazardTime, shuttleAt, steamPhase } from '../shared/hazards.js'
import { S2C } from '../shared/protocol.js'
import { ST } from '../shared/rules.js'
import { layout } from '../shared/layout.js'
import { loaded, netAt } from '../world/world.js'
import { tune } from './tune.js'

export function installHazards({ hud, sound, fx, run }) {
  let offset = Date.now() - performance.now() // server clock minus ours
  let manual = null // tests set the time themselves
  const broken = new Map() // pipe id -> performance.now() when it is back
  let still = 0
  let creak = 0
  let hiss = 0
  let told = ''
  const say = (why, words) => { if (told !== why) hud.note(words); told = why }
  const time = () => manual ?? hazardTime(performance.now() + offset, tune.pace)
  const sync = (m) => { if (Number.isFinite(m.now)) offset = m.now - performance.now() }
  const hall = () => loaded.get('hall')

  function crash(id, back) {
    broken.set(id, performance.now() + back * 1000)
    const ctx = hall()
    const p = ctx?.net?.pipes[id]
    if (!p) return
    p.off = true
    ctx.hazards?.breakPipe(id)
    const at = ctx.net.pointAt(p, p.len / 2)
    sound.at('crack', at.x, at.y, at.z)
    fx.flakes(at.x, at.y, at.z, 14)
    if (player.pipe === p && player.hooked <= 0) {
      control.loseGrip()
      cam.addShake(0.7)
      say('rust', 'The rusty pipe broke! Keep moving on the red ones.')
    }
  }
  onMessage(S2C.run, (m) => {
    sync(m)
    broken.clear()
    for (const [id, left] of m.broken ?? []) broken.set(id, performance.now() + left * 1000)
  })
  onMessage(S2C.stage, (m) => { sync(m); broken.clear(); told = '' })
  onMessage(S2C.pipe, ({ id, back }) => crash(id, back))
  onMessage(S2C.slip, ({ why }) => slip(why))
  function slip(why) {
    if (player.state !== ST.hang) return
    control.loseGrip()
    cam.addShake(0.6)
    sound.play('slip')
    say(why, { steam: 'Burnt! Pass the vent when the steam stops.', ice: 'Your hands slipped off the ice. Keep moving!', rust: 'That pipe is gone.' }[why] ?? 'You lost your grip.')
  }

  return {
    crash, time,
    set manual(t) { manual = t },
    // Before the physics: puts the moving pipes in place and carries the hands along.
    before() {
      const net = hall()?.net
      if (!net?.movers.length) return
      const p = player.pipe
      const x = p?.mover ? p.A.x : 0
      const z = p?.mover ? p.A.z : 0
      net.move(time())
      if (p?.mover && player.state === ST.hang) for (const list of [player.hands.from, player.hands.to, player.hands.grip]) for (const v of list) { v.x += p.A.x - x; v.z += p.A.z - z }
    },
    after(dt, clock) {
      const ctx = hall()
      if (!ctx?.ready || !ctx.net) return
      const now = performance.now()
      for (const [id, back] of broken) {
        const p = ctx.net.pipes[id]
        if (now < back) { if (!p.off) { p.off = true; ctx.hazards?.breakPipe(id) } continue }
        broken.delete(id)
        p.off = false
        ctx.hazards?.mend(id)
      }
      const t = time()
      const p = player.state === ST.hang ? player.pipe : null
      const safe = player.hooked > 0 || run.shield > 0
      if (p) {
        if (p.off && !safe) slip('rust')
        const jet = p.steam
        if (jet && !safe && Math.abs(player.s - jet[1]) < STEAM.reach && steamPhase(jet, t) === 2) slip('steam')
        // Ice: the longer you hang still, the more the hands slide.
        still = p.ice && !safe && Math.abs(player.along) < ICE.slow ? still + dt * tune.pace : 0
        if (still > ICE.hold * 0.45 && (creak -= dt) < 0) { creak = 0.45; sound.play('frost'); cam.addShake(0.12) }
        if (still > ICE.hold) { still = 0; slip('ice') }
        if (p.rust && !p.off && (creak -= dt) < 0) { creak = 0.5; sound.play('creak'); cam.addShake(0.1) }
      } else still = 0
      // The nearest vent is heard before it can be seen.
      if ((hiss -= dt) < 0) {
        hiss = 0.35
        for (const j of ctx.hazards?.jets ?? []) if (steamPhase(j.spec, t) === 2 && !j.heard && Math.hypot(j.x - player.position.x, j.z - player.position.z) < 24) { sound.at('hiss', j.x, j.y, j.z); j.heard = true } else if (steamPhase(j.spec, t) === 0) j.heard = false
      }
      ctx.hazards?.update(dt, clock, (spec) => steamPhase(spec, t), p?.rust ? p.id : -1)
    },
    // For the autopilot.
    get maze() { return layout.maze },
    shuttleAt, steamPhase, netAt, RUST,
  }
}
