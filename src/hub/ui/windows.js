// All windows except Create Party. One is open at a time; each is a function that draws itself
// from the save, and is drawn again when the save changes.
import { DIFFICULTIES, GIFTS, LOADOUT, MODES, SEASON, SHOP, STYLES, STYLE_KINDS, TOOLS, UPGRADES, VIDEO_COINS, applied, byId, toolText, upgradePrice } from '../shared/config.js'
import { LAST_STAGE, WORLDS, STAGES, countStars, highestCleared, nextStage, stageCoins, stageOf, totalStars } from '../../shared/stages.js'
import { TRIAL_MODES, towerCoins, weekOf } from '../../shared/tower.js'
import * as bloxity from '../../core/bloxity.js'
import { batterySaver, setBatterySaver } from '../../core/quality.js'
import * as platform from '../platform.js'
import { setSetting, settings } from '../settings.js'
import { clock, hours } from '../world/boards.js'
import { T, again, coin, el, esc, flyCoins, fmt } from './dom.js'
import * as I from './icons.js'

const price = (n) => `${coin}${T(fmt(n))}`
const buyButton = (store, n, data, label = '') => (store.coins >= n
  ? `<button class="btn green" data-buy="${data}" data-price="${n}">${label ? T(label) : ''}${price(n)}</button>`
  : `<button class="btn need" data-buy="${data}" data-price="${n}">${T('NEED')}${coin}${T(`${fmt(n - store.coins)} MORE`)}</button>`)
const REASON = { coins: 'Not enough coins yet. Escape to earn more!', busy: 'One moment, still working on it.', error: 'The shop did not answer. Nothing was charged.', offline: 'Not connected. Nothing was charged.', locked: 'That is still locked.', owned: 'You already own this.', claimed: 'Already collected.', full: 'All slots are full. Remove a tool first.' }

