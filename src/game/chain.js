// Chained runs: neighbours in the team are tied together. The server says who is linked to
// whom (PlayerState.link); this file draws the chains and tells the controller how far it may go.
import { BoxGeometry, Euler, InstancedMesh, Matrix4, MeshLambertMaterial, Quaternion, Vector3 } from 'three'
import { net } from '../net/net.js'
import { others } from '../net/remotePlayers.js'
import { player } from '../player/player.js'
import { CHAIN } from '../shared/run.js'
import { ST } from '../shared/rules.js'
import { withHallFog } from '../world/material.js'

const LINKS = 26 // per chain
const MAX = 5 // chains in a team of six
const A = new Vector3()
const B = new Vector3()
const P = new Vector3()
const D = new Vector3()
const Z = new Vector3(0, 0, 1)
const q = new Quaternion()
const t = new Quaternion()
const m = new Matrix4()
const one = new Vector3(1, 1, 1)
const none = new Matrix4().makeScale(0, 0, 0)
const quarter = new Quaternion().setFromEuler(new Euler(0, 0, Math.PI / 2))

export function createChains(scene) {
  const mesh = new InstancedMesh(new BoxGeometry(0.1, 0.045, 0.24), withHallFog(new MeshLambertMaterial({ color: '#8d8f92' })), LINKS * MAX)
  mesh.frustumCulled = false
  mesh.visible = false
  scene.add(mesh)

  // Where the chain is tied: the belt.
  const belt = (id, out) => {
    const o = id === net.id ? player.render : others.get(id)?.track
    return o ? out.set(o.x, o.y + 0.95, o.z) : null
  }
  return {
    update() {
      const players = net.room?.state?.players
      const mates = player.mates
      mates.length = 0
      if (!players) return void (mesh.visible = false)
      let n = 0
      for (const [id, p] of players) {
        if (!p.link) continue
        const other = id === net.id ? p.link : p.link === net.id ? id : ''
        if (other) {
          const o = others.get(other)
          if (o) mates.push({ id: other, x: o.track.x, y: o.track.y, z: o.track.z, hang: o.state === ST.hang || o.state === ST.rescuer, dangle: o.state === ST.dangle })
        }
        if (n >= MAX || !belt(id, A) || !belt(p.link, B)) continue
        const d = A.distanceTo(B)
        const sag = Math.max(0, CHAIN.length * 0.92 - d) * 0.34
        for (let i = 0; i < LINKS; i++) {
          const k = (i + 0.5) / LINKS
          P.lerpVectors(A, B, k)
          P.y -= Math.sin(k * Math.PI) * sag
          D.subVectors(B, A)
          D.y -= Math.cos(k * Math.PI) * Math.PI * sag
          q.setFromUnitVectors(Z, D.normalize())
          if (i % 2) q.multiply(t.copy(quarter))
          mesh.setMatrixAt(n * LINKS + i, m.compose(P, q, one))
        }
        n++
      }
      mesh.visible = n > 0
      if (!n) return
      for (let i = n * LINKS; i < MAX * LINKS; i++) mesh.setMatrixAt(i, none)
      mesh.instanceMatrix.needsUpdate = true
    },
  }
}
