// The rules of the run being played (shared/run.js), read by the player controller and the world.
// Starts with what the hub launched; the server's answer after joining is what counts.
import { rulesOf } from '../shared/run.js'

export const tune = rulesOf(null)
const listeners = new Set()
export const onTune = (fn) => listeners.add(fn)
export function setRun(run) {
  Object.assign(tune, { light: false, chain: false }, rulesOf(run))
  for (const fn of listeners) fn(tune)
}
