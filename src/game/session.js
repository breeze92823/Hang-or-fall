// The rules as the player experiences them: runs, clears, being caught, rescues, Push and
// Scare. The server decides all of it (server: HallRoom.ts); this file shows it.
import { BoxGeometry, Color, CylinderGeometry, Mesh, MeshLambertMaterial, Quaternion, Vector3 } from 'three'
import * as bloxity from '../core/bloxity.js'
import { clearInput, releaseLock } from '../core/input.js'
import * as cam from '../player/camera.js'
import * as control from '../player/player.js'
import { player } from '../player/player.js'
import { monsters } from '../monster/monsters.js'
import { others } from '../net/remotePlayers.js'
import { net, onMessage, send } from '../net/net.js'
import { HALL, inPit, layout, sectionAt } from '../shared/layout.js'
import { C2S, S2C, dPos } from '../shared/protocol.js'
import { ABILITIES, HANG, RESCUE, ST } from '../shared/rules.js'
import { ROOM } from '../shared/layout.js'
import { getRun, returnToHub } from '../hub/interface.js'
import { LIGHT } from '../shared/run.js'
import { loadStage, stageOf } from '../shared/stages.js'
import { finishFx, styleOf } from './style.js'
import { setRun, tune } from './tune.js'
import { withHallFog } from '../world/material.js'
import { CATCH_GAP } from '../config.js'
import { loadAround, loaded, netAt, onSectionReady, setGapRule, setStage, stage } from '../world/world.js'

export const run = { start: performance.now(), done: false, coins: 0, stats: {}, signedIn: false, dead: false, shield: 0, seen: false }

const ease = (k) => k * k * (3 - 2 * k)
const UP = new Vector3(0, 1, 0)
const A = new Vector3()
const B = new Vector3()

