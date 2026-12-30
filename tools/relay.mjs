// From the hub into a run through a stand-in for Bloxity's matchmaker: `npm run test:relay`.
// Behaves as measured on the live one (29 December 2026): every request for a server gives the server a new
// id and kills the one before ("room not found"); open sockets survive; the directory lags; the
// SDK hands out a seat it fetched when the page loaded. Other people keep asking all the time.
// Needs the dev server (5180) and a game server on 2580, see hub-tools/lib.mjs.
import http from 'node:http'
import net from 'node:net'
import { createHash, randomUUID } from 'node:crypto'
import { launch, go, player, sleep, SERVER, URL_ } from '../hub-tools/lib.mjs'

const game = new URL(SERVER.replace(/^ws/, 'http'))
let current = '' // the only id that works
const issue = () => (current = randomUUID())
const socks = new Set()
let listing = [] // what the room directory says
const LAG = 60 // ms, each way
let dead = 0
const cors = { 'access-control-allow-origin': new URL(URL_).origin, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': 'content-type,accept,authorization', 'access-control-allow-methods': 'GET,POST,OPTIONS' }
const json = (res, code, body) => res.writeHead(code, { ...cors, 'content-type': 'application/json' }).end(JSON.stringify(body))
const parse = (url) => /^\/v1\/ws\/([^/?]+)(.*)$/.exec(url) ?? []
const server = http.createServer(async (req, res) => {
  await sleep(LAG)
  if (req.method === 'OPTIONS') return res.writeHead(204, cors).end()
  if (req.url.startsWith('/v1/play/')) return void setTimeout(() => json(res, 200, { roomId: issue() }), LAG)
  if (req.url.startsWith('/v1/dir/')) return json(res, 200, { rooms: listing })
  const [, id, rest] = parse(req.url)
  if (id !== current) { dead++; return json(res, 404, { error: 'room not found' }) }
  const up = http.request({ host: game.hostname, port: game.port, path: rest, method: req.method, headers: { ...req.headers, host: game.host } }, (r) => { res.writeHead(r.statusCode, { ...r.headers, ...cors }); r.pipe(res) })
  up.on('error', () => json(res, 502, { error: 'server away' }))
  req.pipe(up)
})
server.on('upgrade', async (req, sock, head) => {
  sock.on('error', () => {})
  await sleep(LAG)
  const [, id, rest] = parse(req.url)
  if (id !== current) {
    // Opened, then closed with 4404, like the real one.
    dead++
    const accept = createHash('sha1').update(`${req.headers['sec-websocket-key']}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64')
    return sock.end(Buffer.concat([Buffer.from(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`), Buffer.from([0x88, 2, 4404 >> 8, 4404 & 255])]))
  }
  socks.add(sock)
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
    socks.delete(sock)
  }
  for (const s of [sock, up]) s.on('close', end).on('error', end)
})
await new Promise((r) => server.listen(0, r))
const PLAY = `http://localhost:${server.address().port}`
const others = setInterval(issue, 1300)

// Only what matchmaking needs; the game does without the rest.
const FAKE = `window.Legion = { SDK: {
  environment: () => ({ env: 'local', apiUrl: 'http://localhost:9', playUrl: '${PLAY}', portalUrl: 'http://localhost:9', staticUrl: 'http://localhost:9' }),
  net: { resolveEndpoint: async (slug) => { const ask = async () => (await fetch('${PLAY}/v1/play/' + slug, { method: 'POST' })).json(); const r = window.__seat ? await ask() : (window.__seat = { roomId: '${randomUUID()}' }); return { endpoint: '${PLAY.replace('http', 'ws')}/v1/ws/' + r.roomId, roomId: r.roomId, cold: false } } },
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
const entry = (id, name) => { const relay = randomUUID(); return { relayRoomId: relay, colyseusRoomId: id, name, players: 1, maxPlayers: 10, locked: name === 'hall', joinUrl: `${PLAY.replace('http', 'ws')}/v1/ws/${relay}` } }
const took = async (name, p, ms) => { const t = Date.now(); const yes = await p; console.log(`     ${name}: ${((Date.now() - t) / 1000).toFixed(1)} s`); return yes && Date.now() - t < ms }

const solo = async () => {
  const A = await open()
  await go(A, 0, -12); await go(A, -7.6, -12)
  ok('alone: from the hub into the run', await took('run', online(A), 15000), await A.evaluate(() => [location.search, document.body.innerText.slice(0, 200)]))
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
  ok('an old invite still finds the room', (await hubOf(B)).id === id, await hubOf(B))
  listing = []
}
// The connection breaks: the same place again, through a new id.
const drop = async () => {
  const A = await open()
  await sleep(5500) // Colyseus only brings back what was up for 5 s
  const seat = () => A.evaluate(() => [(window.__game ?? window.__hub).net.room?.roomId, (window.__game ?? window.__hub).net.room?.sessionId].join())
  const cut = async (where) => {
    const before = await seat()
    const back = until(A, () => window.__log?.includes('back'), null, 20000)
    await A.evaluate(() => { window.__log = []; const r = (window.__game ?? window.__hub).net.room; r.onReconnect(() => window.__log.push('back')) })
    for (const s of socks) s.destroy()
    ok(`${where}: comes back after a break`, await took('back', back, 8000))
    ok(`${where}: to the same place`, (await seat()) === before, [before, await seat()])
  }
  await cut('hub')
  await go(A, 0, -12); await go(A, -7.6, -12)
  await online(A)
  await sleep(5500)
  await cut('run')
}
// Many at once, as after a deploy.
const crowd = async () => {
  const t = Date.now()
  const all = await Promise.allSettled(Array.from({ length: 6 }, () => open()))
  ok('six at the same time all get in', all.every((r) => r.status === 'fulfilled'), all.map((r) => r.reason?.message))
  console.log(`     all in after ${((Date.now() - t) / 1000).toFixed(1)} s, pages loading included`)
}
// The run is over and its room gone: back to the hub, and soon.
const gone = async () => {
  const p = await (await b.createBrowserContext()).newPage()
  await p.setRequestInterception(true)
  p.on('request', (r) => (r.url().includes('sdk.bloxity.io') ? r.respond({ contentType: 'text/javascript', body: FAKE }) : r.url().includes('localhost:9/') ? r.abort() : r.continue()))
  await p.evaluateOnNewDocument(() => { if (!sessionStorage.once) { sessionStorage.once = 1; sessionStorage.setItem('hof.run', JSON.stringify({ runId: 'x', kind: 'solo', stage: 1, mode: 'standard', difficulty: 'easy', monsters: 1, players: [{ name: 'a', loadout: [], uses: {}, upgrades: {} }], me: 0, seat: 'nope' })) } })
  await p.goto(`${URL_}/?hub&server=sdk&player=${player()}&roomId=${randomUUID()}~nosuchroom`)
  ok('a run that is gone leads back to the hub', await took('hub', until(p, () => window.__hub?.net.status === 'online', null, 45000), 40000))
}
for (const [name, run] of Object.entries({ solo, party, invite, drop, crowd, gone })) if (!process.argv[2] || process.argv[2] === name) await run().catch((e) => ok(`${name} ran to the end`, false, e.message.slice(0, 300)))
ok('the stand-in did kill old relays', dead > 0)
clearInterval(others)
await b.close()
console.log(bad ? `${bad} FAILED` : 'all ok')
process.exit(bad ? 1 : 0)
