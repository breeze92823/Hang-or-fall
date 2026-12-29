// The Create Party window. The server has already reserved the pad and runs its own clock; every
// change is sent as a draft, so a party that creates itself uses exactly what is on screen.
import { DEFAULT_SETTINGS, DIFFICULTIES, MODES, MONSTERS, PARTY, byId, difficultyUnlocked, modeUnlocked, totalEscapes } from '../shared/config.js'
import { PER_WORLD, STAGES, WORLDS, countStars, nextStage, stageOf, stageUnlocked, starsNeeded, totalStars } from '../../shared/stages.js'
import { clock } from '../world/boards.js'
import { H2S } from '../shared/protocol.js'
import { mapPicture } from '../world/paint.js'
import { T, again, coin, el } from './dom.js'
import * as I from './icons.js'

const SEEN = 'hof.hub.unlocks'
let picture = ''

export function createPartyWindow(root, api) {
  const { store, sound, net } = api
  const host = root.querySelector('.wins')
  let w = null
  let s = null
  let ends = 0
  let timer = 0
  let sent = false
  let world = 0 // the world being looked at

  const save = () => store.save
  function open(left) {
    close('replaced', true)
    s = { ...DEFAULT_SETTINGS, stage: nextStage(save()) }
    world = stageOf(s.stage).world
    net.send(H2S.draft, s)
    sent = false
    ends = performance.now() + left * 1000
    picture ||= mapPicture(640, 360).toDataURL('image/jpeg', 0.82)
    const me = save()
    const n = totalEscapes(me)
    const need = MODES.find((m) => !modeUnlocked(me, m.id))
    const mode = (m) => {
      const ok = modeUnlocked(me, m.id)
      return `<button class="opt ${ok ? '' : 'lk'}" data-mode="${m.id}" aria-label="${m.label}${ok ? '' : ', locked'}"><span class="bg">${I.MODE_ICON[m.id]}</span>${m.badge ? `<span class="new">${m.badge}</span>` : ''}${ok ? '' : `<span class="lk1">${I.LOCK}</span>`}<span class="t ${m.name.length > 10 ? 'l2' : ''}">${m.name.length > 10 ? m.name.replace(' GREEN', '<br>GREEN') : m.name}</span></button>`
    }
    const diff = (d) => {
      const ok = difficultyUnlocked(me, d.id)
      const q = d.needs
      return `<button class="opt ${ok ? '' : 'lk'}" data-difficulty="${d.id}" aria-label="${d.name}${ok ? '' : ', locked'}">${d.badge ? `<span class="rec">${d.badge}</span>` : ''}${ok ? T(d.name) : `<span class="hl2"><span class="lk2">${I.LOCK}</span><span>${T(d.name)}<small class="s need2">${byId(DIFFICULTIES, q.difficulty).name[0]}${byId(DIFFICULTIES, q.difficulty).name.slice(1).toLowerCase()} ${me.escapes[q.difficulty] ?? 0}/${q.escapes}</small></span></span>`}</button>`
    }
    const stepper = (key, name) => `<div class="stepr" data-step="${key}">${T(name)}<button data-d="-1" aria-label="Fewer">${T('-')}</button><output><i>${s[key]}</i></output><button data-d="1" aria-label="More">${T('+')}</button></div>`
    w = el(`<div class="veil"><div class="win cp" role="dialog" aria-modal="true" aria-label="Create party">
      <div class="cph"><span class="ic">${I.BACKPACK}</span>${T('CREATE PARTY')}<button class="btn x2" data-x aria-label="Cancel">${I.CROSS}</button></div>
      <div class="cpb wbx"><div><div class="map" style="background-image:url(${picture})"></div><p class="about s"></p>
        <div class="mh">${T('MODE')}<span class="needm s">${need ? `Escape ${need.needs === 1 ? 'once' : `${need.needs} times`} to unlock ${Math.min(n, need.needs)}/${need.needs}` : ''}</span></div><div class="opts modes">${MODES.map(mode).join('')}</div></div>
        <div>${stepper('size', 'PARTY SIZE')}<div class="dh"><span class="ic">${I.SKULL}</span>${T('DIFFICULTY')}</div><div class="opts diffs">${DIFFICULTIES.map(diff).join('')}</div>${stepper('monsters', 'MONSTERS')}<div class="hint">${coin}${T('2–3 FOR MORE COINS')}</div></div></div>
      <div class="cpf"><span class="auto s"><span class="ic">${I.WATCH}</span><span class="num"></span></span><button class="btn green" data-create>${T('CREATE')}</button></div></div></div>`)
    w.addEventListener('click', click)
    api.cover(true)
    host.append(w)
    paint()
    fit()
    addEventListener('resize', fit)
    tick()
    timer = setInterval(tick, 100)
    sound('open')
    celebrate(me)
    api.onOpen('create')
  }

  // Shrinks the whole window until everything fits: CREATE, the timer and X never scroll away.
  function fit() {
    if (!w) return
    const box = w.querySelector('.cp')
    box.style.fontSize = ''
    const veil = w.getBoundingClientRect()
    const cs = getComputedStyle(w)
    const space = veil.height - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom)
    box.style.maxHeight = 'none'
    const base = parseFloat(getComputedStyle(box).fontSize)
    let k = 1
    for (let i = 0; i < 9 && box.offsetHeight > space + 1; i++) { k *= Math.max(0.86, space / box.offsetHeight); box.style.fontSize = `${base * k}px` }
    box.style.maxHeight = ''
    box.querySelector('.cpb').style.overflowY = box.offsetHeight > space + 1 ? 'auto' : ''
  }

  // The stages of the world being looked at: stars, locks, the chosen one.
  function paintStages() {
    const me = save()
    const q = WORLDS[world]
    const list = STAGES.filter((t) => t.world === world)
    w.querySelector('.map').style.setProperty('--tint', q.tint ? `${q.tint}` : 'transparent')
    w.querySelector('.map').innerHTML = `<div class="cap"><button data-world="-1" aria-label="Previous world" ${world ? '' : 'disabled'}>${T('&lt;')}</button>${T(`${world + 1}. ${q.name}`)}<button data-world="1" aria-label="Next world" ${world < WORLDS.length - 1 ? '' : 'disabled'}>${T('&gt;')}</button></div>
      <div class="stgs" style="--n:${PER_WORLD}">${list.map((t) => {
        const ok = stageUnlocked(me, t.n)
        const st = me.stages?.[t.n]?.s ?? 0
        return `<button class="opt stg ${ok ? '' : 'lk'} ${t.n === s.stage ? 'sel' : ''} ${t.finale ? 'fin' : ''}" data-stage="${t.n}" aria-pressed="${t.n === s.stage}" aria-label="Stage ${t.code}, ${t.title}${ok ? `, ${countStars(st)} of 3 stars` : ', locked'}">${ok ? T(t.code) : `<span class="lk2">${I.LOCK}</span>`}<i>${[1, 2, 4].map((b) => `<b class="${st & b ? 'on' : ''}">★</b>`).join('')}</i></button>`
      }).join('')}</div>`
  }
  function aboutStage(n) {
    const t = stageOf(n)
    const me = save()
    if (!stageUnlocked(me, n)) {
      const need = starsNeeded(n) - totalStars(me)
      return need > 0 && t.finale ? `${t.code} is a finale: ${need} more star${need > 1 ? 's' : ''} and stage ${stageOf(n - 1).code} open it.` : `Clear stage ${stageOf(n - 1).code} first.`
    }
    const best = me.stages?.[n]?.b
    return `${t.title}: beat ${clock(t.par * 1000).slice(0, 5)}${best ? `, your best ${clock(best).slice(0, 5)}` : ''}`
  }

  function tick() {
    const left = Math.max(0, Math.ceil((ends - performance.now()) / 1000))
    const e = w?.querySelector('.auto .num')
    if (!e) return
    const text = sent ? 'Creating…' : `Auto-create in ${left}s`
    if (e.textContent === text) return
    e.textContent = text
    w.querySelector('.auto').classList.toggle('hot', left <= 3 && !sent)
    if (left <= 3 && left > 0 && !sent) sound('tick')
  }

  function paint(changed) {
    const least = stageOf(s.stage).monsters ?? 1 // deeper stages have more of them
    if (s.monsters < least) { s.monsters = least; w.querySelector('[data-step="monsters"] output').innerHTML = `<i>${least}</i>` }
    const d = byId(DIFFICULTIES, s.difficulty)
    const m = byId(MODES, s.mode)
    if (!changed || changed === 'stage') paintStages()
    w.querySelector('.about').textContent = !changed || changed === 'stage' ? aboutStage(s.stage) : m.about && changed === 'mode' ? m.about : m.about && s.mode !== 'standard' && changed !== 'difficulty' ? m.about : d.about
    for (const b of w.querySelectorAll('[data-mode]')) { b.classList.toggle('sel', b.dataset.mode === s.mode); b.setAttribute('aria-pressed', b.dataset.mode === s.mode) }
    for (const b of w.querySelectorAll('[data-difficulty]')) { b.classList.toggle('sel', b.dataset.difficulty === s.difficulty); b.setAttribute('aria-pressed', b.dataset.difficulty === s.difficulty) }
    for (const [key, lim] of [['size', PARTY], ['monsters', { ...MONSTERS, min: least }]]) {
      const [a, b] = w.querySelectorAll(`[data-step="${key}"] button`)
      a.disabled = s[key] <= lim.min
      b.disabled = s[key] >= lim.max
    }
  }
  function set(key, value) {
    s[key] = value
    net.send(H2S.draft, s)
    paint(key)
  }

  function click(e) {
    const b = e.target.closest('button')
    if (!b || !w || sent) return
    if ('x' in b.dataset) return cancel()
    if ('create' in b.dataset) return create()
    const step = b.closest('[data-step]')?.dataset.step
    if (step) {
      const dir = Number(b.dataset.d)
      set(step, s[step] + dir)
      const out = b.closest('[data-step]').querySelector('output')
      out.innerHTML = `<i style="--d:${dir}">${s[step]}</i>`
      return sound('select')
    }
    const { mode, difficulty } = b.dataset
    if (b.dataset.world) {
      world = Math.max(0, Math.min(WORLDS.length - 1, world + Number(b.dataset.world)))
      paintStages()
      w.querySelector('.about').textContent = WORLDS[world].about
      return sound('select')
    }
    if (b.dataset.stage) {
      const n = Number(b.dataset.stage)
      if (!stageUnlocked(save(), n)) {
        w.querySelector('.about').textContent = aboutStage(n)
        sound('locked')
        return again(b, 'shake')
      }
      set('stage', n)
      again(w.querySelector(`[data-stage="${n}"]`), 'pick')
      return sound('select')
    }
    if (b.classList.contains('lk')) {
      sound('locked')
      again(b, 'shake')
      return again(mode ? w.querySelector('.needm') : b.querySelector('.need2'), 'hi')
    }
    if (mode) set('mode', mode)
    if (difficulty) set('difficulty', difficulty)
    again(b, 'pick')
    sound('select')
  }
  function create() {
    if (sent) return // a second press does nothing
    sent = true
    w.querySelector('[data-create]').disabled = true
    tick()
    sound('click')
    if (!net.send(H2S.create, s)) close('offline')
  }
  function cancel() {
    if (!w) return
    net.send(H2S.cancel)
    close('cancelled')
  }
  function close(reason, quiet = false) {
    if (!w) return
    clearInterval(timer)
    removeEventListener('resize', fit)
    const v = w
    w = null
    v.classList.add('out')
    v.style.pointerEvents = 'none'
    setTimeout(() => v.remove(), quiet ? 0 : 130)
    if (quiet) return
    if (reason !== 'created') sound('close')
    api.cover(false)
    api.onClose('create')
  }

  // Unlocked since the window was last open: a short party on the button.
  function celebrate(me) {
    const open = [...MODES.filter((m) => m.needs && modeUnlocked(me, m.id)), ...DIFFICULTIES.filter((d) => d.needs && difficultyUnlocked(me, d.id))].map((x) => x.id)
    let seen = []
    try { seen = JSON.parse(localStorage.getItem(SEEN) ?? '[]') } catch { /* first time */ }
    const fresh = open.filter((id) => !seen.includes(id))
    try { localStorage.setItem(SEEN, JSON.stringify(open)) } catch { /* shown again next time */ }
    if (!fresh.length) return
    setTimeout(() => {
      if (!w) return
      sound('unlock')
      fresh.forEach((id) => again(w.querySelector(`[data-mode="${id}"], [data-difficulty="${id}"]`), 'fresh'))
      api.toast(`Unlocked: ${fresh.map((id) => (byId(MODES, id) ?? byId(DIFFICULTIES, id)).name).join(', ')}!`, 'good')
    }, 420)
  }

  return { open, close, cancel, get isOpen() { return !!w }, get settings() { return s } }
}
