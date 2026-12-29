// Loads public/models/monster.bin (made by tools/make-monster.mjs) and builds skinned
// instances. Geometry and materials are shared by all monsters.
import { Bone, BufferAttribute, BufferGeometry, Color, DoubleSide, Group, MeshBasicMaterial, MeshLambertMaterial, Skeleton, SkinnedMesh, Sphere, Vector3 } from 'three'
import { withThinFog } from '../world/material.js'

export const MONSTER_SCALE = 1.9
const TYPES = { Int16Array, Int8Array, Uint8Array, Uint16Array }
let file = null
// How it stands out: `*Fog` = share of the hall's fog it gets up close (1 = as much as the walls).
export const LOOK = { skinFog: 0.15, eyeFog: 0.1, dark: 0.6, rim: [0.06, 0.5], rimPower: 3, range: [5, 13], eyeMin: 0.0045, eyeMaxGrow: 0.075 }

// Further away (`range`, m) it turns into a dark shape with a thin warm edge, so it stands out from
// the floor, also from above. Up close it keeps its skin. The inside (open jaws) is black.
function outline(shader) {
  shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', /* glsl */ `
    float edge = pow(1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition))), ${LOOK.rimPower.toFixed(2)});
    float off = smoothstep(${LOOK.range[0].toFixed(1)}, ${LOOK.range[1].toFixed(1)}, length(vViewPosition));
    outgoingLight *= 1.0 - ${LOOK.dark.toFixed(2)} * off;
    outgoingLight += vec3(0.62, 0.42, 0.17) * edge * mix(${LOOK.rim[0].toFixed(2)}, ${LOOK.rim[1].toFixed(2)}, off) * (0.35 + 0.65 * uPower);
    if (!gl_FrontFacing) outgoingLight = vec3(0.012, 0.004, 0.003);
    #include <opaque_fragment>`)
}
// Eyes never get smaller than a few pixels: they grow with the distance.
function farEyes(shader) {
  shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
    float far = length(modelMatrix[3].xyz - cameraPosition);
    transformed += normal * clamp(far * ${(LOOK.eyeMin / MONSTER_SCALE).toFixed(5)} - 0.0245, 0.0, ${LOOK.eyeMaxGrow.toFixed(3)});`)
}

async function read() {
  const res = await fetch(`${import.meta.env.BASE_URL}models/monster.bin`)
  if (!res.ok) throw new Error(`monster.bin: HTTP ${res.status}`)
  const buf = await res.arrayBuffer()
  const n = new DataView(buf).getUint32(0, true)
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n)))
  const get = (k) => {
    const [offset, length, type] = head.table[k]
    return new TYPES[type](buf, 4 + n + offset, length)
  }
  const q = get('position')
  const pos = new Float32Array(head.count * 3)
  for (let i = 0; i < head.count; i++) for (let k = 0; k < 3; k++) pos[i * 3 + k] = (q[i * 4 + k] / 32767) * head.scale
  const shared = {
    position: new BufferAttribute(pos, 3),
    normal: new BufferAttribute(get('normal'), 4, true),
    color: new BufferAttribute(get('color'), 4, true),
    skinIndex: new BufferAttribute(get('skinIndex'), 4),
    skinWeight: new BufferAttribute(get('skinWeight'), 4, true),
  }
  // Colours are multiplied in linear light.
  const c = new Color()
  const lin = new Uint8Array(head.count * 3)
  const src = shared.color.array
  for (let i = 0; i < head.count; i++) {
    c.setRGB(src[i * 4] / 255, src[i * 4 + 1] / 255, src[i * 4 + 2] / 255)
    lin[i * 3] = c.r * 255
    lin[i * 3 + 1] = c.g * 255
    lin[i * 3 + 2] = c.b * 255
  }
  shared.color = new BufferAttribute(lin, 3, true)
  const geo = (k) => {
    const g = new BufferGeometry()
    for (const [name, a] of Object.entries(shared)) g.setAttribute(name, a)
    g.setIndex(new BufferAttribute(get(k), 1))
    g.boundingSphere = new Sphere(new Vector3(), 3.4)
    return g
  }
  return {
    bones: head.bones,
    lods: [geo('lod0'), geo('lod1')],
    eyes: geo('eyes'),
    skin: withThinFog(new MeshLambertMaterial({ vertexColors: true, color: '#6a5d4d', side: DoubleSide }), LOOK.skinFog, outline),
    glow: withThinFog(new MeshBasicMaterial({ vertexColors: true, color: '#fff6da' }), LOOK.eyeFog, farEyes),
  }
}

export const loadMonster = () => (file ??= read())

export function makeMonster(m) {
  const root = new Group()
  const bones = {}
  const list = m.bones.map((b) => {
    const o = new Bone()
    o.name = b.name
    const p = b.parent ? m.bones.find((x) => x.name === b.parent).head : [0, 0, 0]
    o.position.set(b.head[0] - p[0], b.head[1] - p[1], b.head[2] - p[2])
    ;(b.parent ? bones[b.parent] : root).add(o)
    bones[b.name] = o
    return o
  })
  root.updateMatrixWorld(true)
  const skeleton = new Skeleton(list)
  const meshes = [...m.lods.map((g) => new SkinnedMesh(g, m.skin)), new SkinnedMesh(m.eyes, m.glow)]
  for (const s of meshes) {
    s.bind(skeleton)
    s.frustumCulled = false
    root.add(s)
  }
  // Only after binding: a skin bound to scaled bones is drawn too thin and beside its joints.
  root.scale.setScalar(MONSTER_SCALE)
  return { root, bones, near: meshes[0], far: meshes[1], eyes: meshes[2], skeleton }
}
