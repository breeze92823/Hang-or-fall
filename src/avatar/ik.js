// Two-bone arm IK for the Bloxity rig: puts a hand on a world point. The rig's arm bones
// run along their own +Y; each is turned from where it points now to where it should,
// so the rig's twisted frames do not matter. Out-of-reach targets stretch the arm a bit.
import { Quaternion, Vector3 } from 'three'

const S = new Vector3()
const E = new Vector3()
const H = new Vector3()
const T = new Vector3()
const D = new Vector3()
const N = new Vector3()
const A = new Vector3()
const B = new Vector3()
const q = new Quaternion()
const pq = new Quaternion()
const bq = new Quaternion()
const t1 = new Vector3()
const t2 = new Vector3()

// World rotation from the matrix that is already up to date (three's getWorldQuaternion
// would walk up the whole tree again).
export const worldQuat = (o, out) => (o.matrixWorld.decompose(t1, out, t2), out)

function aim(bone, from, to) {
  // from/to: unit world directions.
  q.setFromUnitVectors(from, to)
  worldQuat(bone, bq)
  worldQuat(bone.parent, pq)
  bone.quaternion.copy(pq.invert().multiply(q.multiply(bq)))
  bone.updateMatrixWorld(true)
}

// arm = { upper, lower, leaf, base } bones; target = world point; bend = world direction the elbow prefers.
export function solveArm(arm, target, bend, weight = 1) {
  const { upper, lower, leaf } = arm
  if (!upper || !lower || !leaf) return
  upper.scale.y = arm.base
  upper.updateMatrixWorld(true)
  S.setFromMatrixPosition(upper.matrixWorld)
  E.setFromMatrixPosition(lower.matrixWorld)
  H.setFromMatrixPosition(leaf.matrixWorld)
  const a = S.distanceTo(E)
  const b = E.distanceTo(H)
  T.copy(target)
  if (weight < 1) T.lerpVectors(H, target, weight)
  D.subVectors(T, S)
  let d = D.length()
  if (d < 1e-3) return
  D.divideScalar(d)
  if (d > (a + b) * 0.995) {
    // Straight arm, stretched to reach.
    const k = Math.min(1.7, d / (a + b))
    aim(upper, A.subVectors(E, S).normalize(), D)
    E.setFromMatrixPosition(lower.matrixWorld)
    H.setFromMatrixPosition(leaf.matrixWorld)
    aim(lower, A.subVectors(H, E).normalize(), D)
    upper.scale.y = arm.base * k
    upper.updateMatrixWorld(true)
    return
  }
  d = Math.max(d, Math.abs(a - b) + 0.01)
  const cos = Math.max(-1, Math.min(1, (a * a + d * d - b * b) / (2 * a * d)))
  // Elbow: off the straight line toward `bend`.
  N.copy(bend).addScaledVector(D, -bend.dot(D))
  if (N.lengthSq() < 1e-5) N.set(0, -1, 0).addScaledVector(D, D.y)
  N.normalize()
  B.copy(S).addScaledVector(D, a * cos).addScaledVector(N, a * Math.sqrt(1 - cos * cos))
  aim(upper, A.subVectors(E, S).normalize(), B.sub(S).normalize())
  E.setFromMatrixPosition(lower.matrixWorld)
  H.setFromMatrixPosition(leaf.matrixWorld)
  aim(lower, A.subVectors(H, E).normalize(), B.subVectors(T, E).normalize())
}

export function armOf(root, side) {
  const n = root.nodes
  const upper = n[`Arm${side}1`]
  return { upper, lower: n[`Arm${side}2`], leaf: n[`Arm${side}2_leaf`], base: upper?.scale.y ?? 1 }
}
