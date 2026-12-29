// Dresses the Bloxity rig with a player's look: skin, body parts, every accessory slot,
// body proportions, or a whole custom character. Anything that fails to load is skipped;
// nothing here throws outward. Files are cached, so ten players in the same hat load it once.
import { Color, FrontSide, Group, Matrix4, Mesh, MeshLambertMaterial, NearestFilter, NearestMipmapLinearFilter, Quaternion, SRGBColorSpace, TextureLoader, Vector3 } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { clone as cloneSkeleton } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { PLAYER_DIMS, PROPORTIONS, RIG, RIG_HEIGHT, clamp } from '../config.js'
import * as bloxity from '../core/bloxity.js'
import { withHallFog } from '../world/material.js'
import { PART_SLOTS, assetUrl, composedSkinUrl, describeItem, isEquipped, itemSlots, itemUrls, partUrl, plainSkinUrl } from './cdn.js'

const gltf = new GLTFLoader()
const obj = new OBJLoader()
const images = new TextureLoader()
const cache = new Map()
const once = (key, load) => {
  if (!cache.has(key)) cache.set(key, load().catch((err) => { cache.delete(key); throw err }))
  return cache.get(key)
}

// Skins and item textures are pixel art.
function pixelArt(t, flipY) {
  t.flipY = flipY
  t.colorSpace = SRGBColorSpace
  t.magFilter = NearestFilter
  t.minFilter = NearestMipmapLinearFilter
  return t
}
const skinTexture = (url) => once(`skin:${url}`, async () => pixelArt(await images.loadAsync(url), false))
const itemTexture = (url) => once(`item:${url}`, async () => pixelArt(await images.loadAsync(url), true))
const itemMesh = (url) => once(`obj:${url}`, async () => {
  const root = await obj.loadAsync(url)
  const geos = []
  root.traverse((o) => {
    if (!o.isMesh) return
    const g = o.geometry
    if (!g.attributes.normal) g.computeVertexNormals()
    for (const n of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(n)) g.deleteAttribute(n)
    geos.push(g)
  })
  return (geos.length > 1 ? mergeGeometries(geos) : geos[0]) ?? null
})
const model = (url) => once(`glb:${url}`, () => gltf.loadAsync(url))

const toon = (opts) => withHallFog(new MeshLambertMaterial({ side: FrontSide, ...opts }))

// Clones share their file's material; give this character its own set before painting it.
export function ownMaterials(root) {
  const own = new Map()
  root.traverse((o) => {
    if (!o.isMesh && !o.isSkinnedMesh) return
    const src = Array.isArray(o.material) ? o.material[0] : o.material
    if (!own.has(src)) own.set(src, toon({ map: src.map ?? null, color: src.color?.clone() ?? new Color('#fff'), transparent: !!src.transparent, alphaTest: src.alphaTest || 0, side: src.side ?? FrontSide }))
    o.material = own.get(src)
  })
}

async function applySkin(root, equipped, told) {
  const item = isEquipped(equipped.skinId) ? await describeItem(equipped.skinId) : null
  for (const url of [told || composedSkinUrl(equipped), assetUrl(item?.assetPaths?.texture) || plainSkinUrl(equipped.skinId)]) {
    if (!url) continue
    try {
      const map = await skinTexture(url)
      root.traverse((o) => {
        if (!o.isSkinnedMesh) return
        o.material.map = map
        o.material.needsUpdate = true
      })
      return
    } catch {
      // Try the next one; at worst the rig keeps its own skin.
    }
  }
}

// Swaps one body mesh, keeping the skeleton. The part's bone order is mapped by name.
async function applyPart(root, slot, id) {
  const target = root.nodes[slot.replaces]
  if (!target?.isSkinnedMesh) return
  const item = await describeItem(id)
  let file
  try {
    file = await model(assetUrl(item?.assetPaths?.[slot.side ? `mesh${slot.side}` : 'mesh']) || partUrl(slot, id))
  } catch {
    return
  }
  let skinned = null
  let plain = null
  file.scene.traverse((o) => {
    if (o.isSkinnedMesh) skinned ??= o
    else if (o.isMesh) plain ??= o
  })
  if (!skinned) {
    if (plain) target.geometry = plain.geometry
    return
  }
  const g = skinned.geometry.clone()
  const order = new Map(target.skeleton.bones.map((b, i) => [b.name, i]))
  const map = skinned.skeleton.bones.map((b, i) => order.get(b.name) ?? i)
  const index = g.getAttribute('skinIndex')
  for (let i = 0; i < index.array.length; i++) index.array[i] = map[index.array[i]] ?? index.array[i]
  target.geometry = g
}

// Rest pose of every bone in model space, taken before any animation or proportions.
function restOf(root) {
  root.updateMatrixWorld(true)
  const inv = root.matrixWorld.clone().invert()
  const out = {}
  root.traverse((o) => { if (o.isBone) out[o.name] = inv.clone().multiply(o.matrixWorld) })
  return out
}
let playerRest = null
export const rememberRest = (root) => { playerRest ??= restOf(root) }