export function installSession({ scene, hud, fx, sound, view, pause, touch, tools, chains }) {
  // --- What the hub chose ------------------------------------------------------------------------
  // Loads another stage. A phone may lose its connection just then: try a few times, then start
  // the page afresh (the seat in the team stays, see hub/boot.js).
  let going = Promise.resolve()
  const goTo = (n) => (going = (async () => {
    for (let i = 0; ; i++) {
      try {
        return await setStage(n)
      } catch (err) {
        console.warn('[stage]', err)
        if (i >= 4) return void location.reload()
        await pause(700 * (i + 1))
      }
    }
  })())
  onMessage(S2C.stage, ({ n, floor: f }) => {
    floor = f ?? 0
    out = null
    endRescue()
    finished = null
    hud.closeWindow()
    hud.black(true)
    control.setScripted(ST.dead)
    clearInput()
    void goTo(n)
  })
  onMessage(S2C.run, async (r) => {
    setRun(r)
    run.hub = r.hub
    hud.setTeam(r.hub)
    tools.set(r.tools)
    const names = { chained: 'CHAINED', redlight: 'RED LIGHT GREEN LIGHT', hyper: 'HYPER' }
    if (names[r.mode]) hud.title(names[r.mode], { chained: 'Your team is chained together. Wait for each other.', redlight: 'Freeze when it turns red. It sees every move.', hyper: 'Everything is faster. You too.' }[r.mode])
    floor = r.floor ?? 0
    await goTo(r.stage)
    if (setGapRule(tune) || !loaded.get('tunnel0')) await loadAround(player.position.z, pause)
    control.teleport({ x: r.at[0], y: 0, z: r.at[1] }, Math.PI, { look: false })
  })
  onMessage('lost', () => {
    hud.note('Your party\'s room is gone. Back to the hub...')
    if (getRun()) setTimeout(returnToHub, 2600)
  })
  onMessage('replaced', () => {
    control.setScripted(ST.dead)
    hud.net('You are playing in another window. Reload to play here.')
  })
  // Who is in the team and how they are doing.
  const WORDS = { ok: '', safe: 'safe', hang: 'hanging', fallen: 'FALLEN', caught: 'caught', away: 'away', done: 'finished' }
  const doing = (p) => (p.away ? 'away' : p.done ? 'done' : p.st === ST.caught || p.st === ST.dead ? 'caught' : p.st === ST.hang || p.st === ST.rescuer || p.st === ST.dangle ? 'hang' : inPit(dPos(p.x), dPos(p.z)) && dPos(p.y) < -4 ? 'fallen' : 'safe')
  let teamIn = 0
  const partied = new Set()
  function updateTeam(dt) {
    if ((teamIn -= dt) > 0) return
    teamIn = 0.25
    const rows = []
    // Somebody just finished: their own little party.
    if (net.room?.state?.players) for (const [id, p] of net.room.state.players) {
      if (p.done && !partied.has(id)) { const at = posOf(id); if (at) finishFx(fx, p, at) }
      p.done ? partied.add(id) : partied.delete(id)
    }
    if (run.hub && net.room?.state?.players) for (const [id, p] of net.room.state.players) if (id !== net.id) { const state = doing(p); rows.push({ id, name: p.name, state, words: WORDS[state] }) }
    const go = net.room?.state?.go ?? 0
    if (go && !finished) rows.unshift({ id: 'go', name: `Moving on: ${go}s`, state: `go${go}`, words: 'hurry!' })
    hud.team(rows)
    out?.left(rows.filter((r) => r.state !== 'caught' && r.state !== 'away' && r.id !== 'go').length, go)
    if (finished) {
      const all = [...(net.room?.state?.players ?? [])].map(([, p]) => p).filter((p) => !p.away)
      const own = net.room?.state?.players?.get(net.id)
      finished.votes({ mine: own?.vote ?? 0, voted: all.filter((p) => p.vote).length, of: all.length, left: go })
    }
  }
  onMessage(S2C.spotted, () => {
    cam.addShake(hud.calm ? 0.3 : 0.9)
    sound.play('screech')
    hud.note(player.hooked > 0 ? 'It saw you move, but your hook holds.' : 'It saw you move!')
    control.loseGrip()
  })
  let light = 0
  function updateLight() {
    const now = net.room?.state?.light ?? 0
    if (now === light) return
    if (now === LIGHT.red) sound.play('red')
    else if (now === LIGHT.green && light) sound.play('green')
    light = now
    hud.setLight(now)
  }
  control.on('hooked', () => hud.note('The safety hook holds you.'))
  control.on('taut', () => { sound.play('chain'); hud.note('The chain is tight. Wait for your team.') })
  control.on('dangle', () => { sound.play('chain'); cam.addShake(0.5); hud.note('The chain caught you! Hold forward to climb up.') })
  let doorAsked = false
  function updateDoor() {
    const p = player.position
    const at = p.z > ROOM.depth - 1.3 && Math.abs(p.x) < ROOM.door.width / 2
    if (at && !doorAsked && !hud.windowOpen) hud.toHub('lobby', { onHub: returnToHub })
    doorAsked = at
  }

  // --- Runs ------------------------------------------------------------------------------------
  function newRun() {
    run.start = performance.now()
    run.done = run.seen = false
    for (const ctx of loaded.values()) ctx.setLine?.(false)
  }
  onSectionReady((ctx) => ctx.setLine?.(run.done))

  onMessage(S2C.profile, (p) => {
    run.coins = p.coins
    run.stats = p.stats
    run.signedIn = p.signedIn
    hud.setCoins(p.coins)
  })
  onMessage(S2C.coins, ({ total, lines }) => {
    run.coins = total
    hud.setCoins(total, lines)
    if (lines.some((l) => l.amount)) sound.ui('coin')
  })
  let finished = null // the open results window
  let floor = 0 // Endless Tower
  let out = null // waiting for the next floor after being caught
  onMessage(S2C.over, ({ floor: n, best, isBest }) => {
    out = null
    run.dead = true
    releaseLock()
    hud.over({ floor: n, best, isBest, onHub: returnToHub, onAgain: () => { sound.ui('click'); send(C2S.vote, { go: 'again' }) } })
  })
  onMessage(S2C.clear, (m) => {
    if (m.floor) {
      run.done = true
      sound.ui('spawn')
      return hud.title(`FLOOR ${m.floor} CLEARED!`, others.size ? 'Up to the next one when your team is done.' : 'Up to the next one!')
    }
    const q = stageOf(m.stage)
    run.done = true
    bloxity.setGameplay(false)
    if (!run.hub) return hud.title('CLEARED!', `${q.code} ${q.title}`)
    sound.ui('spawn')
    if (m.next) loadStage(m.next.n).catch(() => {}) // fetched while the results are read
    finished = hud.finished({
      ...m, info: q, nextInfo: m.next && stageOf(m.next.n), solo: others.size === 0,
      onHub: returnToHub,
      onVote: (go) => { sound.ui('click'); send(C2S.vote, { go }) },
    })
  })
  onMessage(S2C.notice, ({ text }) => hud.note(text))
  // A join in the middle of a session is a new run on the server.
  onMessage('joined', () => {
    newRun()
    rescue = null
    if (player.position.z < 0 && !run.dead) hud.note('Connected! Your run starts here.')
    if (player.position.z < 0 || run.dead) void spawn({ x: 0, y: 0, z: 14.5 })
  })
  onMessage('left', () => {
    endRescue()
    if (run.dead || player.state === ST.caught) void spawn({ x: 0, y: 0, z: 14.5 })
  })

  let spawning = false
  async function spawn(at, { facing = Math.PI, black = true } = {}) {
    if (black) hud.black(true)
    spawning = true
    run.dead = false
    window_?.hide(false)
    window_ = null
    cam.lookAt(null)
    control.setScripted(ST.dead)
    if (black) await pause(260)
    await going
    await loadAround(at.z, pause)
    control.teleport(at, facing)
    hud.closeWindow()
    hud.dead(false)
    hud.hit(false)
    hud.black(false)
    sound.set('muffled', false)
    spawning = false
  }

  onMessage(S2C.spawned, async (m) => {
    bloxity.hideDeathScreen()
    if (!m.revived) newRun()
    await spawn(m, { black: !m.revived })
    if (m.revived) {
      run.shield = m.shield
      hud.note('Nothing can hurt you for a moment. Run!')
      if (m.hang) {
        const hit = netAt(m.z)?.nearest(m.x, m.y + HANG.reach, m.z, 2, 2, 2)
        if (hit) control.hangAt(hit.pipe, hit.s)
      }
    }
    sound.ui('spawn')
  })
  onMessage(S2C.correct, ([x, y, z]) => {
    const at = { x: dPos(x), y: dPos(y), z: dPos(z) }
    const hit = player.state === ST.hang ? netAt(at.z)?.nearest(at.x, at.y + HANG.reach, at.z, 1.3, 1.3, 1.3) : null
    control.teleport(at, player.facing, { look: false })
    if (hit) control.hangAt(hit.pipe, hit.s)
    else if (at.y > 0.2 || (inPit(at.x, at.z) && at.y > HALL.floorY + 0.3)) control.resumeFall()
  })

  // --- Caught -----------------------------------------------------------------------------------------
  let catcher = null
  let caughtFor = 0
  let window_ = null
  onMessage(S2C.caught, ({ id, m }) => {
    const beast = monsters[m]
    if (id !== net.id) {
      const o = others.get(id)
      if (o) {
        sound.at('bite', o.track.x, o.track.y + 1, o.track.z)
        hud.note(`${o.name} was caught`)
      }
      return
    }
    endRescue()
    catcher = beast ?? null
    caughtFor = 0
    control.setScripted(ST.caught)
    clearInput()
    cam.addShake(1)
    hud.hit(true)
    sound.play('scream')
    sound.play('bite')
  })

  onMessage(S2C.dead, async ({ revive, tower }) => {
    if (run.dead) return
    if (tower) {
      // No second try here: watch the clock of the others.
      run.dead = true
      hud.dead(true)
      hud.black(true)
      sound.set('muffled', true)
      if (others.size) out = hud.out({ floor, onHub: returnToHub })
      return
    }
    run.dead = true
    hud.dead(true)
    hud.black(true)
    sound.set('muffled', true)
    releaseLock()
    const death = bloxity.openDeathScreen()
    const config = await bloxity.reviveConfig()
    const canRevive = revive && bloxity.canWatchAd() && config?.revive?.enabled !== false
    if (!run.dead) return
    const time = performance.now() - run.start
    const w = (window_ = hud.death({
      time,
      stage: stageOf(stage),
      revive: canRevive,
      onRespawn() {
        if (!death.respawn()) return
        sound.ui('click')
        if (!send(C2S.respawn)) void spawn({ x: 0, y: 0, z: 14.5 }).then(newRun)
      },
      async onRevive(button) {
        button.disabled = true
        w.hide(true)
        const r = await bloxity.watchRevive()
        if (r?.status === 'completed' && r.rewardToken && send(C2S.revive, { token: r.rewardToken })) return
        w.hide(false)
        button.disabled = false
        hud.note('No video right now. Try again later.')
      },
    }))
    death.onCountdown((n) => w.count(n))
  })
  onMessage(S2C.revive, ({ ok, reason }) => {
    if (ok) return
    window_?.hide(false)
    if (reason === 'limit') window_?.noRevive()
    hud.note(reason === 'banked' ? 'Revive saved for your next fall.' : 'The revive did not work.')
  })

  // --- Rescue ------------------------------------------------------------------------------------------------
  let rescue = null // { h, t, phase, time, total, from, to }
  const HEMP = new Color('#c79a55')
  const ropeMat = withHallFog(new MeshLambertMaterial({ color: '#c79a55' }))
  const rope = new Mesh(new CylinderGeometry(0.028, 0.028, 1, 6, 1).translate(0, 0.5, 0), ropeMat)
  const knot = new Mesh(new BoxGeometry(0.11, 0.09, 0.11), ropeMat)
  rope.visible = knot.visible = false
  rope.frustumCulled = knot.frustumCulled = false
  scene.add(rope, knot)

  const posOf = (id) => (id === net.id ? player.render : others.get(id)?.track)
  const viewOf = (id) => (id === net.id ? view : others.get(id)?.view)
  const nameOf = (id) => (id === net.id ? 'You' : others.get(id)?.name ?? 'Someone')

  onMessage(S2C.rescue, (m) => {
    const mine = m.h === net.id || m.t === net.id
    if (m.phase === 'start') {
      rescue = mine || !rescue || rescue.phase === 'over' ? { ...m, phase: 'start', clock: 0, total: m.time * RESCUE.gripPhase } : rescue
      if (m.h === net.id) control.setScripted(ST.rescuer)
      if (m.t === net.id) hud.note(`${nameOf(m.h)} is reaching for you. Stand still!`)
      const p = posOf(m.h)
      if (p) sound.at('rope', p.x, p.y, p.z)
    } else if (m.phase === 'grip') {
      if (rescue?.h === m.h) Object.assign(rescue, { phase: 'grip', clock: 0, total: m.time, from: m.from.map(dPos), to: m.to.map(dPos) })
      if (m.t === net.id) {
        control.setScripted(ST.rescued)
        sound.play('grab')
      }
    } else {
      if (m.phase === 'done') {
        if (m.t === net.id) {
          const [x, y, z] = m.to.map(dPos)
          const hit = netAt(z)?.nearest(x, y + HANG.reach, z, 1, 1, 1)
          control.place(x, y, z)
          if (hit) control.hangAt(hit.pipe, hit.s)
          else control.resumeFall()
          hud.note(`${nameOf(m.h)} saved you!`)
        } else if (m.h === net.id) {
          hud.note(`You saved ${nameOf(m.t)}!`)
        }
        const p = posOf(m.t)
        if (p) sound.at('grab', p.x, p.y + 2, p.z)
      } else if (mine) {
        if (m.t === net.id && player.state === ST.rescued) {
          if (m.to) control.place(...m.to.map(dPos))
          control.resumeFall()
        }
        if (m.reason !== 'caught') hud.note({ moved: 'Too far apart.', left: 'They are gone.', stopped: 'Rescue stopped.' }[m.reason] ?? 'Rescue stopped.')
      }
      if (rescue?.h === m.h) endRescue()
    }
  })
  function endRescue() {
    if (!rescue) return
    const h = viewOf(rescue.h)
    if (h) h.reachTo = null
    const t = viewOf(rescue.t)
    if (t) t.reachTo = null
    if (rescue.h === net.id && player.state === ST.rescuer) player.state = ST.hang
    rescue = null
    rope.visible = knot.visible = false
  }

  const reachH = new Vector3()
  const reachT = new Vector3()
  const q = new Quaternion()
  function updateRescue(dt) {
    if (!rescue) return
    rescue.clock += dt
    const h = posOf(rescue.h)
    const t = posOf(rescue.t)
    // Lost messages must not leave a rope hanging about.
    if (!h || !t || rescue.clock > rescue.total + 2.5) return endRescue()
    const k = Math.min(1, rescue.clock / rescue.total)
    if (rescue.t === net.id && rescue.phase === 'grip') {
      const e = ease(k)
      control.place(...rescue.from.map((v, i) => v + (rescue.to[i] - v) * e))
    }
    // The helper's free hand, low beside the body, and the hand reaching up from below. The pit
    // is deeper than any arm, so a knotted rope bridges the gap until the hands meet.
    A.set(t.x - h.x, 0, t.z - h.z)
    if (A.lengthSq() < 0.01) A.set(1, 0, 0)
    A.normalize()
    reachH.set(h.x + A.x * 0.38, h.y + 0.95, h.z + A.z * 0.38)
    const up = Math.min(reachH.y, t.y + 2.0)
    reachT.set(t.x - A.x * 0.12, up, t.z - A.z * 0.12)
    const end = rescue.phase === 'start' ? B.lerpVectors(reachH, reachT, ease(k)) : B.copy(reachT)
    const len = reachH.distanceTo(end)
    rope.visible = knot.visible = len > 0.12
    ropeMat.color.copy(styleOf(net.room?.state?.players?.get(rescue.h)).rope?.colors[0] ?? HEMP)
    if (rope.visible) {
      rope.position.copy(end)
      rope.scale.set(1, len, 1)
      rope.quaternion.copy(q.setFromUnitVectors(UP, A.subVectors(reachH, end).normalize()))
      knot.position.copy(end)
    }
    const vh = viewOf(rescue.h)
    const vt = viewOf(rescue.t)
    if (vh) vh.reachTo = reachH
    if (vt) vt.reachTo = rescue.phase === 'grip' || k > 0.6 ? reachT : null
  }

  // Someone who fell, close enough to help?
  function helpTarget() {
    if (player.state !== ST.hang || rescue) return null
    let best = null
    let bestD = RESCUE.range
    const p = player.render
    if (!inPit(p.x, p.z)) return null
    for (const [id, o] of others) {
      const t = o.track
      if (o.state !== ST.ground || o.p.away || t.y > -4) continue
      const d = Math.hypot(t.x - p.x, t.z - p.z)
      if (d < bestD) (best = { id, o }), (bestD = d)
    }
    return best
  }
  function help() {
    if (rescue?.h === net.id) return send(C2S.help, { target: '' })
    const t = helpTarget()
    if (t) send(C2S.help, { target: t.id })
  }

  // --- Push and Scare ---------------------------------------------------------------------------------------------
  function abilityTarget(ability) {
    const p = player.render
    if (!inPit(p.x, p.z) || run.dead) return null
    let best = null
    let bestD = ABILITIES[ability].range
    for (const [id, o] of others) {
      const t = o.track
      if (o.p.away || o.p.shield || o.state === ST.dead || o.state === ST.caught) continue
      if (ability === 'push' && o.state !== ST.hang) continue
      if (!inPit(t.x, t.z)) continue
      const d = Math.hypot(t.x - p.x, t.y - p.y, t.z - p.z)
      if (d < bestD) (best = id), (bestD = d)
    }
    return best
  }
  function ability(kind) {
    if (run.dead || hud.windowOpen) return
    if (!inPit(player.render.x, player.render.z)) return
    const target = abilityTarget(kind)
    if (target && run.coins >= ABILITIES[kind].price) return void send(C2S[kind], { target })
    hud.deny(kind)
    sound.ui('deny')
    hud.note(run.coins < ABILITIES[kind].price ? `${ABILITIES[kind].price} Coins needed` : 'Nobody close enough')
  }
  onMessage(S2C.used, ({ ability: a, ok, reason, wait, name }) => {
    if (a === 'help') return void (reason && hud.note(reason === 'far' ? 'Too far away.' : 'That did not work.'))
    if (ok) {
      hud.cooldown(a, wait)
      hud.note(a === 'push' ? `You pushed ${name}` : `You scared ${name}`)
      sound.play(a === 'push' ? 'whoosh' : 'whisper')
      return
    }
    if (reason === 'hooked') hud.note('They are clipped to the pipe.')
    if (reason === 'cooldown') hud.cooldown(a, wait)
    hud.deny(a)
    sound.ui('deny')
    const why = { immune: 'They are still shaken. Leave them be.', safe: 'Not in a safe place.', coins: 'Not enough Coins.', far: 'Too far away.' }[reason]
    if (why) hud.note(why)
  })
  onMessage(S2C.pushed, ({ by, t, from }) => {
    control.slipGrip(t, player.position.x - dPos(from[0]), player.position.z - dPos(from[2]))
    cam.addShake(0.6)
    sound.play('slip')
    hud.note(`${by} pushed you!`)
  })
  let scareFor = 0
  onMessage(S2C.scared, ({ by, t }) => {
    scareFor = t
    cam.addShake(hud.calm ? 0.2 : 0.8)
    sound.play('scream')
    hud.note(`${by} scared you!`)
  })
  onMessage(S2C.noise, ([x, z]) => {
    const at = { x: dPos(x), z: dPos(z) }
    // Own landings make their own dust.
    if (Math.hypot(at.x - player.position.x, at.z - player.position.z) < 1.5) return
    fx.dust(at.x, HALL.floorY, at.z, 1.2)
    sound.at('thud', at.x, HALL.floorY, at.z)
  })

  bloxity.onRespawnRequest(() => {
    if (run.dead) return
    if (!send(C2S.respawn)) void spawn({ x: 0, y: 0, z: 14.5 }).then(newRun)
  })

  // --- Every frame ---------------------------------------------------------------------------------------------------------
  let helping = false
  return {
    help,
    ability,
    newRun,
    get scare() { return scareFor },
    get rescue() { return rescue },
    update(dt) {
      const p = player.render
      hud.time(run.dead || run.done ? hudTime : (hudTime = performance.now() - run.start))
      run.shield = Math.max(0, run.shield - dt)
      scareFor = Math.max(0, scareFor - dt)
      const s = sectionAt(p.z)

      // First sight of a hall.
      if (s.kind === 'hall' && !spawning && player.state !== ST.dead && player.state !== ST.caught && !run.seen) {
        run.seen = true
        hud.title(floor ? `FLOOR ${floor}` : `${stageOf(stage).code}  ${s.title}`, floor ? `${s.title}. ${s.tip}` : s.tip)
      }
      // Checkpoint line: shown at once, paid by the server.
      if (!run.done && !spawning && p.z < layout.finish.line && player.state === ST.ground) {
        run.done = true
        loaded.get(layout.finish.id)?.setLine?.(true)
        sound.play('checkpoint')
      }
      hud.inHall(s.kind !== 'room')

      updateTeam(dt)
      updateRescue(dt)
      updateLight()
      updateDoor()
      tools.update(dt)
      chains.update()
      if (player.state === ST.caught && catcher) {
        // Dragged in front of the monster, face to face.
        caughtFor += dt
        // The eyes go where the face points; slower than it bites, so the bites come at you.
        const { face, faceDir } = catcher.view
        const k = 1 - Math.exp(-8 * dt)
        const q2 = player.position
        const eyes = cam.CAUGHT_EYE
        const ty = Math.max(HALL.floorY + 0.1, face.y + faceDir.y * CATCH_GAP - eyes)
        control.place(q2.x + (face.x + faceDir.x * CATCH_GAP - q2.x) * k, q2.y + (ty - q2.y) * k, q2.z + (face.z + faceDir.z * CATCH_GAP - q2.z) * k)
        cam.lookAt(face)
        cam.addShake(dt * 2.4)
        if (caughtFor > 1.25) hud.black(true)
      }

      // Prompts.
      const t = helpTarget()
      if (rescue?.h === net.id) hud.prompt('Hold on...', rescue.phase === 'start' ? (rescue.clock / rescue.total) * RESCUE.gripPhase : RESCUE.gripPhase + (rescue.clock / rescue.total) * (1 - RESCUE.gripPhase))
      else hud.prompt(t ? 'Help' : '')
      if (!!t !== helping) touch.setHelp((helping = !!t))
      hud.abilityState({ push: !!abilityTarget('push'), scare: !!abilityTarget('scare') })
      // Letting go ends a rescue.
      if (rescue?.h === net.id && dropPressed()) send(C2S.help, { target: '' })
    },
  }
  function dropPressed() {
    return control.takeDrop()
  }
}
let hudTime = 0
