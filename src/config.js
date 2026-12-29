// Client-only tunables (look, camera, quality, rig). Game rules live in src/shared/rules.js.
import { GAME_SLUG, GAME_TITLE, MOVE } from './shared/rules.js'

export { GAME_SLUG, GAME_TITLE }

// Forces the Bloxity SDK and avatar CDN to be treated as unavailable (see .env.example).
export const DEV_MODE = import.meta.env.VITE_DEV_MODE === 'true'

// --- Physics (core/physics.js) ----------------------------------------------------------
export const PHYSICS = {
  fixedStep: 1 / 60,
  maxSubSteps: 5, // a long frame never runs more ticks than this
  stepHeight: 0.35,
  maxSlope: 50,
  snapToGround: 0.3,
}
export const PLAYER_DIMS = { radius: MOVE.radius, height: MOVE.height }

// --- Look -----------------------------------------------------------------------------------
// Light values are multiples of a surface's own colour: 1 = the colour as written.
export const LOOK = {
  room: {
    fog: '#b9a466', fogDensity: 0.006, fogLow: 0,
    ambient: '#b9ae92', up: 0.12, // light on surfaces facing down / up
    hemiSky: '#fff3d2', hemiGround: '#a08850', hemi: 2.0, sun: 1.3,
  },
  hall: {
    fog: '#7d5f2a', fogDensity: 0.0225, fogLow: 0.6,
    ambient: '#a08a5c', up: 0.04,
    hemiSky: '#ffe3a4', hemiGround: '#9a7a44', hemi: 1.7, sun: 1.0,
  },
}
export const PLAYER_LIGHT = { color: '#ffeebc', power: 2.0, radius: 9 } // the soft lamp around the player

export const COLORS = {
  tile: '#e0cc7e', tileHall: '#ecdb98', tileRim: '#d4c077',
  concrete: '#dcc484', concreteLit: '#eed895',
  ceilingRoom: '#b4ac95', floorRoom: '#cfc6a9',
  beam: '#3a2c1d', pipeRoom: '#40301f', columnFoot: '#1c1813',
  pipe: '#6f5232', pipeDark: '#544022', joint: '#5f4728',
  grate: '#e0bb7a', edge: '#b0854a', floorPanel: '#d8b674', curb: '#ad8442',
  arrow: '#6b4a1e', inkRoom: '#6e1410', inkTunnel: '#b5401f',
  orange: '#e8801c', yellow: '#f0b010', teal: '#24c9a4', cream: '#efe6cf', black: '#1b1a19',
  neonCyan: '#7ff6f2', neonOrange: '#ff8a10', neonYellow: '#fff000', neonGreen: '#a4ffc0',
}

// Default (fallback) character look, used only when player.glb cannot load.
export const CHARACTER_COLORS = { skin: '#f2c79a', suit: '#2f6fd0', hair: '#4a2f1c' }
export const MATERIAL_PBR = { PLAYER: { roughness: 0.7, metalness: 0 } }

// --- Quality levels, picked by the Bloxity graphics_quality setting and lowered automatically --
// `view` is where the world ends (behind the fog), `tex` the texture layer size, `avatars` how
// many other players are drawn in full, `particles` a share of the full counts.
export const GRAPHICS_PRESETS = {
  Low: { antialias: false, dpr: 0.85, bloom: false, particles: 0.3, view: 58, tex: 256, aniso: 1, avatars: 4 },
  Medium: { antialias: false, dpr: 1.25, bloom: false, particles: 0.6, view: 70, tex: 512, aniso: 2, avatars: 9 },
  High: { antialias: true, dpr: 1.5, bloom: true, particles: 1, view: 84, tex: 512, aniso: 8, avatars: 9 },
  Ultra: { antialias: true, dpr: 2, bloom: true, particles: 1, view: 96, tex: 1024, aniso: 16, avatars: 9 },
}
export const QUALITY_ORDER = ['Low', 'Medium', 'High', 'Ultra']
export const BLOOM = { strength: 0.32, radius: 0.55, threshold: 1.02 }