async function applyItem(root, slot, id, character) {
  const item = await describeItem(id)
  const urls = itemUrls(slot, id)
  let geometry
  try {
    geometry = await itemMesh(assetUrl(item?.assetPaths?.mesh) || urls.mesh)
  } catch {
    return
  }
  if (!geometry) return
  let map = null
  try {
    map = await itemTexture(assetUrl(item?.assetPaths?.texture) || urls.texture)
  } catch {
    // Untextured still reads better than missing.
  }
  const material = toon(map ? { map, alphaTest: 0.4 } : { color: '#cccccc' })
  for (const [name, mirror] of [[slot.bone, false], [slot.mirrorBone, true]]) {
    const bone = name && root.nodes[name]
    if (!bone) continue
    const place = new Matrix4().makeTranslation(...slot.origin)
    if (mirror && !slot.mirroredFile) place.premultiply(new Matrix4().makeScale(-1, 1, 1))
    const local = new Matrix4()
    const rest = playerRest?.[name]
    if (character) {
      // Fitted to the custom character's own body.
      const fit = /^(Neck1|Spine1|Spine2)$/.test(name) ? bloxity.accessoryMatrix(character, name) : null
      if (fit) local.fromArray(fit).multiply(place)
      else {
        const k = character.rig?.anchors?.[name] ?? 1
        const s = Array.isArray(k) ? k : [k, k, k]
        local.makeScale(...s).multiply(rest.clone().invert()).multiply(place)
      }
    } else if (rest) local.copy(rest).invert().multiply(place)
    const mesh = new Mesh(geometry, material)
    if (mirror) material.side = 2
    const holder = new Group()
    holder.matrixAutoUpdate = false
    holder.matrix.copy(local)
    holder.userData.accessory = { bone, local, noScale: slot.inheritScale === false }
    holder.add(mesh)
    bone.add(holder)
  }
}

// A hat can insist on a certain head because it is modelled round it.
async function withForcedHead(e) {
  for (const key of ['hatId', 'hairId', 'maskId']) {
    if (!isEquipped(e[key])) continue
    const head = (await describeItem(e[key]))?.forceHeadId
    if (head != null) return { ...e, headId: head }
  }
  return e
}

// `equipped` = SDK.avatar.getEquipped() (or another player's copy of it).
export async function attachEquippedAccessories(root, equipped, { skinTextureUrl = null, custom = false } = {}) {
  if (!root || !equipped) return
  try {
    const items = itemSlots().filter((s) => isEquipped(equipped[s.field]))
    if (!custom) {
      equipped = await withForcedHead(equipped)
      await applySkin(root, equipped, skinTextureUrl)
      await Promise.all(PART_SLOTS.filter((s) => isEquipped(equipped[s.key])).map((s) => applyPart(root, s, equipped[s.key])))
    }
    await Promise.all(items.map((s) => applyItem(root, s, equipped[s.field], custom ? root.character : null)))
  } catch (err) {
    console.warn('[avatar] dressing failed', err)
  }
}

// A player's own uploaded character replaces the whole body. Null = draw the normal avatar.
export async function loadCustomCharacter(equipped) {
  if (!isEquipped(equipped?.characterId)) return null
  try {
    const c = await bloxity.getCharacterFor(equipped)
    if (!c?.glbUrl) return null
    const root = cloneSkeleton((await model(c.glbUrl)).scene)
    ownMaterials(root)
    return finishRig(root, c)
  } catch {
    return null
  }
}

// Shared last step for every rig: node lookup, size, no per-mesh culling (they are animated).
export function finishRig(root, character = null) {
  root.name = 'character'
  root.nodes = {}
  root.traverse((o) => {
    if (o.name) root.nodes[o.name] = o
    if (o.isSkinnedMesh) o.frustumCulled = false
  })
  root.character = character
  root.scale.setScalar(PLAYER_DIMS.height / RIG_HEIGHT)
  return root
}

const prop = (p, key) => {
  const spec = PROPORTIONS[key]
  const raw = Number(p?.[key])
  return clamp(Number.isFinite(raw) ? raw : spec.def, spec.min, spec.max)
}

// Body sliders. Safe to call again and again; null resets to the defaults.
export function applyProportions(root, proportions) {
  if (!root || root.character) return
  const n = root.nodes ?? {}
  const p = {}
  for (const key of Object.keys(PROPORTIONS)) p[key] = prop(proportions, key)
  if (n.ArmL_Offset) n.ArmL_Offset.position.x = RIG.armOffsetX * p.shoulderWidth
  if (n.ArmR_Offset) n.ArmR_Offset.position.x = -RIG.armOffsetX * p.shoulderWidth
  if (n.ArmL1) n.ArmL1.scale.y = p.armLength
  if (n.ArmR1) n.ArmR1.scale.y = p.armLength
  if (n.LegL_Offset) n.LegL_Offset.position.x = RIG.legOffsetX * p.legOffsetX
  if (n.LegR_Offset) n.LegR_Offset.position.x = -RIG.legOffsetX * p.legOffsetX
  if (n.Spine1) n.Spine1.scale.x = p.torsoScaleX
  if (n.Neck_Offset) n.Neck_Offset.position.y = RIG.neckOffsetY * p.neckHeight
  if (n.Neck1) n.Neck1.scale.setScalar(p.headScale)
  const unit = PLAYER_DIMS.height / RIG_HEIGHT
  root.scale.set(unit, unit * p.height, unit)
  // Gloves and shoes keep their size on stretched limbs.
  root.updateMatrixWorld(true)
  const inv = root.matrixWorld.clone().invert()
  root.traverse((o) => {
    const a = o.userData.accessory
    if (!a?.noScale) return
    const rel = inv.clone().multiply(a.bone.matrixWorld)
    rel.decompose(P, Q, S)
    o.matrix.copy(rel).invert().multiply(new Matrix4().compose(P, Q, ONE)).multiply(a.local)
  })
}
const P = new Vector3()
const Q = new Quaternion()
const S = new Vector3()
const ONE = new Vector3(1, 1, 1)
