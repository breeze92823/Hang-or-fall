// Dresses any character from the look its player shared: { equipped, proportions, key }.
// Bloxity's own character kit is used when it is switched on; otherwise the parts are
// loaded one by one (avatar/loader.js). Loads are queued so ten players joining at once
// do not stall a phone.
import { SkinnedMesh } from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import * as bloxity from '../core/bloxity.js'
import { loadBaseCharacter } from './character.js'
import { applyProportions, attachEquippedAccessories, loadCustomCharacter } from './loader.js'

let queue = Promise.resolve()
const parse = (json) => {
  if (!json) return null
  try {
    const o = JSON.parse(json)
    return o && typeof o === 'object' ? o : null
  } catch {
    return null
  }
}

// The six body meshes share one skeleton and one material: draw them as one. Remote players only.
export function mergeBody(model) {
  const parts = []
  model.traverse((o) => { if (o.isSkinnedMesh && o.visible) parts.push(o) })
  if (parts.length < 2 || parts.some((p) => p.material !== parts[0].material || p.skeleton.bones.length !== parts[0].skeleton.bones.length)) return
  const keep = ['position', 'normal', 'uv', 'skinIndex', 'skinWeight']
  const geos = parts.map((p) => {
    const g = p.geometry.index ? p.geometry.toNonIndexed() : p.geometry.clone()
    for (const n of Object.keys(g.attributes)) if (!keep.includes(n)) g.deleteAttribute(n)
    g.morphAttributes = {}
    return g
  })
  let merged = null
  try {
    merged = mergeGeometries(geos)
  } catch {
    // Attribute layouts differ: leave the parts as they are.
  }
  geos.forEach((g) => g.dispose())
  if (!merged) return
  const mesh = new SkinnedMesh(merged, parts[0].material)
  mesh.name = 'body'
  mesh.frustumCulled = false
  mesh.bind(parts[0].skeleton, parts[0].bindMatrix)
  parts[0].parent.add(mesh)
  for (const p of parts) p.removeFromParent()
  mesh.userData.owned = true
}

export function loadLook(view, json) {
  let alive = true
  let handle = null
  const job = async () => {
    if (!alive) return
    const look = parse(json)
    const model = await loadBaseCharacter()
    if (!alive) return
    // Right size at once; clothes follow as they load.
    if (!look?.key) applyProportions(model, look?.proportions)
    if (!view.model) view.setModel(model)
    if (look?.key) {
      handle = await bloxity.dressCharacter(model, look.key)
      if (handle && alive) return view.setModel(model)
    }
    const custom = look?.equipped ? await loadCustomCharacter(look.equipped) : null
    if (!alive) return
    const body = custom ?? model
    if (look?.equipped) await attachEquippedAccessories(body, look.equipped, { skinTextureUrl: bloxity.getSkinTextureUrlFor(look.equipped), custom: !!custom })
    if (!alive) return
    if (!custom) applyProportions(body, look?.proportions)
    mergeBody(body)
    view.setModel(body)
  }
  queue = queue.then(job).catch((err) => console.warn('[look] failed', err))
  return {
    equipped: parse(json)?.equipped,
    dispose() {
      alive = false
      handle?.dispose?.()
    },
  }
}
