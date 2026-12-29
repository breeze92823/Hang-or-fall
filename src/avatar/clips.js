// Bloxity emotes and walks: clips of degree offsets over the bind pose, one track per bone,
// keys [seconds, x, y, z]. Played straight onto the bones after the animator.
import { Euler, Quaternion } from 'three'
import * as bloxity from '../core/bloxity.js'

const RAD = Math.PI / 180
const e = new Euler()
const q = new Quaternion()
let catalogue = null

export function loadEmotes() {
  catalogue ??= fetch(`${bloxity.environment().apiUrl}/v1/avatar/emotes`)
    .then((r) => (r.ok ? r.json() : []))
    .then((d) => new Map((Array.isArray(d) ? d : d?.emotes ?? []).filter((x) => x?.id && x.clip?.tracks).map((x) => [x.id, x.clip])))
    .catch(() => {
      catalogue = null
      return new Map()
    })
  return catalogue
}

// Bind rotations of a rig's bones, taken before it is ever animated.
export function bindPose(nodes) {
  const out = {}
  for (const [name, n] of Object.entries(nodes ?? {})) if (n.isBone) out[name] = n.quaternion.clone()
  return out
}

const smooth = (s) => s * s * (3 - 2 * s)
function sample(keys, t, out) {
  if (t <= keys[0][0]) return copy(out, keys[0])
  const last = keys[keys.length - 1]
  if (t >= last[0]) return copy(out, last)
  let i = 1
  while (keys[i][0] < t) i++
  const a = keys[i - 1]
  const b = keys[i]
  const k = smooth((t - a[0]) / (b[0] - a[0] || 1))
  for (let c = 0; c < 3; c++) out[c] = a[c + 1] + (b[c + 1] - a[c + 1]) * k
  return out
}
const copy = (out, k) => { out[0] = k[1]; out[1] = k[2]; out[2] = k[3]; return out }
const v = [0, 0, 0]

// Blends the clip at `time` over the current pose. Returns false when a one-shot clip is over.
export function playClip(clip, bind, nodes, time, weight) {
  if (!clip?.tracks || !(clip.len > 0)) return false
  if (!clip.loop && time > clip.len) return false
  const t = clip.loop ? time % clip.len : Math.min(time, clip.len)
  for (const name in clip.tracks) {
    const bone = nodes[name]
    const rest = bind[name]
    const keys = clip.tracks[name]
    if (!bone || !rest || !keys?.length) continue
    sample(keys, t, v)
    q.copy(rest).multiply(Q.setFromEuler(e.set(v[0] * RAD, v[1] * RAD, v[2] * RAD, 'XYZ')))
    bone.quaternion.slerp(q, weight)
  }
  return true
}
const Q = new Quaternion()