export function createWindows(root, api) {
  const { store, sound, net } = api
  const host = root.querySelector('.wins')
  let now = null // { id, veil, spec }
  let busy = false

  // --- What each window shows ----------------------------------------------------------------------
  const V = {
    upgrades: {
      title: 'UPGRADES', icon: I.UP, note: 'Permanent boosts for your tools. Levels are bought in order.',
      body: (s) => `<div class="wb"><div class="grid">${UPGRADES.map((u) => {
        const lv = s.upgrades[u.id] ?? 0
        const lock = u.tool && !(u.tool in s.tools)
        const max = lv >= 3
        const tool = u.tool && byId(TOOLS, u.tool).name
        return `<div class="card up ${lock ? 'off' : ''}" data-card="${u.id}"><div class="top"><span class="ic">${I.UPGRADE_ICON[u.id]}${lock ? `<span class="lock">${I.LOCK}</span>` : ''}</span><div><h3 class="t">${u.name}</h3><p class="s">${u.text}</p></div></div>
          <div class="lv"><span class="pillt">LV ${lv}/3</span>${[0, 1, 2].map((i) => `<i class="${i < lv ? 'f' : ''}"></i>`).join('')}</div>
          <div class="nx"><div><small>NOW</small>${T(u.show(u.values[lv]))}</div><i>&gt;</i><div><small>${max ? 'COMPLETE' : 'NEXT LEVEL'}</small>${T(max ? 'MAX' : u.show(u.values[lv + 1]), 'new')}</div></div>
          ${lock ? `<button class="btn grey" data-locked="tool" data-go="equipment">${T(`UNLOCK ${tool} FIRST`)}</button>` : max ? `<button class="btn teal" disabled>${T('MAX LEVEL')}</button>` : buyButton(store, upgradePrice(lv), `upgrade:${u.id}:${lv}`)}</div>`
      }).join('')}</div></div>`,
    },
    equipment: {
      title: 'EQUIPMENT', icon: I.BACKPACK, note: 'Unlock tools with coins and fill your slots before a run.',
      body: (s) => `<div class="split">${loadout(s)}<div class="wb">${TOOLS.map((t) => tool(s, t)).join('')}</div></div>`,
    },
    inventory: {
      title: 'INVENTORY', icon: I.BACKPACK, note: 'Everything you own. Equip up to your open slots.',
      body: (s) => `<div class="split">${loadout(s)}<div class="wb">${TOOLS.filter((t) => t.id in s.tools).map((t) => tool(s, t)).join('')}${TOOLS.some((t) => !(t.id in s.tools)) ? `<div class="card row2"><span class="ic">${I.LOCK}</span><b class="s">${TOOLS.filter((t) => !(t.id in s.tools)).length} more tools to unlock</b><button class="btn teal" data-go="equipment">${T('SHOW ME')}</button></div>` : ''}</div></div>`,
    },
    shop: {
      title: 'SHOP', icon: I.CART, note: 'Everything here costs coins you earn by playing.',
      body: (s) => `<div class="wb"><div class="grid two">${SHOP.map((d) => {
        const own = (d.id === 'cash2' && s.cash2) || (d.id === 'slot4' && s.slots >= LOADOUT.max)
        return `<div class="card deal ${own ? 'on' : ''}" data-card="${d.id}"><span class="ic">${I.SHOP_ICON[d.id]}</span><div><h3 class="t">${d.name}</h3><p class="s">${d.text}</p></div>${own ? `<button class="btn teal" disabled>${T('OWNED')}</button>` : buyButton(store, d.price, `shop:${d.id}:0`)}</div>`
      }).join('')}
        <div class="card deal"><span class="ic">${I.GIFT}</span><div><h3 class="t">STYLE</h3><p class="s">Grip effects, ropes and finish shows. Just for looks.</p></div><button class="btn teal" data-go="style">${T('OPEN')}</button></div>
        <div class="card deal"><span class="ic">${I.HORN}</span><div><h3 class="t">EQUIPMENT</h3><p class="s">Tools that lure, stun and save.</p></div><button class="btn teal" data-go="equipment">${T('OPEN')}</button></div>
        <div class="card deal"><span class="ic">${I.UP}</span><div><h3 class="t">UPGRADES</h3><p class="s">Permanent boosts, three levels each.</p></div><button class="btn teal" data-go="upgrades">${T('OPEN')}</button></div></div></div>`,
    },
    style: {
      title: 'STYLE', icon: I.GIFT, note: 'Only looks, never an advantage. Your whole team sees them.',
      body: (s) => `<div class="wb">${Object.entries(STYLE_KINDS).map(([kind, name]) => `<p class="lead s" style="margin:0.9em 0 0.6em">${name}</p><div class="grid two">${STYLES.filter((q) => q.kind === kind).map((q) => {
        const own = s.styles.includes(q.id)
        const on = s.wear[kind] === q.id
        return `<div class="card deal ${on ? 'on' : ''}" data-card="${q.id}"><span class="ic sty" style="--c1:${q.colors[0]};--c2:${q.colors[1] ?? q.colors[0]};--c3:${q.colors[2] ?? q.colors[0]}"></span><div><h3 class="t">${q.name}</h3><p class="s">${q.text}</p></div>${own ? `<button class="btn ${on ? '' : 'green'}" data-wear="${kind}:${on ? '' : q.id}">${T(on ? 'TAKE OFF' : 'WEAR')}</button>` : buyButton(store, q.price, `style:${q.id}:0`)}</div>`
      }).join('')}</div>`).join('')}</div>`,
    },
    cash: {
      title: '2X CASH', icon: I.CASH2, slim: true,
      body: (s) => {
        const d = byId(SHOP, 'cash2')
        return `<div class="wb res" data-card="cash2"><span class="ic" style="display:block;width:8.5em;height:8.5em;margin:0 auto 0.4em">${I.CASH2}</span><p class="lead s">Every stage pays <b>double</b>. Yours forever, paid with coins you earned.</p>
        <div class="rows"><div class="card row2"><b class="s">Stage ${stageOf(nextStage(s)).code} now</b>${coin}${T(fmt(stageCoins(nextStage(s), true) * (s.cash2 ? 2 : 1)))}</div>${s.cash2 ? '' : `<div class="card on row2"><b class="s">With 2X Cash</b>${coin}${T(fmt(stageCoins(nextStage(s), true) * 2))}</div>`}</div>
        ${s.cash2 ? `<button class="btn teal big" disabled>${T('ACTIVE')}</button>` : buyButton(store, d.price, 'shop:cash2:0').replace('class="btn', 'class="big btn')}</div>`
      },
    },
    gift: {
      title: 'DAILY GIFT', icon: I.GIFT, slim: true,
      body: (s) => {
        const free = s.giftDay < store.day
        const streak = s.giftDay >= store.day - 1 ? s.giftStreak : 0
        const at = free ? streak : streak - 1 // index of today
        return `<div class="wb"><p class="lead s">${free ? 'Your free coins are ready!' : 'Come back tomorrow for the next gift. Do not break the streak!'}</p><div class="days">${GIFTS.map((n, i) => { const k = Math.min(at, GIFTS.length - 1); return `<div class="card day ${i < k || (!free && i === k) ? 'done' : ''} ${free && i === k ? 'now on' : ''}"><small class="s">Day ${i + 1}${i === GIFTS.length - 1 ? '+' : ''}</small>${coin}${T(`+${n}`)}</div>` }).join('')}</div>
        ${free ? `<button class="btn green big" data-buy="gift::0" data-price="0">${T('COLLECT')}</button>` : `<button class="btn grey big" disabled>${T('COLLECTED')}</button>`}</div>`
      },
    },
    season: {
      title: SEASON.name, icon: I.TROPHY, note: 'Free for everyone.',
      body: (s) => {
        const days = Math.max(0, Math.ceil((SEASON.ends - Date.now()) / 864e5))
        const t = SEASON.tiers
        const last = t[t.length - 1].xp
        return `<div class="wb"><p class="lead s">${days ? `Clear stages to earn Season XP. ${days} day${days === 1 ? '' : 's'} left!` : 'The season is over. You can still collect what you earned.'}</p>
        <div class="bar"><i style="transform:scaleX(${Math.min(1, s.xp / last)})"></i><span class="s num">${fmt(s.xp)} / ${fmt(last)} XP</span></div>
        <div class="tiers">${t.map((r, i) => {
          const done = i < s.tier
          const ready = i === s.tier && s.xp >= r.xp
          return `<div class="card tier ${done ? 'on' : ready ? 'now' : 'off'}" data-card="tier${i}"><span class="tag ${done ? 'on' : ''}" style="right:50%;transform:translateX(50%)">${T(String(i + 1))}</span><div class="ic">${r.coins ? I.COIN : I.PEBBLES}</div>${T(r.coins ? `+${r.coins}` : `+${r.give.pebbles}`)}${done ? `<small class="s">Collected</small>` : ready ? `<button class="btn green" data-buy="season::${i}" data-price="0">${T('COLLECT')}</button>` : `<small class="s">${fmt(r.xp)} XP</small>`}</div>`
        }).join('')}</div>
        <p class="lead s" style="margin-top:1.2em">Every stage: +${SEASON.xp.escape} XP. Every minute online: +${SEASON.xp.minute} XP.</p></div>`
      },
    },
    stats: {
      title: 'STATS', icon: I.STATS, note: 'Your record so far.',
      body: (s) => {
        const q = store.stats
        return `<div class="wb"><div class="sgrid">${[['Highest stage', highestCleared(s) ? stageOf(highestCleared(s)).code : '-'], ['Stars', `${totalStars(s)}/${LAST_STAGE * 3}`], ['Tower this week', s.tower.week === weekOf(Date.now()) && s.tower.best ? `Floor ${s.tower.best}` : '-'], ['Challenges', `${s.trials.length}/${WORLDS.length * TRIAL_MODES.length}`], ['Escapes', q.escapes], ['Runs', s.runs], ['Time played', hours(q.seconds)], ['Rescues', q.rescues], ['Easy', s.escapes.easy], ['Normal', s.escapes.normal], ['Hard', s.escapes.hard], ['Times caught', q.caught]].map(([k, v]) => `<div class="card"><small class="s">${k}</small><div>${T(typeof v === 'number' ? fmt(v) : v)}</div></div>`).join('')}</div>
        <p class="lead s" style="margin:1.4em 0 0.7em">Worlds</p><div class="rows">${WORLDS.map((w, i) => { const l = STAGES.filter((t) => t.world === i); const done = l.filter((t) => s.stages[t.n]).length; return `<div class="card ${done ? '' : 'off'} row2"><span class="ic">${done === l.length ? I.TROPHY : I.DOOR}</span><b class="s">${i + 1}. ${w.name}<small>${done}/${l.length} stages</small></b>${T(`${l.reduce((k, t) => k + countStars(s.stages[t.n]?.s), 0)}/${l.length * 3} ★`, 'num')}</div>` }).join('')}</div>
        ${platform.hidesDuplicates() ? `<p class="lead s" style="margin:1.4em 0 0.7em">Comfort</p><div class="rows">${calmRow()}</div>` : ''}
        ${store.kept ? '' : `<p class="lead s" style="margin-top:1.2em">You are a guest: progress lasts until you leave. Sign in on Bloxity to keep it.</p>`}</div>`
      },
    },
    settings: {
      title: 'SETTINGS', icon: I.GEAR, slim: true,
      body: () => `<div class="wb"><div class="rows">
        ${range('music', I.NOTE, 'Music', 0, 100, 1, (v) => v)}${range('sfx', I.SOUND, 'Sound effects', 0, 100, 1, (v) => v)}
        <div class="card row2"><span class="ic">${I.MONITOR}</span><b class="s">Graphics<small>Auto keeps it smooth</small></b><span class="seg">${['Auto', 'Low', 'Medium', 'High'].map((q) => `<button data-q="${q}" class="${settings.quality === q ? 'sel' : ''}" aria-pressed="${settings.quality === q}">${T(q === 'Medium' ? 'MED' : q.toUpperCase())}</button>`).join('')}</span></div>
        ${range('sensitivity', I.MOUSE, 'Camera speed', 0.2, 3, 0.1, (v) => Number(v).toFixed(1))}${calmRow()}</div></div>`,
    },
    friends: {
      title: 'INVITE', icon: I.FRIENDS, slim: true,
      body: () => `<div class="wb"><p class="lead s">Friends who open your link land in this room.</p><div class="rows"><div class="card row2"><span class="ic">${I.PLUS}</span><b class="s">Your room link</b><button class="btn green" data-act="copy">${T('COPY LINK')}</button></div><div class="flist"><p class="lead s">Looking for friends…</p></div></div></div>`,
      async ready(w) {
        const box = w.querySelector('.flist')
        const list = (await platform.friends()).sort((a, b) => Number(b.presence?.status !== 'offline') - Number(a.presence?.status !== 'offline')).slice(0, 40)
        if (!box.isConnected) return
        box.className = 'rows flist'
        box.innerHTML = list.length ? list.map((f) => `<div class="card row2">${f.pfp && /^https:/.test(f.pfp) ? `<img class="pfp" alt="" src="${esc(f.pfp)}">` : '<span class="pfp"></span>'}<b class="s">${esc(f.displayName || f.username)}<small>${{ online: 'Online', 'in-game': `Playing ${esc(f.presence?.gameName || 'a game')}`, away: 'Away' }[f.presence?.status] ?? 'Offline'}</small></b><button class="btn teal" data-invite="${esc(f._id)}">${T('INVITE')}</button></div>`).join('')
          : `<p class="lead s">${bloxity.authState.user ? 'No friends here yet. Share the link!' : platform.canLogin() ? 'Sign in to Bloxity to see your friends.' : 'Your Bloxity friends show up here.'}</p>${!bloxity.authState.user && platform.canLogin() ? `<button class="btn green big" data-act="login">${T('SIGN IN')}</button>` : ''}`
      },
    },
    coins: {
      title: 'EARN COINS', icon: I.COIN, slim: true,
      body: (s) => `<div class="wb"><p class="lead s">Coins are earned by playing. They are never sold.</p><div class="rows">
        ${earn(I.DOOR, `Clear stage ${stageOf(nextStage(s)).code}`, `${DIFFICULTIES.map((d) => `${d.name[0] + d.name.slice(1).toLowerCase()} +${Math.round(stageCoins(nextStage(s), true) * d.coins)}`).join(', ')}. New stages pay most, and every new star +15`)}
        ${earn(I.UP, 'Endless Tower', `Opens after stage 2-6. Every floor pays more: +${towerCoins(1)}, +${towerCoins(2)}, +${towerCoins(3)}...`)}
        ${earn(I.TROPHY, 'World challenges', 'Clear a finale in Hyper, Red Light and Chained')}
        ${earn(I.SKULL, 'Add monsters', 'Two or three monsters pay more coins')}
        ${earn(I.GIFT, 'Daily gift', s.giftDay < store.day ? 'Ready now!' : 'Collected. Back tomorrow!', `<button class="btn ${s.giftDay < store.day ? 'green' : 'grey'}" data-go="gift">${T('OPEN')}</button>`)}
        ${earn(I.TROPHY, SEASON.name, 'Coins and pebbles for playing', `<button class="btn teal" data-go="season">${T('OPEN')}</button>`)}
        ${bloxity.canWatchAd() ? earn(I.VIDEO, 'Watch a video', `+${VIDEO_COINS} coins`, `<button class="btn gold" data-act="video">${T('WATCH')}</button>`) : ''}
        ${s.cash2 ? '' : earn(I.CASH2, '2X Cash', 'Doubles every escape, forever', `<button class="btn teal" data-go="cash">${T('OPEN')}</button>`)}</div></div>`,
    },
    result: {
      title: 'RUN OVER', icon: I.TROPHY, slim: true, titleOf: () => (store.shown?.result === 'tower' ? 'TOWER RUN OVER' : store.shown?.result === 'escaped' ? `${stageOf(store.shown.stage)?.code ?? ''} CLEARED!` : store.shown?.result === 'caught' ? 'CAUGHT!' : 'BACK SAFE'),
      body: () => {
        const r = store.shown
        if (r.result === 'tower') return `<div class="wb res">${r.best ? '<p class="lead s" style="color:#ffe27a">Your best this week!</p>' : ''}<div class="t h num">FLOOR ${r.floor}</div>
          <div class="rows" style="margin-top:1em"><div class="card row2"><span class="ic">${I.COIN}</span><b class="s">Coins earned</b>${T(`+${fmt(r.coins)}`)}</div></div><button class="btn green big" data-act="close">${T('NICE!')}</button></div>`
        const d = byId(DIFFICULTIES, r.difficulty)
        const ok = applied(r)
        const missing = [!ok.mode && 'mode', !ok.difficulty && 'difficulty', !ok.monsters && 'monster count'].filter(Boolean)
        return `<div class="wb res">${r.result === 'escaped' ? `<div class="res3" role="img" aria-label="${countStars(r.stars)} of 3 stars">${[1, 2, 4].map((b) => `<span class="${r.stars & b ? 'on' : r.had & b ? 'old' : ''}">★</span>`).join('')}</div>` : ''}${r.best ? `<p class="lead s" style="color:#ffe27a">New best time!</p>` : ''}${r.ms ? `<div class="t h num">${clock(r.ms)}</div>` : `<p class="lead s">${r.result === 'caught' ? 'The monster got you. Try a tool next time!' : 'You left before the finish.'}</p>`}
        <div class="rows" style="margin-top:1em"><div class="card row2"><span class="ic">${I.COIN}</span><b class="s">Coins earned</b>${T(`+${fmt(r.coins)}`)}</div>${r.trial ? `<div class="card on row2"><span class="ic">${I.TROPHY}</span><b class="s">World challenge!</b>${T(`+${fmt(r.trial)}`)}</div>` : ''}<div class="card row2"><span class="ic">${I.SKULL}</span><b class="s">${stageOf(r.stage)?.code ?? ''} ${stageOf(r.stage)?.title ?? ''}<small>${byId(MODES, r.mode)?.label ?? ''} · ${r.monsters} monster${r.monsters > 1 ? 's' : ''}</small></b><span class="t" style="color:${d?.color}">${d?.name}</span></div></div>
        ${missing.length ? `<p class="lead s" style="margin-top:1em">This ${missing.join(' and ')} is not in the runs yet: it played like a standard one, without bonus or best time.</p>` : ''}
        <button class="btn green big" data-act="close">${T('NICE!')}</button></div>`
      },
    },
  }
  const earn = (icon, name, text, btn = '') => `<div class="card row2"><span class="ic">${icon}</span><b class="s">${name}<small>${text}</small></b>${btn}</div>`
  const range = (key, icon, name, a, b, step, show) => `<div class="card row2"><span class="ic">${icon}</span><b class="s">${name}</b><input type="range" aria-label="${name}" data-set="${key}" min="${a}" max="${b}" step="${step}" value="${settings[key]}" style="--v:${((settings[key] - a) / (b - a)) * 100}%">${T(show(settings[key]), 'num out')}</div>`
  const calmRow = () => `<div class="card row2"><span class="ic">${I.WATCH}</span><b class="s">Battery saver<small>30 pictures a second: cooler phone, longer play</small></b><button class="sw" role="switch" data-act="saver" aria-checked="${batterySaver()}" aria-label="Battery saver"></button></div><div class="card row2"><span class="ic">${I.EYE}</span><b class="s">Reduced motion<small>No shaking, zooming or flicker</small></b><button class="sw" role="switch" data-act="calm" aria-checked="${settings.calm}" aria-label="Reduced motion"></button></div>`

  function loadout(s) {
    const used = s.loadout.length
    const out = []
    for (let i = 0; i < LOADOUT.max; i++) {
      const id = s.loadout[i]
      const t = id && byId(TOOLS, id)
      if (t) {
        const n = s.tools[id] ?? 0
        out.push(`<div class="card slot"><span class="ic">${I.TOOL_ICON[id]}</span><div>${T(t.name)}<small class="${t.endless || n ? '' : 'red'}">${t.endless ? 'NEVER RUNS OUT' : n ? `${fmt(n)} LEFT` : 'NONE LEFT'}</small></div><button class="btn" data-unequip="${id}" aria-label="Remove ${t.name}">${I.CROSS.replace('<svg', '<svg style="width:2em;height:2em"')}</button></div>`)
      } else if (i < s.slots) out.push(`<div class="card slot empty">${T('EMPTY SLOT')}<p class="s">Press EQUIP on a tool to add it</p></div>`)
      else out.push(`<div class="card slot off empty" data-card="slot4"><div style="display:flex;align-items:center;gap:0.6em;flex:none"><span style="width:2.8em;height:2.8em">${I.LOCK}</span>${T(`SLOT ${i + 1}`)}</div>${buyButton(store, LOADOUT.slotPrice, 'shop:slot4:0').replace('class="btn', 'class="wide btn')}</div>`)
    }
    return `<div class="wb load"><h2 class="t">YOUR LOADOUT</h2><p class="s">${used} of ${s.slots} slots used</p><div class="slots">${out.join('')}</div></div>`
  }
  function tool(s, t) {
    const own = t.id in s.tools
    const on = s.loadout.includes(t.id)
    const n = s.tools[t.id] ?? 0
    const chips = `${own && !t.endless ? `<span class="pillt ${n ? '' : 'red'}">${fmt(n)} LEFT</span>` : ''}<span class="pillt">${t.endless ? 'NEVER RUNS OUT' : 'NO CARRY LIMIT'}</span>${t.perRoom ? `<span class="pillt">${t.perRoom} / ROOM</span>` : ''}`
    const act = own
      ? `${on ? `<button class="btn" data-unequip="${t.id}">${T('REMOVE')}</button>` : `<button class="btn green" data-equip="${t.id}">${T('EQUIP')}</button>`}${t.refill ? `<span class="buyl t">BUY ${t.id === 'pebbles' ? 'PEBBLES' : 'USES'}</span><div class="row">${t.refill.map(([k, c], i) => `<button class="btn ${store.coins >= c ? 'green' : ''}" data-buy="refill:${t.id}:${i}" data-price="${c}">${T(`+${k}`)}${price(c)}</button>`).join('')}</div>` : ''}`
      : `${buyButton(store, t.price, `tool:${t.id}:0`, store.coins >= t.price ? 'UNLOCK' : '')}<small class="s">${t.endless ? 'Yours forever once unlocked' : `Comes with ${t.uses} free uses`}<br>Earn coins by escaping</small>`
    return `<div class="card eq ${own ? (on ? 'on' : '') : 'off'}" data-card="${t.id}"><span class="tag ${own ? (on ? 'on' : 'own') : ''}">${T(own ? (on ? 'EQUIPPED' : 'OWNED') : 'LOCKED')}</span><span class="ic">${I.TOOL_ICON[t.id]}${own ? '' : `<span class="lock">${I.LOCK}</span>`}</span><div class="mid"><h3 class="t">${t.name}</h3><p class="s">${toolText(t, s.upgrades)}</p><div class="chips">${chips}</div></div><div class="act">${act}</div></div>`
  }

  // --- Opening and closing -------------------------------------------------------------------------------
  function draw(first) {
    if (!now) return
    const w = now.veil.querySelector('.win')
    const s = store.save
    const spec = now.spec
    const old = [...w.querySelectorAll('.wb, .split')].map((e) => e.scrollTop)
    w.querySelector('.content').innerHTML = s || spec === V.settings || spec === V.friends ? spec.body(s ?? {}) : `<div class="wb"><p class="lead s">${net.status === 'offline' ? 'No connection to the hub server. Trying again…' : 'Loading your save…'}</p></div>`
    ;[...w.querySelectorAll('.wb, .split')].forEach((e, i) => { e.scrollTop = old[i] ?? 0 })
    api.counter.paint()
    if (first || spec === V.friends) spec.ready?.(w)
  }
  function open(id) {
    const spec = V[id]
    if (!spec) return
    if (now) close(true)
    const title = spec.titleOf?.() ?? spec.title
    const veil = el(`<div class="veil"><div class="win ${spec.slim ? 'slim' : ''}" role="dialog" aria-modal="true" aria-label="${title}"><div class="wt"><span class="ic">${spec.icon}</span>${T(title)}</div><button class="x" aria-label="Close">${I.CROSS}</button>
      <div class="wh"><p class="s">${spec.note ?? ''}</p><button class="wallet" data-go="coins" aria-label="Ways to earn coins">${coin}<b class="num"></b><span class="plus">${I.PLUS}</span></button></div><div class="content" style="display:contents"></div></div></div>`)
    now = { id, veil, spec }
    api.cover(true)
    host.append(veil)
    draw(true)
    sound('open')
    let down = null
    veil.addEventListener('pointerdown', (e) => { down = e.target })
    veil.addEventListener('click', (e) => {
      if (e.target.closest('.x') || (e.target === veil && down === veil)) return close()
      onClick(e)
    })
    veil.addEventListener('input', (e) => {
      const k = e.target.dataset.set
      if (!k) return
      const v = Number(e.target.value)
      setSetting(k, v)
      e.target.style.setProperty('--v', `${((v - e.target.min) / (e.target.max - e.target.min)) * 100}%`)
      e.target.parentElement.querySelector('.out').textContent = k === 'sensitivity' ? v.toFixed(1) : v
    })
    veil.addEventListener('change', (e) => { if (e.target.dataset.set === 'sfx') sound('coin') })
    api.onOpen(id)
  }
  function close(quiet = false) {
    if (!now) return
    const { veil, id } = now
    now = null
    if (quiet) veil.remove()
    else {
      veil.classList.add('out')
      veil.style.pointerEvents = 'none'
      setTimeout(() => veil.remove(), 130)
      sound('close')
      api.cover(false)
      api.onClose(id)
    }
  }

  async function onClick(e) {
    const b = e.target.closest('button')
    if (!b || b.disabled) return
    const d = b.dataset
    if (d.locked) { sound('locked'); again(b, 'shake'); await new Promise((r) => setTimeout(r, 260)); if (now?.veil.contains(b)) open(d.go); return }
    if (d.go) { sound('click'); return open(d.go) }
    if (d.q) { sound('select'); setSetting('quality', d.q); return draw() }
    if (d.buy) return buy(b, d)
    if (d.equip || d.unequip) return equip(b, d.equip, d.unequip)
    if (d.wear !== undefined) {
      const [kind, id] = d.wear.split(':')
      sound('click')
      b.disabled = true
      const a = await api.ask('wear', { kind, id })
      if (!a.ok) { sound('error'); api.toast(REASON[a.reason] ?? 'That did not work.', 'bad') }
      return draw()
    }
    if (d.invite) {
      sound('click')
      b.disabled = true
      const ok = await platform.invite(d.invite)
      b.innerHTML = T(ok ? 'SENT!' : 'TRY AGAIN')
      sound(ok ? 'join' : 'error')
      if (!ok) b.disabled = false
      return
    }
    if (d.act === 'close') return close()
    if (d.act === 'saver') { setBatterySaver(!batterySaver()); b.setAttribute('aria-checked', batterySaver()); return sound('select') }
    if (d.act === 'calm') { setSetting('calm', !settings.calm); b.setAttribute('aria-checked', settings.calm); return sound('select') }
    if (d.act === 'login') return platform.login()
    if (d.act === 'copy') {
      const link = platform.inviteLink(net.address())
      let ok = true
      try { await navigator.clipboard.writeText(link) } catch { ok = false }
      if (ok) { b.innerHTML = T('COPIED!'); sound('coin') } else window.prompt('Your room link', link)
      return
    }
    if (d.act === 'video') {
      sound('click')
      close()
      const r = await bloxity.watchAd('coins')
      if (r?.status === 'completed' && r.rewardToken) net.send('video', { token: r.rewardToken })
      else api.toast('No video right now. Try again later.')
    }
  }

  const refuse = (b, reason) => { sound('error'); again(b, 'shake'); if (REASON[reason]) api.toast(REASON[reason], 'bad') }
  async function buy(b, d) {
    if (busy) return
    if (store.coins < Number(d.price)) { refuse(b, 'coins'); return again(now.veil.querySelector('.wallet'), 'shake') }
    const [kind, id, i] = d.buy.split(':')
    busy = true
    b.style.filter = 'brightness(0.8)'
    const a = await api.ask('buy', { kind, id, i: Number(i) })
    busy = false
    b.style.filter = ''
    if (!a.ok) { if (a.save) draw(); return refuse(b, a.reason) }
    const card = kind === 'season' ? `tier${i}` : id
    const from = b.isConnected ? b.getBoundingClientRect() : null
    if (a.gained > 0) {
      sound('buy')
      const ghost = el('<i style="position:fixed"></i>')
      if (from) { Object.assign(ghost.style, { left: `${from.left}px`, top: `${from.top}px`, width: `${from.width}px`, height: `${from.height}px` }); root.append(ghost) }
      flyCoins(root, ghost, api.purse(), 9, () => { sound('coin'); api.bump() })
      setTimeout(() => ghost.remove(), 60)
    } else sound(kind === 'tool' || kind === 'shop' ? 'unlock' : kind === 'season' ? 'buy' : kind === 'refill' ? 'coin' : 'buy')
    draw()
    again(now?.veil.querySelector(`[data-card="${card}"]`), 'win1')
    if (kind !== 'refill') api.celebrate(kind)
  }
  async function equip(b, on, off) {
    if (busy) return
    const s = store.save
    if (on && s.loadout.length >= s.slots) return refuse(b, 'full')
    busy = true
    const a = await api.ask('loadout', { tools: on ? [...s.loadout, on] : s.loadout.filter((t) => t !== off) })
    busy = false
    if (!a.ok) return refuse(b, a.reason)
    sound(on ? 'select' : 'close')
    draw()
    if (on) again(now?.veil.querySelector(`[data-card="${on}"]`), 'win1')
  }

  return {
    open, close, draw,
    get id() { return now?.id ?? '' },
    result() { V.result.title = V.result.titleOf(); open('result') },
  }
}
