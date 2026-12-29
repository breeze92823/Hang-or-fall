// Everything on screen while playing: the buttons at the edges, coin counter, party panel,
// short messages. The middle of the screen stays free.
import { DIFFICULTIES, SEASON, byId } from '../shared/config.js'
import { PADS } from '../shared/layout.js'
import { PAD } from '../shared/protocol.js'
import { stageOf } from '../../shared/stages.js'
import { Counter, T, again, coin, el, esc } from './dom.js'
import * as I from './icons.js'

const tile = (id, icon, label, a, b, cls = '', extra = '') => `<button class="tile ${cls}" data-open="${id}" style="--a:${a};--b:${b}"><span class="ic">${icon}</span>${T(label, label.length > 7 ? 'small' : '')}${extra}</button>`

export function createHud(root, { open, leave, start, sound, hideDuplicates, store }) {
  const box = root.querySelector('.hud-in')
  box.append(...el(`<div>
    <div class="hl">${tile('shop', I.CART, 'SHOP', '#ffb84a', '#e8861c')}${tile('inventory', I.BACKPACK, 'INVENTORY', '#4fd0c5', '#1f8f94')}${tile('gift', I.GIFT, 'GIFT', '#b06cf0', '#7034c0', 'gift', '<span class="badge" hidden>1</span>')}</div>
    <div class="hr">${tile('season', I.TROPHY, SEASON.name, '#a862e8', '#6a2fc0', 'big season', `<span class="limited t">LIMITED</span><span class="badge" style="left:-0.6em;right:auto" hidden>!</span>`)}${tile('stats', I.STATS, 'STATS', '#4fd0c5', '#1f8f94', 'stats')}${tile('cash', I.CASH2, '2X CASH', '#4aa6f5', '#2160c4', 'big cash')}${tile('settings', I.GEAR, 'SETTINGS', '#4fd0c5', '#1f8f94', 'set')}</div>
    <button class="invite" data-open="friends">${T('INVITE FRIENDS!')}<span class="plus">${I.PLUS}</span></button>
    <div class="purse" data-open="coins" role="button" tabindex="0" aria-label="Coins">${coin}<b class="num">0</b><span class="plus">${I.PLUS}</span></div>
    <div class="netline" hidden></div><div class="toasts" aria-live="polite"></div></div>`).children)
  const $ = (q) => box.querySelector(q)
  if (hideDuplicates) for (const e of [$('.invite'), $('.set')]) e.remove()
  const click = (e) => {
    const b = e.target.closest('[data-open]')
    if (!b) return
    sound('click')
    open(b.dataset.open)
  }
  box.addEventListener('click', click)
  box.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.dataset.open) click(e) })
  box.addEventListener('pointerover', (e) => { if (e.pointerType === 'mouse' && e.target.closest('.tile, .btn')) sound('hover') })
  const counter = new Counter(() => root.querySelectorAll('.purse b, .wallet b'))

  let panel = null
  let partyKey = ''
  return {
    box, counter,
    purse: () => root.querySelector('.wallet') ?? $('.purse'),
    bump: () => again(root.querySelector('.wallet .c') ?? $('.purse .c'), 'pop'),
    refresh() {
      const s = store.save
      const gift = !!s && s.giftDay < store.day
      $('.gift .badge').hidden = !gift
      const t = s && SEASON.tiers[s.tier]
      $('.season .badge').hidden = !(t && s.xp >= t.xp)
    },
    net(text, bad = true) { const n = $('.netline'); n.hidden = !text; n.textContent = text; n.classList.toggle('info', !bad) },
    toast(text, tone = 'info') {
      const list = $('.toasts')
      for (const o of list.children) if (o.textContent === text) o.remove()
      while (list.children.length >= 3) list.firstChild.remove()
      const e = el(`<div class="toast ${tone}">${esc(text)}</div>`)
      list.append(e)
      setTimeout(() => e.remove(), 3700)
    },
    // The party you are in, or null.
    party(pad, index, own, nameOf) {
      if (!pad || pad.st === PAD.creating) {
        if (panel) { panel.remove(); panel = null; partyKey = ''; box.classList.remove('partying') }
        return
      }
      const names = [...pad.members].map(nameOf)
      const go = pad.st >= PAD.starting
      const solo = PADS[index].kind === 'solo'
      const d = byId(DIFFICULTIES, pad.difficulty)
      const host = pad.host === own && pad.st === PAD.waiting
      const key = `${index}|${pad.st}|${pad.size}|${names}|${host}|${pad.difficulty}|${pad.stage}|${pad.tower}`
      const status = pad.st === PAD.closed ? 'GO!' : `${go ? 'STARTING' : 'WAITING'} ${pad.left}S`
      if (key !== partyKey) {
        const fresh = !panel
        partyKey = key
        const next = el(`<div class="party" ${fresh ? '' : 'style="animation:none"'}><div>${T(solo ? `SOLO · ${d.name}` : `${pad.tower ? 'TOWER' : stageOf(pad.stage)?.code ?? ''} ${d.name} ${names.length}/${pad.size}`)}<div class="names s">${names.map(esc).join(', ')}</div><div class="t st ${go ? 'go' : ''} num"></div></div>
          <div class="bts">${host ? `<button class="btn green" data-do="start">${T('START NOW')}</button>` : ''}<button class="btn" data-do="leave">${T('LEAVE')}</button></div></div>`)
        next.onclick = (e) => {
          const b = e.target.closest('[data-do]')
          if (!b) return
          sound('click')
          b.dataset.do === 'start' ? start() : leave()
        }
        if (panel) panel.replaceWith(next)
        else box.append(next)
        panel = next
        box.classList.add('partying')
      }
      panel.querySelector('.st').textContent = status
    },
    dispose() { counter.stop() },
  }
}
