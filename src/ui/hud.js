// Everything drawn over the game: timer, coins, abilities, item slot, prompts, hints,
// notes and the windows. Keeps the middle of the screen and Bloxity's top-left area free.
import './hud.css'
import * as bloxity from '../core/bloxity.js'
import { ABILITIES, COINS } from '../shared/rules.js'
import { STAR_TEXT } from '../shared/stages.js'
import { DEFS, TOOL_ICON } from '../hub/ui/icons.js'
import { COIN, GEAR, PUSH, ROCKS, ROPE, SCARE, SHOP, VIDEO } from './icons.js'

const el = (tag, cls, html = '') => {
  const e = document.createElement(tag)
  e.className = cls
  e.innerHTML = html
  return e
}
const STAR_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1.8l3.1 6.6 7.1.9-5.2 5 1.3 7.2L12 18l-6.3 3.5L7 14.3l-5.2-5 7.1-.9z"/></svg>'
const text = (e, s) => { if (e.textContent !== s) e.textContent = s }
export const clock = (ms) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}.${Math.floor(ms / 100) % 10}`

export function createHud({ onAbility, onWindow, onTool }) {
  const root = el('div', 'hud')
  const fear = el('div', 'fear')
  const hit = el('div', 'hit')
  const timer = el('div', 'timer', '0:00.0')
  const dot = el('div', 'dot')
  const title = el('div', 'title', '<b></b><span></span>')
  const left = el('div', 'left')
  const coins = el('div', 'coins', `${COIN}<span>0</span>`)
  const popups = el('div', 'popups')
  const slot = el('div', 'slot', `<span>1</span>${ROCKS}<em>0</em>`)
  const tools = el('div', 'tools')
  tools.hidden = true
  const light = el('div', 'light', '<i></i><b></b>')
  light.hidden = true
  const edge = el('div', 'edge')
  const team = el('div', 'team')
  team.hidden = true
  const prompt = el('div', 'prompt key', '<kbd>E</kbd><b style="font-weight:400"></b><u></u>')
  const hint = el('div', 'hint')
  const notes = el('div', 'notes')
  notes.setAttribute('aria-live', 'polite')
  const net = el('div', 'net')
  const black = el('div', 'black')
  prompt.hidden = hint.hidden = net.hidden = true

  const abilities = {}
  for (const [id, icon] of [['push', PUSH], ['scare', SCARE]]) {
    const a = ABILITIES[id]
    const b = el('button', 'ability', `${icon}<span><b>${id.toUpperCase()} <kbd>[${a.key}]</kbd></b><small>${COIN}${a.price}</small></span><i></i>`)
    b.type = 'button'
    b.setAttribute('aria-label', `${id}, ${a.price} coins`)
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault()
      e.stopPropagation()
      onAbility(id)
    })
    abilities[id] = { el: b, until: 0, total: 1 }
  }
  left.append(popups, coins, abilities.push.el, abilities.scare.el)
  root.append(fear, hit, edge, title, timer, light, team, dot, left, slot, tools, prompt, hint, notes, net, black)
  document.body.append(root)

  // Bloxity's toolbar and chat own the top-left corner; on phones the toolbar spans the top.
  bloxity.onReservedAreas((areas) => {
    const w = innerWidth
    const box = (id) => areas.find((a) => a.id === id) ?? { left: 0, top: 0, width: 0, height: 0 }
    const bar = box('toolbar')
    const chat = box('chat')
    const HALF = 70 // half the timer, with air
    const px = (k, v) => root.style.setProperty(k, `${Math.round(v)}px`)
    const top = bar.left + bar.width > w / 2 - HALF ? bar.top + bar.height + 4 : 12
    px('--timer-top', top)
    // The chat feed reaches the middle of narrow screens: the timer moves beside it.
    const chatRight = chat.left + chat.width
    const beside = top + 34 > chat.top && top < chat.top + chat.height && chatRight > w / 2 - HALF
    const timerX = beside ? (chatRight + w) / 2 : w / 2
    px('--timer-x', timerX)
    // Hints on touch screens sit right of the chat when there is room, else under it.
    const room = w - chatRight
    px('--hint-x', room > 360 ? chatRight + room / 2 : w / 2)
    px('--hint-top', room > 360 ? top + 44 : chat.top + chat.height + 8)
    px('--hint-max', room > 360 ? Math.min(430, room - 24) : Math.min(430, w - 32))
  })

  let inTeam = false
  let teamKey = ''
  let shown = 0
  let target = 0
  let titleTimer = 0
  let titleUntil = 0

  // --- Windows ----------------------------------------------------------------------------------
  let open = null
  const closeWindow = () => {
    if (!open) return
    const w = open
    open = null
    w.remove()
    onWindow(false)
  }
  function windowOf(html, cls = '') {
    closeWindow()
    const w = el('div', `window ${cls}`, `<div class="card" role="dialog" aria-modal="true">${html}</div>`)
    document.body.append(w)
    open = w
    onWindow(true)
    return w
  }
  addEventListener('keydown', (e) => {
    if (open?.dataset.close && (e.code === 'Escape' || e.code === 'KeyE')) {
      e.stopPropagation()
      closeWindow()
    }
  }, { capture: true })

  const calm = { on: false, listeners: new Set() }
  try {
    const saved = localStorage.getItem('hof.calm')
    calm.on = saved === null ? matchMedia('(prefers-reduced-motion: reduce)').matches : saved === '1'
  } catch {
    // Storage blocked: default.
  }
  const setCalm = (on) => {
    calm.on = on
    document.body.classList.toggle('calm', on)
    try {
      localStorage.setItem('hof.calm', on ? '1' : '0')
    } catch {
      // Not remembered.
    }
    for (const fn of calm.listeners) fn(on)
  }
  document.body.classList.toggle('calm', calm.on)

  return {
    root,
    get windowOpen() { return !!open },
    closeWindow,
    onCalm(fn) { calm.listeners.add(fn); fn(calm.on) },
    get titleOn() { return performance.now() < titleUntil },
    get calm() { return calm.on },

    // Only the hub has shops now; the stalls point there.
    toHub(kind, { onHub, canWatch, onWatch }) {
      const [name, icon] = { shop: ['SHOP', SHOP], upgrades: ['UPGRADES', GEAR], equipment: ['EQUIPMENT', ROPE], lobby: ['LEAVE THE RUN?', ROPE] }[kind]
      const words = kind === 'lobby' ? 'Back to the hub. This run ends for you.' : 'Buy tools, refills and upgrades with Coins in the hub, before a run.'
      const w = windowOf(`<button class="x" aria-label="Close">✕</button><h2>${name}</h2>${kind === 'lobby' ? '' : `<div class="art">${icon}</div>`}<p>${words}</p>
        ${kind === 'lobby' ? '' : `<button class="switch" role="switch" aria-checked="${calm.on}"><span>Calm camera (less shake and sway)</span><i></i></button>`}
        <div>${canWatch ? `<button class="btn watch">${VIDEO}+${COINS.rewardedAd} COINS</button>` : ''}<button class="btn hub">TO THE HUB</button><button class="btn plain ok">STAY</button></div>`)
      w.dataset.close = '1'
      w.querySelector('.x').onclick = w.querySelector('.ok').onclick = closeWindow
      w.querySelector('.hub').onclick = onHub
      w.onclick = (e) => { if (e.target === w) closeWindow() }
      const sw = w.querySelector('.switch')
      if (sw) sw.onclick = () => {
        setCalm(!calm.on)
        sw.setAttribute('aria-checked', calm.on)
      }
      const watch = w.querySelector('.watch')
      if (watch) watch.onclick = () => {
        closeWindow()
        onWatch()
      }
    },
    // The results. `votes()` is called a few times a second while the window is open.
    finished({ info, ms, stars, had, gained, best, next, nextInfo, onHub, onVote }) {
      const row = [1, 2, 4].map((b) => `<li class="${stars & b ? 'on' : had & b ? 'old' : ''}">${STAR_ICON}<span>${b === 2 ? `Under ${clock(info.par * 1000).slice(0, -2)}` : STAR_TEXT[b]}</span></li>`).join('')
      const way = !next ? '<p>That was the last stage. For now...</p>' : next.ok ? '' : next.need ? `<p>${nextInfo.code} is a finale: ${next.need} more star${next.need > 1 ? 's' : ''} to open it.</p>` : ''
      const w = windowOf(`<h2>${info.code} CLEARED!</h2><ul class="stars3">${row}</ul>
        <div class="stats"><div><b>${clock(ms)}</b>${best ? 'new best time' : 'your time'}</div><div><b>+${gained}</b>Coins</div></div>${way}
        <div class="go">${next?.ok ? `<button class="btn next">NEXT STAGE</button>` : ''}<button class="btn plain ok">PLAY AGAIN</button><button class="btn plain hub">TO THE HUB</button></div><p class="wait" aria-live="polite"></p>`, 'done')
      w.querySelector('.hub').onclick = onHub
      const nextB = w.querySelector('.next')
      const againB = w.querySelector('.ok')
      if (nextB) nextB.onclick = () => onVote('next')
      againB.onclick = () => onVote('again')
      const wait = w.querySelector('.wait')
      return {
        votes({ mine, voted, of, left }) {
          nextB?.classList.toggle('picked', mine === 1)
          againB.classList.toggle('picked', mine === 2)
          text(wait, of < 2 ? '' : left ? `${voted} of ${of} ready. Moving on in ${left} s` : mine ? `${voted} of ${of} ready. Waiting for your team...` : voted ? `${voted} of ${of} ready` : 'Your team goes on together.')
        },
      }
    },

    // Endless Tower: caught, but a teammate can still reach the next floor.
    out({ floor, onHub }) {
      const w = windowOf(`<h2>CAUGHT!</h2><p>You are back on floor ${floor + 1} if a teammate gets there.</p><p class="wait" aria-live="polite"></p><div><button class="btn plain hub">TO THE HUB</button></div>`, 'death')
      w.querySelector('.hub').onclick = onHub
      const e = w.querySelector('.wait')
      return { left: (n, s) => text(e, s ? `Next floor in ${s} s` : `${n} still climbing`) }
    },
    over({ floor, best, isBest, onHub, onAgain }) {
      const w = windowOf(`<h2>TOWER RUN OVER</h2><div class="stats"><div><b>${floor}</b>floor${floor === 1 ? '' : 's'} cleared</div><div><b>${best || '-'}</b>${isBest ? 'new best this week!' : 'best this week'}</div></div>
        <div><button class="btn again">AGAIN</button><button class="btn plain hub">TO THE HUB</button></div>`, 'death')
      w.querySelector('.hub').onclick = onHub
      w.querySelector('.again').onclick = onAgain
    },

    // The death window stays in the centre: Bloxity may show banners along the edges.
    death({ time, stage, revive, onRespawn, onRevive }) {
      const w = windowOf(`<h2>CAUGHT!</h2><p>It heard you. Stay above the floor.</p>
        <div class="stats"><div><b>${clock(time)}</b>this run</div><div><b>${stage.code}</b>stage</div><div><b>${clock(stage.par * 1000).slice(0, -2)}</b>time to beat</div></div>
        <div>${revive ? `<button class="btn revive">${VIDEO}REVIVE</button>` : ''}<button class="btn plain again" disabled>RESPAWN</button></div>`, 'death')
      const again = w.querySelector('.again')
      again.onclick = () => onRespawn()
      const rev = w.querySelector('.revive')
      if (rev) rev.onclick = () => onRevive(rev)
      return {
        count(n) {
          again.disabled = n > 0
          again.textContent = n > 0 ? `RESPAWN ${n}` : 'RESPAWN'
          if (n === 0 && document.activeElement === document.body) again.focus({ preventScroll: true })
        },
        hide: (on) => { w.hidden = on },
        noRevive: () => rev?.remove(),
      }
    },

    // --- Tools -------------------------------------------------------------------------------------
    setTools(list) {
      tools.hidden = !list.length
      slot.hidden = !!list.length
      tools.innerHTML = list.length ? DEFS : ''
      list.forEach((t, i) => {
        const b = el('button', 'tool', `<span>${i + 1}</span>${TOOL_ICON[t.id] ?? ROCKS}<em></em><i></i>`)
        b.type = 'button'
        b.setAttribute('aria-label', t.id)
        b.addEventListener('pointerdown', (e) => {
          e.preventDefault()
          e.stopPropagation()
          onTool(i)
        })
        tools.append(b)
        this.toolUses(i, t.uses, t.id)
      })
    },
    toolUses(i, uses) {
      const b = tools.querySelectorAll('.tool')[i]
      if (!b) return
      const endless = b.getAttribute('aria-label') === 'rope'
      b.querySelector('em').textContent = endless ? '∞' : uses
      b.classList.toggle('off', !endless && uses < 1)
    },
    toolDeny(i) {
      const b = tools.querySelectorAll('.tool')[i]
      b?.animate([{ transform: 'none' }, { transform: 'translateX(-5px)' }, { transform: 'translateX(5px)' }, { transform: 'none' }], 240)
    },
    toolTimer(i, s) {
      tools.querySelectorAll('.tool')[i]?.querySelector('i').animate([{ transform: 'scaleY(1)' }, { transform: 'scaleY(0)' }], { duration: s * 1000 })
    },
    // 0 = no lights in this run, 1 green, 2 yellow, 3 red. Words as well as colours.
    setLight(n) {
      light.hidden = !n
      root.classList.toggle('lights', !!n)
      light.dataset.n = edge.dataset.n = n
      text(light.lastChild, ['', 'GREEN: GO', 'GET READY TO STOP', 'RED: FREEZE'][n])
    },

    // --- HUD values ----------------------------------------------------------------------------------
    time: (ms) => text(timer, clock(ms)),
    setCoins(total, lines = []) {
      target = total
      if (lines.some((l) => l.amount)) {
        coins.classList.remove('bump')
        void coins.offsetWidth
        coins.classList.add('bump')
      }
      lines.forEach((l, i) => {
        const d = el('div', '')
        d.textContent = l.amount ? `+${l.amount} ${l.text}` : l.text
        d.style.animationDelay = `${i * 0.16}s`
        d.style.animationFillMode = 'both'
        popups.append(d)
        setTimeout(() => d.remove(), 4800 + i * 160)
      })
      while (popups.children.length > 5) popups.firstChild.remove()
    },
    inHall(on) { for (const a of Object.values(abilities)) a.el.hidden = !on || inTeam },
    // Push and Scare are for strangers; a team has its own list instead.
    setTeam(on) { inTeam = on; root.classList.toggle('in-team', on) },
    // rows: [{ id, name, state, words }] in a fixed order. Touches the page only when something changed.
    team(rows) {
      const key = rows.map((r) => `${r.id}|${r.name}|${r.state}`).join('\n')
      if (key === teamKey) return
      teamKey = key
      team.hidden = !rows.length
      while (team.children.length > rows.length) team.lastChild.remove()
      rows.forEach((r, i) => {
        const e = team.children[i] ?? team.appendChild(el('div', '', '<i></i><b></b><span></span>'))
        e.dataset.s = r.state
        text(e.children[1], r.name)
        text(e.children[2], r.words)
      })
    },
    cooldown(id, ms) {
      abilities[id].until = performance.now() + ms
      abilities[id].total = ms || 1
    },
    deny(id) {
      const e = abilities[id].el
      e.classList.remove('no')
      void e.offsetWidth
      e.classList.add('no')
    },
    // `can` = { push: bool, scare: bool }: somebody is in range.
    abilityState(can) {
      const now = performance.now()
      for (const [id, a] of Object.entries(abilities)) {
        const cd = Math.max(0, (a.until - now) / a.total)
        if (cd !== a.cd) a.el.style.setProperty('--cd', (a.cd = cd).toFixed(3))
        const poor = target < ABILITIES[id].price
        a.el.classList.toggle('off', poor || (cd === 0 && !can[id]))
        a.el.classList.toggle('ready', !poor && cd === 0 && can[id])
      }
    },
    prompt(words, progress = null) {
      prompt.hidden = !words
      if (!words) return
      text(prompt.children[1], words)
      prompt.children[0].hidden = progress !== null
      prompt.children[2].hidden = progress === null
      if (progress !== null) prompt.children[2].style.setProperty('--p', progress.toFixed(3))
    },
    hint(html) {
      hint.hidden = !html
      if (html && hint.innerHTML !== html) {
        hint.innerHTML = html
        hint.style.animation = 'none'
        void hint.offsetWidth
        hint.style.animation = ''
      }
    },
    note(words) {
      const d = el('div', '')
      d.textContent = words
      notes.append(d)
      while (notes.children.length > 4) notes.firstChild.remove()
      setTimeout(() => d.remove(), 4300)
    },
    title(name, tip) {
      title.children[0].textContent = name
      title.children[1].textContent = tip
      title.classList.add('on')
      clearTimeout(titleTimer)
      titleUntil = performance.now() + 5600
      titleTimer = setTimeout(() => title.classList.remove('on'), 5200)
    },
    net(words) {
      net.hidden = !words
      if (words) text(net, words)
    },
    fear(v) { fear.style.opacity = v < 0.01 ? 0 : v.toFixed(2) },
    hit(on) { hit.style.opacity = on ? 1 : 0 },
    black: (on) => black.classList.toggle('on', on),
    dead: (on) => root.classList.toggle('dead', on),
    update(dt) {
      if (shown !== target) {
        const d = target - shown
        shown = Math.abs(d) < 1 ? target : shown + Math.sign(d) * Math.max(1, Math.abs(d) * Math.min(1, dt * 9))
        text(coins.lastChild, Math.round(shown).toLocaleString('en-US'))
      }
    },
  }
}
