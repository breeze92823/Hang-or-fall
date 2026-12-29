// How each world looks: only colours, fog and lamps change. Shapes, textures and the one world
// shader stay the same, so every world costs the same to draw. LOOK and COLORS are read while a
// hall is built and every frame; world.js applies a look before building.
import { COLORS, LOOK } from '../config.js'

const base = { hall: { ...LOOK.hall }, colors: { ...COLORS } }
// lamp: colour and power of the ceiling lamps, lit: share of them that work, glow: how bright the tubes look
const LOOKS = {
  pillars: {},
  rust: {
    hall: { fog: '#6e3a22', ambient: '#9c7458', fogDensity: 0.023, hemiSky: '#ffc79a', hemiGround: '#8a5236', lamp: '#ffcf9a' },
    colors: { tileHall: '#d8a47e', tileRim: '#b98463', concrete: '#b98f70', concreteLit: '#cfa685', ceilingHall: '#ad8468', pipe: '#5d4a3e', pipeDark: '#43352c', joint: '#4c3c32', grate: '#c08a62', edge: '#8a5a3c', floorPanel: '#b98058', curb: '#7f4a30', arrow: '#4a1f12' },
  },
  steam: {
    hall: { fog: '#6b7478', ambient: '#8f9a9c', fogDensity: 0.024, hemiSky: '#e6f3f2', hemiGround: '#75827f', lamp: '#eef6e8' },
    colors: { tileHall: '#cfdcd4', tileRim: '#a9bab2', concrete: '#aab3ad', concreteLit: '#c3ccc5', ceilingHall: '#a4ada8', pipe: '#8a5a34', pipeDark: '#5f3f27', joint: '#a87a3c', grate: '#a3a89a', edge: '#6f7a74', floorPanel: '#98a39c', curb: '#8a5a34', arrow: '#7a2f1c' },
  },
  flood: {
    hall: { fog: '#24504a', ambient: '#6d9a8c', fogDensity: 0.023, fogLow: 0.75, hemiSky: '#c4f2dd', hemiGround: '#3f7266', lamp: '#d8ffe6' },
    colors: { tileHall: '#a5d3bd', tileRim: '#7fae9b', concrete: '#7fa394', concreteLit: '#9cbfae', ceilingHall: '#7b9c8e', pipe: '#4d6156', pipeDark: '#37483f', joint: '#3f5249', grate: '#7fa088', edge: '#4d7263', floorPanel: '#5f8a78', curb: '#3f6456', arrow: '#143c35' },
  },
  ice: {
    hall: { fog: '#7fa0b8', ambient: '#9db4c6', fogDensity: 0.022, hemiSky: '#eef8ff', hemiGround: '#7e97ab', hemi: 1.9, lamp: '#e2f3ff' },
    colors: { tileHall: '#dcebf4', tileRim: '#b4cbdb', concrete: '#b3c6d4', concreteLit: '#cfdfea', ceilingHall: '#aebfcd', pipe: '#56636e', pipeDark: '#3f4a54', joint: '#4a5661', grate: '#a9bcca', edge: '#6d8292', floorPanel: '#a3b8c7', curb: '#5f7788', arrow: '#1f4a78' },
  },
  dark: {
    hall: { fog: '#0d0e13', ambient: '#3a3a44', fogDensity: 0.03, hemiSky: '#9c9cb4', hemiGround: '#3a3340', hemi: 0.75, sun: 0.35, lamp: '#ffd9a0', lampPower: 2.2, lit: 0.22 },
    colors: { tileHall: '#a99f8c', tileRim: '#8b8271', concrete: '#857c6d', concreteLit: '#9b9180', ceilingHall: '#7c7467', arrow: '#c9a23a' },
  },
  machine: {
    hall: { fog: '#4c4a40', ambient: '#8c8878', fogDensity: 0.022, hemiSky: '#fff0c8', hemiGround: '#6d6856', lamp: '#fff3cf' },
    colors: { tileHall: '#c4c0ae', tileRim: '#9c9886', concrete: '#9a968a', concreteLit: '#b3afa1', ceilingHall: '#94908a', pipe: '#4b5258', pipeDark: '#353b40', joint: '#c4901c', grate: '#8d8c80', edge: '#c4901c', floorPanel: '#86857a', curb: '#c4901c', arrow: '#8a5a08' },
  },
  nest: {
    hall: { fog: '#3a1216', ambient: '#7a4a48', fogDensity: 0.026, hemiSky: '#ffb09a', hemiGround: '#5e2a2c', hemi: 1.35, lamp: '#ff9a7a', lampPower: 2.5, lit: 0.6 },
    colors: { tileHall: '#b98a7c', tileRim: '#8f665c', concrete: '#8a6258', concreteLit: '#a3776b', ceilingHall: '#83605a', pipe: '#4a2f2c', pipeDark: '#33201f', joint: '#3d2624', grate: '#8d5f52', edge: '#6a3a34', floorPanel: '#7f4c44', curb: '#5a2824', arrow: '#e0c08a' },
  },
}
export function applyLook(world) {
  const l = LOOKS[world] ?? {}
  const { fogExtra, fogEvent } = LOOK.hall
  Object.assign(LOOK.hall, { lamp: '#ffedc2', lampPower: 2.8, lit: 1, fogLow: 0.6 }, base.hall, l.hall)
  if (fogExtra !== undefined) LOOK.hall.fogExtra = fogExtra
  if (fogEvent) LOOK.hall.fog = LOOK.hall.fogEvent = fogEvent
  Object.assign(COLORS, { ceilingHall: '#e2ca8c' }, base.colors, l.colors)
}
