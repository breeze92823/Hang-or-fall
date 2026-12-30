// Getting into rooms through Bloxity's matchmaker, for the hub and for the runs.
//
// A server is reached through a relay id (/v1/ws/<relay id>). Measured on the live matchmaker:
//  - whenever ANYBODY asks for a server, it gets a new id and the one before answers
//    404 "room not found", for good. With people coming in that happens every few seconds.
//  - sockets that are already open stay open, but cannot come back through their old id.
//  - the room directory is a few seconds behind, so its ids are often dead too.
// So: use an id at once and only once, ask again quickly when it was dead, keep a seat that was
// already given, and give a lost connection a new id before it comes back.
import { Client } from '@colyseus/sdk'
import * as bloxity from './bloxity.js'

export const REFUSED = 4403 // the room was found and said no (HallRoom)
const DEAD = 4404 // the matchmaker closed a socket: this id is dead
const GONE = 522 // a server answered: no such room here, or it is full (Colyseus)
const PATIENCE = 60000 // a sleeping server needs up to 45 s
const SEAT_MS = 12000 // Colyseus holds a seat for 15 s

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
// Everybody who asks kills the ids of the others: spread out, and slow down when it is busy.
const pause = (n) => Math.min(3500, 150 * 1.7 ** n) * (0.5 + Math.random())
function within(promise, ms) {
  let timer = 0
  let late = false
  promise.then((r) => { if (late) r?.leave?.(true) }, () => {})
  return Promise.race([promise, new Promise((_, no) => { timer = setTimeout(() => { late = true; no(new Error('no answer')) }, ms) })]).finally(() => clearTimeout(timer))
}

// ask(client) makes the request. The seat it wins is kept in `held`: when the id dies between the
// request and the socket, the next id leads to the same seat.
async function enter(place, ask, held) {
  const client = new Client(place.endpoint)
  try {
    if (held.seat && Date.now() - held.at < SEAT_MS) return await within(client.consumeSeatReservation(held.seat), 8000)
    const consume = client.consumeSeatReservation.bind(client)
    client.consumeSeatReservation = (seat, schema) => {
      held.seat = seat
      held.at = Date.now()
      return consume(seat, schema)
    }
    return await within(ask(client), 10000)
  } catch (err) {
    // Only a socket that never got through leaves the seat unused.
    if (err?.message === 'no answer' || (err?.code && ![DEAD, 1006, 404].includes(err.code))) held.seat = null
    throw err
  }
}

// The SDK comes back through the address it joined by. Give it a new one before every try.
function follow(room, relay) {
  const joined = { room, relay }
  const c = room.connection
  const again = c.reconnect.bind(c)
  let next = relay
  c.reconnect = async (params) => {
    try {
      const place = await within(bloxity.resolveServerEndpoint(), 12000)
      next = place.relayRoomId
      c.url = c.url.replace(/\/v1\/ws\/[^/?]+/, () => `/v1/ws/${encodeURIComponent(next)}`)
    } catch { /* no network yet: the try below fails and the SDK plans the next one */ }
    if (room.reconnection.enabled) again(params)
  }
  // A dead id is no reason to give up: for the SDK it is a connection that failed.
  const closed = c.events.onclose
  c.events.onclose = (e) => closed(e.code === DEAD ? { code: 1006, reason: e.reason } : e)
  room.reconnection.backoff = pause
  room.onReconnect(() => { joined.relay = next })
  return joined
}

// Any room of this kind. options() is asked again for every try: sign-in tokens live 5 minutes.
export async function joinAny(name, options, stopped = () => false) {
  const start = Date.now()
  const held = {}
  for (let n = 0; ; n++) {
    try {
      const place = await bloxity.resolveServerEndpoint()
      return follow(await enter(place, (c) => c.joinOrCreate(name, options()), held), place.relayRoomId)
    } catch (err) {
      if (stopped() || err?.code === REFUSED || Date.now() - start > PATIENCE) throw err
    }
    await sleep(pause(n))
    if (stopped()) throw new Error('stopped')
  }
}

// One certain room: "<relay>~<room>" (what updateRoom reported) or a bare room id.
//   mine   a seat is waiting there: be patient, and also look on servers that do not list the room
//          (runs are private). Otherwise the caller has somewhere else to go: give up soon.
export async function joinOne(id, options, { mine = false, stopped = () => false } = {}) {
  const [known, roomId] = id.includes('~') ? id.split('~', 2) : ['', id]
  const start = Date.now()
  const held = {}
  let gone = 0
  let last = new Error('room not found')
  const play = bloxity.environment().playUrl.replace(/\/$/, '')
  for (let n = 0; ; n++) {
    const ways = [
      async () => (known && !n ? [{ endpoint: `${play.replace(/^http/i, 'ws')}/v1/ws/${encodeURIComponent(known)}`, relayRoomId: known }] : []),
      async () => [await bloxity.resolveServerEndpoint()],
      // With several servers the room may be on another one.
      async () => {
        const rooms = await bloxity.listRooms()
        const here = rooms.filter((r) => r.colyseusRoomId === roomId)
        const one = new Map((here.length || !mine ? here : rooms).map((r) => [r.relayRoomId, { endpoint: r.joinUrl, relayRoomId: r.relayRoomId }]))
        return [...one.values()].slice(0, 6)
      },
    ]
    for (const way of ways) {
      try {
        for (const place of await way()) {
          if (stopped()) throw last
          try {
            return follow(await enter(place, (c) => c.joinById(roomId, options()), held), place.relayRoomId)
          } catch (err) {
            if (err?.code === REFUSED) throw err
            // Full can also mean seats of joins that broke off, held for 15 s: who has a place in
            // the team waits for them.
            if (err?.code === GONE && !(mine && /locked|full/.test(err.message))) gone++
            last = err
          }
        }
      } catch (err) {
        if (stopped() || err?.code === REFUSED) throw err
        last = err
      }
    }
    const waited = Date.now() - start
    if (mine ? (gone >= 4 && waited > 5000) || waited > PATIENCE : gone >= 2 || waited > 8000) throw last
    await sleep(pause(Math.min(n, mine ? 3 : 9)))
  }
}
