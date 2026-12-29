// A short first-time tutorial: one hint at a time, each gone as soon as it has been done.
import * as control from '../player/player.js'
import { player } from '../player/player.js'
import { HALL, hallOf, inPit, pitStart } from '../shared/layout.js'
import { ST } from '../shared/rules.js'
import { touchActive } from './touch.js'

const KEY = 'hof.tutorial'
const k = (s) => `<kbd>${s}</kbd>`

export function installTutorial(hud) {
  let done = false
  try {
    done = localStorage.getItem(KEY) === '1'
  } catch {
    // Storage blocked: show it again next time.
  }
  const seen = new Set()
  control.on('grab', () => seen.add('grab'))
  control.on('leap', () => seen.add('leap'))
  control.on('ladder', () => seen.add('ladder'))
  let travelled = 0
  let idle = 0
  let shown = ''
  const finish = () => {
    done = true
    hud.hint('')
    try {
      localStorage.setItem(KEY, '1')
    } catch {
      // Not remembered.
    }
  }
  const edge = pitStart(hallOf(0))

  return {
    get done() { return done },
    reset() { done = false; seen.clear(); travelled = 0 },
    update(dt) {
      if (done) return
      const p = player.render
      const t = touchActive
      let text = ''
      if (player.state === ST.hang) {
        travelled += Math.abs(player.along) * dt
        if (travelled < 7) text = t ? 'Look where you want to go and push the stick to climb along.' : `Hold ${k('W')} to climb along. You go where you look.`
        else if (!seen.has('leap') && nearGap()) text = t ? 'A gap! Look at the next pipe and tap <b>Jump</b>.' : `A gap! Look at the next pipe and press ${k('Space')}.`
        else if (travelled > 7 && travelled < 16) text = 'Dark arrows on the pillars show the way. Not every one of them.'
      } else if (inPit(p.x, p.z) && p.y < HALL.floorY + 1) {
        if (!seen.has('ladder')) text = 'You fell! It heard you. Run to a ladder and climb out.'
      } else if (p.z > -2) {
        idle += dt
        if (idle > 1.5) text = t ? 'Left thumb walks, right thumb looks. Go through the arch.' : `Walk with ${k('W')} ${k('A')} ${k('S')} ${k('D')}, look with the mouse. Go through the arch.`
      } else if (p.z > edge && !seen.has('grab')) text = t ? 'Stand under a pipe end and tap <b>Jump</b>. You grab it by yourself.' : `Stand under a pipe end and press ${k('Space')}. You grab it by yourself.`
      if (hud.titleOn && !seen.has('grab')) text = '' // one thing at a time
      if (text !== shown) hud.hint((shown = text))
      if (seen.has('leap') && travelled > 25) finish()
    },
  }
  function nearGap() {
    const q = player.pipe
    if (!q) return false
    return (q.A.type === 'g' && player.s < 2.2) || (q.B.type === 'g' && q.len - player.s < 2.2)
  }
}