export const COARSE_POINTER = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
export const DEFAULT_GRAPHICS = COARSE_POINTER ? 'Medium' : 'High'
// Phones never run bloom or a high pixel ratio, whatever the portal asks for.
export const MOBILE_GRAPHICS_CAP = { dpr: 1.5, particles: 0.6, tex: 512, aniso: 4, view: 72 }
export function graphicsPreset(name) {
  const p = GRAPHICS_PRESETS[name] ?? GRAPHICS_PRESETS[DEFAULT_GRAPHICS]
  if (!COARSE_POINTER) return p
  const c = MOBILE_GRAPHICS_CAP
  return { ...p, bloom: false, antialias: false, dpr: Math.min(p.dpr, c.dpr), particles: Math.min(p.particles, c.particles), tex: Math.min(p.tex, c.tex), aniso: Math.min(p.aniso, c.aniso), view: Math.min(p.view, c.view) }
}
// Automatic quality (core/quality.js): step down when frames stay slow, up again only once.
export const AUTO_QUALITY = { slowMs: 17.9, fastMs: 12.5, window: 3, minDprScale: 0.6 }

// --- Touch controls (ui/touch.js) ------------------------------------------------------------------
export const TOUCH = { deadZone: 0.14, lookScale: 1.9 }

// --- Camera (player/camera.js) ------------------------------------------------------------------------
export const CAMERA = {
  fov: 78,
  portraitFov: 92, // vertical FOV when the screen is taller than wide
  near: 0.06,
  maxPitch: 1.48,
  eyeHeight: 1.62,
  lookSensitivity: 0.0024,
  third: { distance: 3.6, height: 1.55, side: 0.45, minPitch: -1.2, maxPitch: 1.2, clearEase: 7 },
  bob: 0.028,
  landingDip: 0.16,
  fovKick: 7, // degrees at top speed / jumps
  swayRoll: 0.022, // rad of roll from the hanging swing
}

// --- Monster, as the player feels it ------------------------------------------------------------------
export const MONSTER_SHAKE = { reach: 11, walk: 0.3, run: 0.42 } // camera shake per front step; m, 0..1
export const SCARE_GAP = { from: 1.9, to: 0.5 } // m from the eyes to the face as it jumps
export const CATCH_GAP = 0.5 // m from the eyes to the face of the monster that got you

// --- Bloxity (core/bloxity.js, avatar/) -----------------------------------------------------------------
// SDK setting keys this game listens for; listening makes the control appear in the portal's menu.
export const SETTINGS = {
  graphics_quality: { def: DEFAULT_GRAPHICS, type: 'enum', values: ['Low', 'Medium', 'High', 'Ultra'] },
  camera_sensitivity: { def: '1', type: 'number', min: 0.1, max: 5 },
  master_volume: { def: '80', type: 'number', min: 0, max: 100 },
  music_volume: { def: '80', type: 'number', min: 0, max: 100 },
  show_fps: { def: 'false', type: 'bool' },
  fullscreen: { def: 'false', type: 'bool' },
}

// The base rig, measured from player.glb: origin at the feet, 6.4 units tall at bind pose.
export const RIG_HEIGHT = 6.4
export const RIG = { armOffsetX: 2, legOffsetX: 0.6, neckOffsetY: 0.6 }
// getProportions() ranges, straight from the SDK spec; clamped before they reach the scene graph.
export const PROPORTIONS = {
  height: { def: 1, min: 0.5, max: 1.6 },
  shoulderWidth: { def: 1, min: 0.5, max: 1.5 },
  armLength: { def: 1, min: 0.05, max: 3 },
  legOffsetX: { def: 1, min: -0.7, max: 5 },
  torsoScaleX: { def: 1, min: 0.3, max: 2 },
  neckHeight: { def: 1, min: 0.94, max: 1.2 },
  headScale: { def: 1, min: 0.3, max: 2.6 },
}

