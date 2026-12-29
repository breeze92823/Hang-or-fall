// Bloxity avatar assets: which ids count as worn, and where their files are.
import { accessorySlots, accessoryUrls, environment } from '../core/bloxity.js'

const base = () => `${environment().staticUrl}/avatars`

// The SDK's "nothing equipped" values, collapsed into one check.
export const isEquipped = (id) => id != null && !['-1', '', 'undefined', 'null'].includes(String(id))

// Body parts replace the geometry of the rig's own mesh.
export const PART_SLOTS = [
  { key: 'headId', type: 'head', replaces: 'default_head' },
  { key: 'torsoId', type: 'torso', replaces: 'default_torso' },
  { key: 'armLId', type: 'arms', side: 'L', replaces: 'default_arm_L' },
  { key: 'armRId', type: 'arms', side: 'R', replaces: 'default_arm_R' },
  { key: 'legLId', type: 'legs', side: 'L', replaces: 'default_leg_L' },
  { key: 'legRId', type: 'legs', side: 'R', replaces: 'default_leg_R' },
]

// Items hang on a bone. `origin` is in the space of the resting model (player.glb units);
// `mirrorBone` gets a mirrored copy; `inheritScale: false` ignores the bone's scale.
const HAT = { field: 'hatId', bone: 'Neck1', origin: [0, 5.6, 0], inheritScale: true, dir: 'hats' }
const BACK = { field: 'backId', bone: 'Spine2', origin: [0, 4.2, 0], inheritScale: true, dir: 'back' }
const DEFAULT_SLOTS = [
  { field: 'hairId', bone: 'Neck1', origin: [0, 5.6, 0], inheritScale: true, dir: 'hats' },
  { field: 'maskId', bone: 'Neck1', origin: [0, 5.6, 0], inheritScale: true, dir: 'hats' },
  { field: 'neckId', bone: 'Spine2', origin: [0, 4.8, 0], inheritScale: true, dir: 'neck' },
  { field: 'chestId', bone: 'Spine2', origin: [0, 3.6, 0], inheritScale: true, dir: 'chest' },
  { field: 'waistId', bone: 'Spine1', origin: [0, 2.4, 0], inheritScale: true, dir: 'waist' },
  { field: 'handId', bone: 'ArmL2_leaf', mirrorBone: 'ArmR2_leaf', origin: [0, 0, 0], inheritScale: false, dir: 'hand' },
  { field: 'shoesId', bone: 'LegL2_leaf', mirrorBone: 'LegR2_leaf', origin: [0, 0, 0], inheritScale: false, dir: 'shoes' },
]
// The SDK's own list first, so slots Bloxity adds later work without a change here.
export function itemSlots() {
  const told = accessorySlots()
  return [HAT, BACK, ...(Array.isArray(told) && told.length ? told : DEFAULT_SLOTS)]
}

export const partUrl = (slot, id) => `${base()}/parts/${slot.type}/${id}${slot.side ? `_${slot.side}` : ''}.glb`
export function itemUrls(slot, id) {
  const told = accessoryUrls(slot.field, id)
  if (told?.mesh) return told
  return { mesh: `${base()}/items/${slot.dir}/${id}.obj`, texture: `${base()}/textures/${slot.dir}/${id}.png` }
}
export const plainSkinUrl = (id) => `${base()}/skins/${isEquipped(id) ? id : 0}.png`

// The skin with pants, shirt, face and makeup drawn on, for when the SDK cannot be asked.
export function composedSkinUrl(e) {
  const parts = [['pn', e.pantsId], ['sh', e.shirtId], ['fc', e.faceId], ['mu', e.makeupId]].filter(([, id]) => isEquipped(id))
  if (!parts.length) return null
  return `${environment().apiUrl}/v1/avatar/skin-texture/s${isEquipped(e.skinId) ? e.skinId : 0}${parts.map(([k, id]) => `_${k}${id}`).join('')}.png`
}

// Public item catalogue: some items are stored in unusual places or insist on a certain head.
const catalogue = new Map()
export function describeItem(id) {
  if (!isEquipped(id)) return Promise.resolve(null)
  const key = String(id)
  if (!catalogue.has(key)) {
    catalogue.set(key, fetch(`${environment().apiUrl}/v1/avatar/items/${encodeURIComponent(key)}`).then((r) => (r.ok ? r.json() : null)).catch(() => null))
  }
  return catalogue.get(key)
}
export const assetUrl = (path) => (!path ? null : path.startsWith('http') ? path : `${environment().staticUrl}${path}`)
