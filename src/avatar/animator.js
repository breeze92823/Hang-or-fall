// Procedural locomotion animator, ported from Clean Leaves for Loot (itself from
// +1 Cut Grass Adventure's PlayerAnimator + LocomotionCycle). States idle / run /
// airborne / landing are blended through pose buffers; the walk and run are ONE
// cycle at two depths, its phase advancing with distance travelled so the feet
// stay planted at any speed. Writes only to bones and the avatar root's
// rotation / position.y (the player group owns world placement).
import { ANIM } from '../config.js'
import { PlayerRig, PoseBuffer } from './rig.js'

const TAU = Math.PI * 2
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v)
const lerp = (a, b, t) => a + (b - a) * t
const ease = (t) => t * t * (3 - 2 * t)
const smoothstep = (e0, e1, v) => ease(clamp((v - e0) / (e1 - e0 || 1), 0, 1))
const kneeCurve = (phase) => {
  const raw = Math.sin(phase - Math.PI / 2.6)
  return raw > 0 ? raw * raw : 0
}

const L = ANIM.locomotion
const POSED = new Set(['hang', 'ladder', 'rescuer', 'rescued', 'caught'])

export function makeAnimator(root) {
  if (!root) return null
  return new PlayerAnimator(root)
}

export function disposeAnimator(animator) {
  animator?.dispose()
}

class PlayerAnimator {
  constructor(root) {
    this.root = root
    this.rig = new PlayerRig(root)
    this.target = new PoseBuffer()
    this.from = new PoseBuffer()
    this.output = new PoseBuffer()
    this.scratch = new PoseBuffer()
    this.state = 'idle'
    this.stateTime = 0
    this.blendTime = 0
    this.blendDuration = 0
    this.phase = 0
    this.idleTime = 0
    this.airTime = 0
    this.bank = 0
    this.climb = 0
    this.emote = null // { clip, time } a Bloxity emote or walk (avatar/clips.js)
  }

  dispose() {
    this.rig.resetToBindPose()
    this.root.rotation.set(0, 0, 0)
    this.root.position.y = 0
  }

  // input: { grounded, speed, verticalVelocity, turn (-1..1) }
  update(dt, input) {
    if (!(dt > 0)) return
    this.stateTime += dt
    this.resolveState(dt, input)
    this.writePose(dt, input)
    this.blend(dt)
    this.rig.applyPose(this.output)
    this.applyVisual(dt, input)
  }

  resolveState(dt, input) {
    // Scripted poses: hanging, ladders, rescue, being caught.
    if (input.pose) {
      this.airTime = 0
      this.setState(input.pose, input.pose === 'ladder' ? ANIM.transitions.toLadder : ANIM.transitions.toHang)
      return
    }
    if (POSED.has(this.state)) {
      this.airTime = 1
      this.setState(input.grounded ? 'idle' : 'airborne', ANIM.transitions.toAirborne)
      return
    }
    if (!input.grounded) {
      // Ignore the few frames of a step down a ledge; only a real drop is airborne.
      this.airTime += dt
      if (this.airTime > ANIM.airborneDelay) this.setState('airborne', ANIM.transitions.toAirborne)
      return
    }
    this.airTime = 0
    if (this.state === 'airborne') {
      this.setState('landing', ANIM.transitions.toLanding)
      return
    }
    if (this.state === 'landing' && this.stateTime < ANIM.landing.duration) return
    this.setState(input.speed < L.idleSpeed ? 'idle' : 'run', ANIM.transitions.toLocomotion)
  }

  setState(next, duration) {
    if (next === this.state) return
    this.from.copyFrom(this.output)
    this.state = next
    this.stateTime = 0
    this.blendTime = 0
    this.blendDuration = duration
  }

