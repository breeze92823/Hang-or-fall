// From the hub into a run through a stand-in for Bloxity's matchmaker: `npm run test:relay`.
// Like the real one it gives every server a passing relay id, which is dead ("room not found")
// as soon as nobody is connected through it. That happens whenever a team leaves the hub.
// Needs the dev server (5180) and a game server on 2580, see hub-tools/lib.mjs.
import http from 'node:http'
import net from 'node:net'
import { randomUUID } from 'node:crypto'
import { launch, go, player, sleep, SERVER, URL_ } from '../hub-tools/lib.mjs'

const game = new URL(SERVER.replace(/^ws/, 'http'))
const relays = new Map() // id -> open connections; gone = dead
let listing = [] // what the room directory says
let dead = 0
const cors = { 'access-control-allow-origin': new URL(URL_).origin, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': 'content-type,accept,authorization', 'access-control-allow-methods': 'GET,POST,OPTIONS' }
const json = (res, code, body) => res.writeHead(code, { ...cors, 'content-type': 'application/json' }).end(JSON.stringify(body))
const parse = (url) => /^\/v1\/ws\/([^/?]+)(.*)$/.exec(url) ?? []
const server = http.createServer((req, res) => {
  if (req.method === 'OPTIONS') return res.writeHead(204, cors).end()
  if (req.url.startsWith('/v1/play/')) {
    const roomId = randomUUID()
    relays.set(roomId, 0)
    return json(res, 200, { roomId })
  }
  if (req.url.startsWith('/v1/dir/')) return json(res, 200, { rooms: listing })
  const [, id, rest] = parse(req.url)
  if (!relays.has(id)) { dead++; return json(res, 404, { error: 'room not found' }) }
  const up = http.request({ host: game.hostname, port: game.port, path: rest, method: req.method, headers: { ...req.headers, host: game.host } }, (r) => { res.writeHead(r.statusCode, { ...r.headers, ...cors }); r.pipe(res) })
  up.on('error', () => json(res, 502, { error: 'server away' }))
  req.pipe(up)
})
server.on('upgrade', (req, sock, head) => {
  const [, id, rest] = parse(req.url)
  if (!relays.has(id)) return sock.destroy()
  relays.set(id, relays.get(id) + 1)
  const up = net.connect(+game.port, game.hostname, () => {
    up.write(`GET ${rest} HTTP/1.1\r\n${req.rawHeaders.reduce((s, v, i) => s + v + (i % 2 ? '\r\n' : ': '), '')}\r\n`)
    up.write(head)
    sock.pipe(up).pipe(sock)
  })
  let over = false
  const end = () => {
    if (over) return
    over = true
    sock.destroy()
    up.destroy()
    relays.set(id, relays.get(id) - 1)
    if (!relays.get(id)) relays.delete(id)
  }
  for (const s of [sock, up]) s.on('close', end).on('error', end)
})
await new Promise((r) => server.listen(0, r))
const PLAY = `http://localhost:${server.address().port}`

// Only what matchmaking needs; the game does without the rest.
const FAKE = `window.Legion = { SDK: {
  environment: () => ({ env: 'local', apiUrl: 'http://localhost:9', playUrl: '${PLAY}', portalUrl: 'http://localhost:9', staticUrl: 'http://localhost:9' }),
  net: { resolveEndpoint: async (slug) => { const r = await (await fetch('${PLAY}/v1/play/' + slug, { method: 'POST' })).json(); return { endpoint: '${PLAY.replace('http', 'ws')}/v1/ws/' + r.roomId, roomId: r.roomId, cold: false } } },
} }`
let bad = 0
const ok = (n, v, x = '') => { if (!v) bad++; console.log(`${v ? 'ok  ' : 'FAIL'} ${n}`, v ? '' : JSON.stringify(x)) }
const until = (p, fn, arg, ms = 15000) => p.waitForFunction(fn, { timeout: ms, polling: 50 }, arg).then(() => true, () => false)
const b = await launch()
async function open(query = '') {
  const p = await (await b.createBrowserContext()).newPage()
  await p.setViewport({ width: 800, height: 450 })
  await p.setRequestInterception(true)
  p.on('request', (r) => (r.url().includes('sdk.bloxity.io') ? r.respond({ contentType: 'text/javascript', body: FAKE }) : r.url().includes('localhost:9/') ? r.abort() : r.continue()))
  p.on('console', (m) => process.env.LOG && console.log('   ', m.text().slice(0, 200)))
  await p.goto(`${URL_}/?hub&server=sdk&player=${player()}${query}`)
  await p.waitForFunction("window.__hub?.net.status === 'online' && __hub.store.ready", { timeout: 25000 })
  await p.evaluate(() => __hub.quality.choose('Low'))
  return p
}
const hubOf = (p) => p.evaluate(() => ({ id: __hub.net.room.roomId, address: __hub.net.address() }))
const online = (p) => until(p, () => window.__game?.net?.status === 'online', null, 30000)
const entry = (id, name) => { const relay = randomUUID(); relays.set(relay, 0); return { relayRoomId: relay, colyseusRoomId: id, name, players: 1, maxPlayers: 10, locked: name === 'hall', joinUrl: `${PLAY.replace('http', 'ws')}/v1/ws/${relay}` } }

const solo = async () => {
  const A = await open()
  await go(A, 0, -12); await go(A, -7.6, -12)
  ok('alone: from the hub into the run', await online(A), await A.evaluate(() => [location.search, document.body.innerText.slice(0, 200)]))
  await A.reload()
  ok('alone: a reload comes back to the run', await online(A))
}
const party = async () => {
  const [A, B] = [await open(), await open()]
  ok('both are in the same hub', (await hubOf(A)).id === (await hubOf(B)).id)
  await go(A, 4, 0); await go(A, 7.6, 0.7)
  await A.evaluate(() => document.querySelector('[data-create]').click())
  await sleep(300)
  await go(B, 4, 0); await go(B, 7.6, -0.7)
  await sleep(300)
  await A.evaluate(() => document.querySelector('[data-do="start"]').click())
  ok('party: both get into the run', (await Promise.all([online(A), online(B)])).every(Boolean))
  ok('party: together', (await until(A, () => __game.others.size === 1)) && (await until(B, () => __game.others.size === 1)))
}
// An invite sent some time ago: its relay is dead, the room is not.
const invite = async () => {
  const A = await open()
  const { id } = await hubOf(A)
  listing = [entry(id, 'hub')]
  const B = await open(`&roomId=${encodeURIComponent(`${randomUUID()}~${id}`)}`)
  ok('an old invite still finds the room', (await hubOf(B)).id === id && (await hubOf(B)).address.startsWith(listing[0].relayRoomId), await hubOf(B))
}
for (const [name, run] of Object.entries({ solo, party, invite })) if (!process.argv[2] || process.argv[2] === name) await run().catch((e) => ok(`${name} ran to the end`, false, e.message.slice(0, 300)))
ok('the stand-in did kill old relays', dead > 0)
await b.close()
console.log(bad ? `${bad} FAILED` : 'all ok')
process.exit(bad ? 1 : 0)
