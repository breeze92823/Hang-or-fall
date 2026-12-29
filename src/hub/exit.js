// A small "back to the hub" button over the running game (it has none of its own). Kept at the
// right edge, clear of the game's HUD, its touch buttons and Bloxity's toolbar.
import { DOOR } from './ui/icons.js'
import { DEFS } from './ui/icons.js'
import { returnToHub } from './interface.js'

export function mountExit() {
  const el = document.createElement('div')
  el.innerHTML = `${DEFS}<style>
.hub-exit { position: fixed; z-index: 20; right: calc(env(safe-area-inset-right, 0px) + 10px); top: 34%; display: flex; gap: 8px; align-items: center; font: 400 17px/1 'Luckiest Guy', system-ui, sans-serif; color: #fff; }
.hub-exit button { min-width: 48px; height: 48px; padding: 0 9px; border: 3px solid #10242b; border-radius: 13px; background: linear-gradient(#3fc7bd, #1c7f84); color: #fff; font: inherit; cursor: pointer; touch-action: manipulation; -webkit-tap-highlight-color: transparent; }
.hub-exit button.yes { background: linear-gradient(#f26a5c, #c9372b); }
.hub-exit svg { width: 28px; height: 28px; display: block; }
.hub-exit [hidden] { display: none; }
.hub-exit button:focus-visible { outline: 3px solid #fff; }
</style><div class="hub-exit"><button class="yes" hidden>LEAVE RUN</button><button class="ask" aria-label="Back to the hub">${DOOR}</button></div>`
  document.body.append(el)
  const [yes, ask] = el.querySelectorAll('button')
  let timer = 0
  // Two taps, so nobody leaves a run by accident.
  ask.onclick = (e) => {
    e.stopPropagation()
    yes.hidden = !yes.hidden
    clearTimeout(timer)
    if (!yes.hidden) timer = setTimeout(() => { yes.hidden = true }, 4000)
    ask.blur()
  }
  yes.onclick = () => returnToHub()
}