  writePose(dt, input) {
    const t = this.target
    switch (this.state) {
      case 'idle': {
        // Ease the stride back to a neutral standing phase.
        const goal = this.phase > Math.PI ? TAU : 0
        this.phase += (goal - this.phase) * (1 - Math.exp(-8 * dt))
        if (this.phase >= TAU - 1e-4) this.phase = 0
        this.idleTime += dt
        const breath = Math.sin(this.idleTime * ANIM.idle.breathFrequency * TAU)
        t.applyDefinition(ANIM.idle.basePose)
        t.add('Spine1', breath * ANIM.idle.breathAmount)
        t.add('Neck1', -breath * ANIM.idle.breathAmount * 0.6)
        t.bobY = breath * ANIM.idle.breathBob
        break
      }
      case 'run': {
        const frequency = clamp(input.speed / L.strideDistance, L.minFrequency, L.maxFrequency)
        this.phase = (this.phase + frequency * TAU * dt) % TAU
        this.writeLocomotion(t, input.speed)
        break
      }
      case 'airborne': {
        const rising = clamp(input.verticalVelocity / ANIM.airborne.velocityReference, -1, 1)
        t.applyDefinition(ANIM.airborne.fall)
        this.scratch.applyDefinition(ANIM.airborne.rise)
        t.lerpBetween(t, this.scratch, clamp(0.5 + rising * 0.5, 0, 1))
        t.bobY = 0
        break
      }
      case 'hang': {
        // Legs trail the swing and kick a little with every grip.
        const k = Math.sin((input.travel ?? 0) * Math.PI * 1.6) * Math.min(1, input.speed / 2.5)
        const w = Math.sin(this.stateTime * 1.7) * 0.06
        const f = input.swayF ?? 0
        t.reset()
        t.set('LegL1', -0.16 + k * 0.34 + f * 0.7 + w)
        t.set('LegR1', 0.1 - k * 0.34 + f * 0.7 - w)
        t.set('LegL2', 0.42 + Math.max(0, k) * 0.45)
        t.set('LegR2', 0.3 + Math.max(0, -k) * 0.45)
        t.set('Spine1', f * 0.25, k * 0.16, 0)
        t.set('Neck1', -(input.pitch ?? 0) * 0.6 - 0.1, 0, 0)
        break
      }
      case 'rescuer': {
        // One hand on the pipe, folded down to reach.
        t.reset()
        t.set('LegL1', -0.9)
        t.set('LegR1', -0.6)
        t.set('LegL2', 1.3)
        t.set('LegR2', 1.1)
        t.set('Neck1', 0.7)
        break
      }
      case 'rescued': {
        const k = Math.sin(this.stateTime * 9)
        t.reset()
        t.set('LegL1', -0.2 + k * 0.4)
        t.set('LegR1', 0.1 - k * 0.4)
        t.set('LegL2', 0.7)
        t.set('LegR2', 0.6)
        t.set('Neck1', -0.6)
        break
      }
      case 'ladder': {
        const k = Math.sin((input.climb ?? 0) * 4.75)
        t.reset()
        t.set('ArmL1', -2.35 + k * 0.45, 0, 0.1)
        t.set('ArmR1', -2.35 - k * 0.45, 0, -0.1)
        t.set('ArmL2', -0.55 - k * 0.35)
        t.set('ArmR2', -0.55 + k * 0.35)
        t.set('LegL1', -0.62 - k * 0.42)
        t.set('LegR1', -0.62 + k * 0.42)
        t.set('LegL2', 1.0 + k * 0.4)
        t.set('LegR2', 1.0 - k * 0.4)
        break
      }
      case 'caught': {
        // Struggling in the monster's grip, then limp.
        const k = Math.max(0, 1 - this.stateTime / 1.5)
        const a = Math.sin(this.stateTime * 26) * k
        const b = Math.cos(this.stateTime * 21) * k
        t.reset()
        t.set('ArmL1', -1.4 * k + a * 0.7, 0, 0.6 + b * 0.4)
        t.set('ArmR1', -1.4 * k - a * 0.7, 0, -0.6 + b * 0.4)
        t.set('LegL1', -0.4 + b * 0.7)
        t.set('LegR1', -0.3 - b * 0.7)
        t.set('LegL2', 0.8)
        t.set('LegR2', 0.7)
        t.set('Spine1', a * 0.2, b * 0.2, 0)
        t.set('Neck1', 0.4 * (1 - k), 0, a * 0.3)
        break
      }
      case 'landing': {
        const depth = 1 - ease(clamp(this.stateTime / ANIM.landing.duration, 0, 1))
        t.applyDefinition(ANIM.landing.pose, depth)
        t.bobY = ANIM.landing.bobY * depth
        break
      }
    }
  }

  // One cycle at two depths (walk -> run), derived from actual speed.
  writeLocomotion(out, speed) {
    const run = smoothstep(L.walkSpeed, L.runSpeed, speed)
    const sprint = smoothstep(L.runSpeed, L.sprintSpeed, speed) * 0.4
    const depth = (d) => lerp(lerp(d.walk, d.run, run), d.sprint, sprint)
    const phase = this.phase
    const swing = Math.sin(phase)
    const opposite = -swing
    const hip = depth(L.hipSwing)
    const knee = depth(L.kneeBend)
    const arm = depth(L.armSwing)
    const elbow = depth(L.elbowBend)
    const twist = depth(L.torsoTwist)
    const lean = depth(L.torsoLean)
    const headTwist = depth(L.headCounterTwist)
    const roll = depth(L.torsoRoll)
    const bob = depth(L.bob)

    out.reset()
    // Thighs half a cycle apart; the stride is pushed back more than forward at speed.
    const back = 1 + sprint * 0.35
    out.set('LegL1', hip * (swing > 0 ? swing : swing * back))
    out.set('LegR1', hip * (opposite > 0 ? opposite : opposite * back))
    out.set('LegL2', knee * kneeCurve(phase))
    out.set('LegR2', knee * kneeCurve(phase + Math.PI))
    // Arms counter-swing against the leg on the same side.
    out.set('ArmL1', arm * opposite - sprint * 0.25, 0, sprint * 0.12)
    out.set('ArmR1', arm * swing - sprint * 0.25, 0, -sprint * 0.12)
    out.set('ArmL2', elbow + elbow * 0.35 * Math.max(0, opposite))
    out.set('ArmR2', elbow + elbow * 0.35 * Math.max(0, swing))
    // Torso leans in, twists with the stride and rolls on the footfall.
    out.set('Spine1', lean, twist * opposite, roll * Math.sin(phase * 2))
    out.set('Spine2', lean * 0.4, twist * 0.5 * opposite, 0)
    out.set('Neck1', -lean * 0.7, headTwist * swing, 0)
    out.bobY = -bob * Math.cos(phase * 2)
  }

  blend(dt) {
    if (this.blendDuration > 0) {
      this.blendTime += dt
      const t = clamp(this.blendTime / this.blendDuration, 0, 1)
      this.output.lerpBetween(this.from, this.target, ease(t))
      if (t >= 1) this.blendDuration = 0
    } else {
      this.output.copyFrom(this.target)
    }
  }

  applyVisual(dt, input) {
    const wantBank = this.state === 'run' ? -input.turn * L.bankAngle * 0.6 : 0
    this.bank += (wantBank - this.bank) * (1 - Math.exp(-L.bankRate * dt))
    this.root.rotation.set(0, 0, this.bank)
    this.root.position.y = this.output.bobY
  }
}
