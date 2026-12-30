// Connection to the hub room. Inside Bloxity always through its matchmaker (never a fixed
// address); in local development VITE_SERVER_URL or ?server=ws://... A lost connection comes back by itself.
import { Client } from '@colyseus/sdk'
import * as bloxity from '../../core/bloxity.js'
import { REFUSED, joinAny, joinOne } from '../../core/relay.js'
import { packPose } from '../../shared/protocol.js'
import { HUB_ROOM } from '../shared/config.js'
import { H2S } from '../shared/protocol.js'

const DEV = import.meta.env.DEV
export function localServer() {
  if (!DEV) return ''
  const asked = new URLSearchParams(location.search).get('server')
  return asked === 'sdk' ? '' : asked || import.meta.env.VITE_SERVER_URL || ''
}
const HOME = 'hof.hub.room' // the hub room a party came from, to meet again after the run

export function createNet({ options, wanted = '' }) {
  const handlers = new Map()
  let stopped = false
  let attempt = 0
  let timer = 0
  const net = {
    room: null, id: '', joined: null, status: 'connecting', foreign: null,
    on(type, fn) { (handlers.get(type) ?? handlers.set(type, []).get(type)).push(fn); return net },
    send(type, data = {}) {
      if (net.status !== 'online' || !net.room) return false
      net.room.send(type, data)
      return true
    },
    start: () => void connect(),
    // Leaves for good. The promise resolves once the server knows.
    async stop() {
      stopped = true
      clearTimeout(timer)
      const r = net.room
      net.room = null
      handlers.clear()
      if (r) { r.reconnection.enabled = false; await Promise.race([r.leave(true), new Promise((d) => setTimeout(d, 700))]).catch(() => {}) }
    },
  }
  const emit = (type, data) => handlers.get(type)?.forEach((fn) => {
    try { fn(data) } catch (err) { console.error(`[hub net] ${type}`, err) }
  })
  const status = (s) => { if (net.status !== s) { net.status = s; emit('status', s) } }

  async function byId(id, opts) {
    const local = localServer()
    if (local) { net.joined = null; return new Client(local).joinById(id, opts) }
    net.joined = await joinOne(id, options, { stopped: () => stopped })
    return net.joined.room
  }
  async function join() {
    const opts = options()
    let home = ''
    try { home = sessionStorage.getItem(HOME) ?? ''; sessionStorage.removeItem(HOME) } catch { /* no storage */ }
    if (attempt === 0) for (const id of [wanted, home]) {
      if (!id) continue
      try {
        const room = await byId(id, opts)
        if (room.name === HUB_ROOM) return room
        // A friend's invite can name a run that is already going: go there instead.
        await room.leave(true)
        if (id === wanted) { net.foreign = id; emit('foreign', id); throw STOP }
      } catch (err) {
        if (err === STOP) throw err // else gone or full: normal matchmaking
        if (err?.code === REFUSED) emit('busy') // that team is already in a run (HallRoom REFUSED)
      }
    }
    const local = localServer()
    if (local) { net.joined = null; return new Client(local).joinOrCreate(HUB_ROOM, opts) }
    if (!bloxity.canResolveServer()) throw new Error('no game server configured')
    net.joined = await joinAny(HUB_ROOM, options, () => stopped)
    return net.joined.room
  }
  async function connect() {
    if (stopped) return
    status(attempt ? 'reconnecting' : 'connecting')
    try {
      const room = await join()
      if (stopped) return void room.leave(true)
      attempt = 0
      bind(room)
    } catch (err) {
      if (stopped || err === STOP) return
      attempt++
      if (attempt === 1) console.info('[hub net] no server yet:', err?.message ?? err)
      // Through the matchmaker one attempt is a whole minute of trying (relay.js).
      if (attempt > 2 || !localServer()) status('offline')
      timer = setTimeout(connect, Math.min(12000, 900 * 1.7 ** attempt) * (0.8 + Math.random() * 0.4))
    }
  }
  function bind(room) {
    net.room = room
    net.id = room.sessionId
    room.reconnection.enabled = true
    room.reconnection.maxRetries = 10
    room.reconnection.maxDelay = 2500
    room.onMessage('*', (type, data) => emit(type, data))
    room.onStateChange((s) => emit('state', s))
    room.onDrop(() => status('reconnecting'))
    room.onReconnect(() => { status('online'); bloxity.updateRoom(net.address()); emit('back') })
    room.onError((code, m) => console.warn('[hub net] room error', code, m))
    room.onLeave(() => {
      if (net.room !== room) return
      net.room = null
      bloxity.updateRoom('')
      emit('left')
      if (stopped) return
      attempt = 1
      status('reconnecting')
      timer = setTimeout(connect, 200 + Math.random() * 1500)
    })
    status('online')
    bloxity.updateRoom(net.address())
    emit('joined', room)
    emit('state', room.state)
  }
  // The name of this room (or another on the same server) that others can join by.
  net.address = (id = net.room?.roomId) => (id ? (net.joined?.relay ? `${net.joined.relay}~${id}` : id) : '')
  net.remember = () => { try { sessionStorage.setItem(HOME, net.address()) } catch { /* no storage */ } }

  let since = 0
  let lastKey = ''
  let still = 0
  net.pose = (dt, p, state) => {
    since += dt
    if (since < 1 / 12) return
    since = Math.min(since - 1 / 12, 1 / 12)
    const m = packPose(p, p.yaw, state, p.speed, performance.now())
    const key = m.slice(0, 6).join()
    still = key === lastKey ? still + 1 : 0
    lastKey = key
    if (still > 3 && still % 12) return
    net.send(H2S.pose, m)
  }
  return net
}
const STOP = new Error('stop')
