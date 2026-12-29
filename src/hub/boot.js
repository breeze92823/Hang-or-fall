// The page's entry: hub first, then a run, then the hub again. Loads the game only when a run
// starts (interface.js), so the hub is on screen quickly.
import * as bloxity from '../core/bloxity.js'
import { enterRun, getRun } from './interface.js'
import * as platform from './platform.js'

const query = new URLSearchParams(location.search)
const boot = document.getElementById('boot')
const progress = (p, text) => {
  boot.querySelector('i').style.setProperty('--p', p)
  if (!text) return
  boot.querySelector('span').textContent = text
  bloxity.loadingStep(text)
}

// The gameplay's browser tests (tools/*.mjs, driven by a robot browser on the dev server) expect
// the game itself on this page. ?hub gives them the hub.
if (import.meta.env.DEV && navigator.webdriver && !query.has('hub')) await import('../main.js')
else {
  bloxity.init()
  platform.defineBoards()
  addEventListener('pagehide', () => bloxity.teardown())
  let wanted = bloxity.launchRoomId()
  // The page was reloaded in the middle of a run: straight back to the own seat in the team.
  const run = getRun()
  if (run?.seat && wanted) {
    await enterRun(run, wanted)
    wanted = null
  }
  while (wanted !== null) {
    const { createHub } = await import('./hub.js')
    const hub = await createHub({ progress, wanted })
    wanted = '' // an invite counts once
    progress(1)
    boot.classList.add('done')
    bloxity.notifyReady()
    const next = await hub.done
    if ((await enterRun(next.run, next.address)) !== 'hub') break // the page now belongs to the game
    boot.classList.remove('done')
  }
}
