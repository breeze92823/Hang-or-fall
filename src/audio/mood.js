// Decides what is heard: music by danger, the monsters' voices, heartbeat, lamp buzz.
import { nearestMonster } from '../monster/monsters.js'
import { net } from '../net/net.js'
import { player } from '../player/player.js'
import { HALL, inPit, sectionAt } from '../shared/layout.js'
import { MS, ST } from '../shared/rules.js'
import * as audio from './audio.js'

let level = 'calm'
let hold = 0
let beat = 0
export let fear = 0 // 0..1, for the screen edges

export function updateMood(dt, monsters, lamps) {
  const p = player.render
  const near = nearestMonster(p)
  const pit = inPit(p.x, p.z)
  const hunted = monsters.some((m) => m.target === net.id && m.state === MS.chase)
  const sameFloor = p.y < -3
  let want = 'calm'
  if (hunted || player.state === ST.caught) want = 'chase'
  else if (pit && near && (sameFloor ? near.d < 40 : near.d < 11 || near.m.state >= MS.warn)) want = 'tense'
  hold -= dt
  const rank = { calm: 0, tense: 1, chase: 2 }
  // Up at once, down only after things stayed quiet for a while.
  if (rank[want] > rank[level] || hold <= 0) {
    level = want
    hold = want === 'chase' ? 3.5 : 5
  } else if (want === level) hold = want === 'chase' ? 3.5 : 5
  audio.setMusic(`music-${level}`)
  audio.setAmbience(sectionAt(p.z).kind === 'room' ? 0.35 : 1)

  const reach = sameFloor ? 17 : 8.5
  const goal = pit && near ? Math.max(0, 1 - near.d / reach) * (hunted ? 1 : 0.75) : 0
  fear += (goal - fear) * (1 - Math.exp(-(goal > fear ? 5 : 1.6) * dt))
  if (fear > 0.22) {
    beat -= dt
    if (beat <= 0) {
      beat = 0.95 - fear * 0.42
      audio.play('heart', { volume: 0.5 + fear })
    }
  }

  // Voices.
  for (const m of monsters) {
    m.voice = (m.voice ?? Math.random() * 4) - dt
    if (m.voice > 0 || m.distance > 48) continue
    if (m.state === MS.patrol || m.state === MS.rest) {
      audio.playAt('growl', m.x, m.y + 0.8, m.z, { volume: 0.7 })
      m.voice = 4 + Math.random() * 6
    } else if (m.state === MS.investigate) {
      audio.playAt(Math.random() < 0.6 ? 'sniff' : 'growl', m.x, m.y + 0.5, m.z)
      m.voice = 1.4 + Math.random() * 1.6
    } else if (m.state === MS.chase) {
      audio.playAt('growl', m.x, m.y + 0.9, m.z, { rate: 1.35 })
      m.voice = 0.9 + Math.random() * 0.8
    } else if (m.state === MS.warn) {
      audio.playAt('scratch', m.x, m.y + 1.6, m.z)
      m.voice = 0.62
    } else if (m.state === MS.swing) {
      audio.playAt(Math.random() < 0.6 ? 'creak' : 'growl', m.x, m.y - 0.5, m.z)
      m.voice = 1.2 + Math.random() * 1.8
    } else m.voice = 0.4
  }
  void lamps, HALL
}

// A monster changed what it does.
export function monsterCue(m, now) {
  if (now === MS.chase) audio.playAt('roar', m.x, m.y + 1, m.z)
  else if (now === MS.warn) audio.playAt('screech', m.x, m.y + 1, m.z)
  else if (now === MS.dropWarn) audio.playAt('screech', m.x, m.y - 0.5, m.z, { rate: 1.25, volume: 0.7 })
  m.voice = 1.1
}