// Procedural animation (avatar/animator.js). Radians in CHARACTER space: +X swings a limb
// backward, +Y yaws, +Z rolls.
const deg = (d) => (d * Math.PI) / 180
export const ANIM = {
  airborneDelay: 0.07,
  locomotion: {
    minFrequency: 0.7, maxFrequency: 3.2, strideDistance: 3.0, idleSpeed: 0.4, walkSpeed: 2, runSpeed: 5.6, sprintSpeed: 9,
    hipSwing: { walk: deg(22), run: deg(42), sprint: deg(56) },
    kneeBend: { walk: deg(30), run: deg(58), sprint: deg(72) },
    armSwing: { walk: deg(18), run: deg(36), sprint: deg(52) },
    elbowBend: { walk: deg(14), run: deg(44), sprint: deg(70) },
    torsoTwist: { walk: deg(4), run: deg(7), sprint: deg(9) },
    torsoLean: { walk: deg(3), run: deg(10), sprint: deg(18) },
    headCounterTwist: { walk: deg(2), run: deg(4), sprint: deg(5) },
    torsoRoll: { walk: deg(2), run: deg(3), sprint: deg(3) },
    bob: { walk: 0.03, run: 0.06, sprint: 0.08 },
    bankAngle: deg(9), bankRate: 8,
  },
  idle: {
    breathFrequency: 0.35, breathAmount: deg(1.8), breathBob: 0.007,
    basePose: {
      ArmL1: { x: deg(-4), z: deg(8) }, ArmL2: { x: deg(12) }, ArmR1: { x: deg(-4), z: deg(-8) }, ArmR2: { x: deg(12) },
      LegL1: { x: deg(-4) }, LegR1: { x: deg(4) },
    },
  },
  airborne: {
    rise: {
      LegL1: { x: deg(-38) }, LegR1: { x: deg(8) }, LegL2: { x: deg(62) }, LegR2: { x: deg(40) },
      ArmL1: { x: deg(-150), z: deg(14) }, ArmR1: { x: deg(-150), z: deg(-14) }, ArmL2: { x: deg(-10) }, ArmR2: { x: deg(-10) }, Spine1: { x: deg(-4) },
    },
    fall: {
      LegL1: { x: deg(-14) }, LegR1: { x: deg(10) }, LegL2: { x: deg(22) }, LegR2: { x: deg(18) },
      ArmL1: { x: deg(-130), z: deg(40) }, ArmR1: { x: deg(-120), z: deg(-40) }, ArmL2: { x: deg(20) }, ArmR2: { x: deg(20) }, Spine1: { x: deg(-4) },
    },
    velocityReference: 7,
  },
  landing: {
    duration: 0.18,
    pose: {
      LegL1: { x: deg(-34) }, LegR1: { x: deg(-34) }, LegL2: { x: deg(58) }, LegR2: { x: deg(58) },
      ArmL1: { x: deg(-18), z: deg(20) }, ArmR1: { x: deg(-18), z: deg(-20) }, Spine1: { x: deg(14) },
    },
    bobY: -0.2,
  },
  transitions: { toLocomotion: 0.14, toAirborne: 0.1, toLanding: 0.06, toHang: 0.12, toLadder: 0.14 },
}

export const FONT_UI = "'Montserrat', system-ui, sans-serif"
export const FONT_COMIC = "'Luckiest Guy', 'Montserrat', system-ui, sans-serif"

export function clamp(n, min, max) {
  return n < min ? min : n > max ? max : n
}

// Coerce one raw SDK string against its SETTINGS entry.
export function coerceSetting(key, raw) {
  const spec = SETTINGS[key]
  if (!spec) return raw
  const value = raw === '' || raw == null ? spec.def : raw
  if (spec.type === 'bool') return value === 'true' || value === true
  if (spec.type === 'enum') return spec.values.includes(value) ? value : spec.def
  const n = Number(value)
  return clamp(Number.isFinite(n) ? n : Number(spec.def), spec.min, spec.max)
}
