// The styles bought in the hub, as everybody in the team sees them (PlayerState.style).
import { Color } from 'three'
import { STYLES, byId } from '../hub/shared/config.js'

const cache = new Map()
const NONE = { grip: null, rope: null, finish: null }
export function styleOf(p) {
  const text = p?.style ?? ''
  if (!text) return NONE
  let s = cache.get(text)
  if (!s) {
    s = { ...NONE }
    for (const id of text.split(' ')) { const q = byId(STYLES, id); if (q) s[q.kind] = { id, colors: q.colors.map((c) => new Color(c)) } }
    cache.set(text, s)
  }
  return s
}
export function gripFx(fx, p, at) {
  const s = styleOf(p).grip
  if (s) fx.styled(at.x, at.y - 0.08, at.z, s.colors, 6, 0.3, 0.7, 0.8, 0.034, s.id === 'grip-star' ? 0.7 : 3)
}
export function finishFx(fx, p, at) {
  const s = styleOf(p).finish
  if (!s) return
  if (s.id === 'finish-fireworks') for (const d of [[-1, 0], [0.8, 0.7], [0.2, -0.9]]) fx.styled(at.x + d[0], at.y + 3.4, at.z + d[1], s.colors, 34, 0.6, 3.6, 1.1, 0.06, 2.2)
  else if (s.id === 'finish-coins') fx.styled(at.x, at.y + 4.4, at.z, s.colors, 90, 0.2, 2.6, 1.7, 0.085, 5)
  else fx.styled(at.x, at.y + 2.2, at.z, s.colors, 90, 3.4, 2.8, 1.8, 0.07, 3.6)
}
