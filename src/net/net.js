// The connection to the game server. Bloxity's matchmaker picks the server (never a fixed
// address); in local play VITE_SERVER_URL is used. Without a server the game runs offline:
// you can hang, climb and explore, but there are no monsters, coins or other players.
import { Client } from '@colyseus/sdk'
import * as bloxity from '../core/bloxity.js'
import { C2S, packPose } from '../shared/protocol.js'
import { POSE_HZ, ROOM_NAME } from '../shared/rules.js'

const LOCAL = import.meta.env.DEV
// Development only: ?server=ws://... picks another server, ?server=sdk goes through the matchmaker.
const ASKED = LOCAL ? new URLSearchParams(location.search).get('server') : ''
const LOCAL_URL = !LOCAL || ASKED === 'sdk' ? '' : ASKED || import.meta.env.VITE_SERVER_URL
const handlers = new Map() // message type -> [fn]
const statusListeners = new Set()

export const net = {
  room: null,
  id: '', // own session id
  status: 'connecting', // connecting | online | reconnecting | offline (nobody answered)
  ping: 0,
  bytesIn: 0,
  bytesOut: 0,
}

export const onMessage = (type, fn) => {
  const list = handlers.get(type) ?? handlers.set(type, []).get(type)
  list.push(fn)
}
const emit = (type, data) => handlers.get(type)?.forEach((fn) => {
  try {
    fn(data)
  } catch (err) {
    console.error(`[net] ${type}`, err)
  }
})
export const onStatus = (fn) => { statusListeners.add(fn); fn(net.status) }
function setStatus(s) {
  if (net.status === s) return
  net.status = s
  for (const fn of statusListeners) fn(s)
}

let joinOptions = () => ({})
let stopped = false
let attempt = 0
let connecting = false
let relay = ''

export function startNet(options) {
  joinOptions = options
  void connect()
}

async function connect() {
  if (connecting || stopped) return
  connecting = true
  setStatus(attempt ? 'reconnecting' : 'connecting')
  try {
    net.room = await join()
    attempt = 0
    bind(net.room)
  } catch (err) {
    attempt++
    // A cold server can take most of a minute; keep trying, slower and slower.
    if (attempt === 1) console.info('[net] no server yet:', err?.message ?? err)
    setStatus(attempt > 2 && !joinOptions().seat ? 'offline' : 'connecting')
    if (!stopped) setTimeout(connect, Math.min(15000, 1000 * 1.7 ** attempt) * (0.8 + Math.random() * 0.4))
  } finally {
    connecting = false
  }
}

// A run from the hub: this player has a seat in one certain room, with their party. Never put
// them anywhere else; if the room is really gone, 'lost' sends them back to the hub.
async function joinSeat(wanted, options) {
  try {
    if (bloxity.canResolveServer() && !LOCAL_URL) {
      const place = await bloxity.locateRoom(wanted)
      if (!place) throw new Error('room not listed yet')
      relay = place.relayRoomId
      return await new Client(place.endpoint).joinById(place.roomId, options)
    }
    relay = ''
    return await new Client(LOCAL_URL).joinById(wanted.split('~').pop(), options)
  } catch (err) {
    if (attempt >= 4) {
      stopped = true
      emit('lost')
    }
    throw err
  }
}

async function join() {
  const options = joinOptions()
  if (options.seat && bloxity.launchRoomId()) return joinSeat(bloxity.launchRoomId(), options)
  // A friend's invite or the "Join" button on the game page names a room.
  const wanted = attempt === 0 ? bloxity.launchRoomId() : ''
  if (wanted && bloxity.canResolveServer()) {
    const place = await bloxity.locateRoom(wanted).catch(() => null)
    if (place) {
      try {
        relay = place.relayRoomId
        return await new Client(place.endpoint).joinById(place.roomId, options)
      } catch {
        // Gone or full: normal matchmaking.
      }
    }
  }
  if (bloxity.canResolveServer() && !LOCAL_URL) {
    const { endpoint, relayRoomId } = await bloxity.resolveServerEndpoint()
    relay = relayRoomId
    return new Client(endpoint).joinOrCreate(ROOM_NAME, options)
  }
  if (!LOCAL_URL) throw new Error('no game server configured')
  relay = ''
  const client = new Client(LOCAL_URL)
  return wanted ? client.joinById(wanted, options) : client.joinOrCreate(ROOM_NAME, options)
}

function bind(room) {
  net.id = room.sessionId
  room.reconnection.enabled = true
  room.reconnection.maxRetries = 12
  room.reconnection.maxDelay = 3000
  // Every message goes to whoever asked for it.
  room.onMessage('*', (type, data) => emit(type, data))
  // The same player came in again (second tab): the newer one plays on, this one must not fight for the seat.
  room.onMessage('replaced', () => {
    stopped = true
    room.reconnection.enabled = false
    emit('replaced')
  })
  room.onDrop(() => setStatus('reconnecting'))
  room.onReconnect(() => {
    setStatus('online')
    emit('reconnected')
  })
  room.onError((code, message) => console.warn('[net] room error', code, message))
  room.onLeave(() => {
    if (net.room !== room) return
    net.room = null
    bloxity.updateRoom('')
    emit('left')
    // The server went away (deploy, crash): find another one.
    if (!stopped) {
      attempt = 1
      setStatus('reconnecting')
      setTimeout(connect, 800 + Math.random() * 1200)
    }
  })
  setStatus('online')
  bloxity.updateRoom(relay ? `${relay}~${room.roomId}` : room.roomId)
  emit('joined', room)
}

export function send(type, data = {}) {
  if (net.status !== 'online' || !net.room) return false
  net.room.send(type, data)
  return true
}

export function leaveNet() {
  stopped = true
  net.room?.leave(true)
}

// --- Own pose, a dozen times a second ------------------------------------------------------------
let since = 0
let lastKey = ''
let still = 0
export function sendPose(dt, player, speed) {
  since += dt
  if (since < 1 / POSE_HZ) return
  since = Math.min(since - 1 / POSE_HZ, 1 / POSE_HZ)
  const msg = packPose(player.position, player.facing, player.state, speed, performance.now())
  // Standing still needs no traffic, just a sign of life.
  const key = msg.slice(0, 6).join()
  still = key === lastKey ? still + 1 : 0
  lastKey = key
  if (still > 3 && still % 12) return
  send(C2S.pose, msg)
}
