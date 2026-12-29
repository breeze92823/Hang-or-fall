// One visible character (the local player or anyone else): the avatar model, its
// animator, the arm IK on pipes, and the swing of the whole body under the hands.
import { Group, Quaternion, Vector3 } from 'three'
import { HANG, ST } from '../shared/rules.js'
import { withHallFog } from '../world/material.js'
import { bindPose, playClip } from './clips.js'
import { armOf, solveArm } from './ik.js'
import { disposeAnimator, makeAnimator } from './animator.js'

const POSE = { [ST.hang]: 'hang', [ST.rescuer]: 'rescuer', [ST.rescued]: 'rescued', [ST.dangle]: 'rescued', [ST.ladder]: 'ladder', [ST.caught]: 'caught', [ST.dead]: 'caught' }
const MOUNTS = ['ArmL_Offset', 'ArmR_Offset', 'LegL_Offset', 'LegR_Offset', 'Neck_Offset']
const UP = new Vector3(0, 1, 0)
const tilt = new Quaternion()
const yawQ = new Quaternion()
const to = new Vector3()
const bend = new Vector3()
const target = new Vector3()

const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt))

export class CharacterView {
  constructor() {
    this.group = new Group()
    this.body = new Group() // tilts under the hands
    this.group.add(this.body)
    this.model = null
    this.animator = null
    this.travel = 0
    this.climb = 0
    this.first = false
    this.ikOn = false
    this.onModel = null
    this.walk = null // Bloxity walk clip, null = the game's own
    this.walkT = 0
    this.walkK = 0
    this.emote = null
    this.emoteT = 0
    this.reachTo = null // world point the free hand reaches for (rescue)
  }

  setModel(model) {
    // Every material in the world fades in the same fog, also those of Bloxity's own kit.
    model.traverse((o) => {
      for (const m of o.material ? [].concat(o.material) : []) if (!m.userData.hall) withHallFog(m)
    })
    this.bind = bindPose(model.nodes)
    if (this.model) {
      this.body.remove(this.model)
      disposeAnimator(this.animator)
    }
    this.model = model
    this.body.add(model)
    this.animator = makeAnimator(model)
    this.refresh()
    this.onModel?.(model)
  }

  playEmote(clip) {
    this.emote = clip ?? null
    this.emoteT = 0
  }

  // Call after the look or the proportions changed.
  refresh() {
    this.arms = [armOf(this.model, 'L'), armOf(this.model, 'R')]
    this.setFirst(this.first)
  }

  // First person: your own body is hidden (blocky legs would cover half the view when you look
  // down at the floor); avatar/fpArms.js draws the arms.
  setFirst(on) {
    this.first = on
    this.body.visible = !on
  }

  // s: { x, y, z (feet), yaw, state, grounded, speed, vy, sway{x,z}, hands [2 points] | null, climb, pitch }
  update(dt, s) {
    if (!this.model) return
    const pose = POSE[s.state] ?? null
    if (s.state === ST.hang) this.travel += s.speed * dt
    const g = this.group
    const b = this.body
    yawQ.setFromAxisAngle(UP, s.yaw)
    const hanging = pose === 'hang' || pose === 'rescuer'
    if (hanging && s.sway) {
      // Swing about the pipe: the body leans along the offset of its feet.
      to.set(-s.sway.x * 0.8, HANG.reach, -s.sway.z * 0.8).normalize()
      tilt.setFromUnitVectors(UP, to)
      g.position.set(s.x, s.y + HANG.reach, s.z)
      g.quaternion.copy(tilt).multiply(yawQ)
      const scale = this.model.scale.y / this.model.scale.x // the height proportion
      // Shoulders a fixed way under the pipe, whatever the body height.
      b.position.y = -(1.35 * scale + 0.63)
    } else {
      g.position.set(s.x, s.y, s.z)
      g.quaternion.copy(yawQ)
      b.position.y = 0
    }
    const swayF = s.sway ? s.sway.x * Math.sin(s.yaw) + s.sway.z * Math.cos(s.yaw) : 0
    this.animator.update(dt, { grounded: s.grounded, speed: s.speed, verticalVelocity: s.vy, turn: 0, pose, travel: this.travel, climb: s.climb, swayF, pitch: s.pitch, emote: s.emote })

    // Clips also turn the shoulder and hip mounts, which the animator never touches.
    for (const n of MOUNTS) if (this.bind[n]) this.model.nodes[n].quaternion.copy(this.bind[n])
    // Bloxity walk (only while walking on the ground) and emote (standing still).
    const walking = !pose && s.grounded && s.speed > 0.4 && s.speed < 7 && this.walk
    this.walkK = damp(this.walkK, walking ? 1 : 0, 9, dt)
    if (this.walk && this.walkK > 0.02) {
      this.walkT += (dt * s.speed) / 5.6
      playClip(this.walk, this.bind, this.model.nodes, this.walkT, this.walkK)
    }
    if (this.emote) {
      this.emoteT += dt
      const over = pose || s.speed > 0.6 || !s.grounded || !playClip(this.emote, this.bind, this.model.nodes, this.emoteT, Math.min(1, this.emoteT / 0.1))
      if (over) this.emote = null
    }

    const grip = hanging && s.hands
    if (!grip && !this.reachTo) {
      if (this.ikOn) {
        this.ikOn = false
        for (const a of this.arms) if (a.upper) a.upper.scale.y = a.base
      }
      return
    }
    this.ikOn = true
    g.updateMatrixWorld(true)
    // The left arm takes whichever grip is more to its left.
    const fx = Math.cos(s.yaw)
    const fz = -Math.sin(s.yaw)
    let L = 0
    if (grip) {
      const side = (h) => (h.x - s.x) * fx + (h.z - s.z) * fz
      L = side(s.hands[0]) >= side(s.hands[1]) - 0.02 ? 0 : 1
      if (this.lastL !== undefined && Math.abs(side(s.hands[0]) - side(s.hands[1])) < 0.12) L = this.lastL
      this.lastL = L
    }
    for (const i of [0, 1]) {
      const out = i ? -1 : 1
      bend.set(fx * out, -0.35, fz * out)
      if (this.reachTo && i === 1) target.copy(this.reachTo)
      else if (grip) {
        const h = s.hands[i === 0 ? L : 1 - L]
        // The palm sits on the pipe's side, a little under its middle.
        target.set(h.x + fx * out * 0.07, h.y - 0.07, h.z + fz * out * 0.07)
      } else continue
      solveArm(this.arms[i], target, bend)
    }
  }

  dispose() {
    disposeAnimator(this.animator)
    this.group.removeFromParent()
  }
}
