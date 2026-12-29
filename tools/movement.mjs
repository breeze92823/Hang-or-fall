// Movement rules, tested on the real controller: `npm run test:movement`.
import { launch, open } from './lib.mjs'
const b = await launch()
const page = await open(b, { w: 640, h: 360 })
await page.evaluate(() => { __game.quality.auto = false; __game.renderer.setAnimationLoop(null) })
const r = await page.evaluate(async () => {
  const g = __game
  const { MAZES } = await import('/src/shared/mazes.js')
  const { hallOf, HALL } = await import('/src/shared/layout.js')
  const hall = hallOf(0)
  for (const d of [0, 40, 80, 115]) await g.loadAround(hall.z0 - d)
  await g.loadAround(hall.z0 - 40)
  const net = g.netAt(hall.z0 - 5)
  const { ST, control, input, view, player: p } = g
  const run = (s, fn) => { for (let i = 0; i < s * 60; i++) { if (fn?.(i) === true) return i / 60; g.stepPhysics(1 / 60) } return null }
  const rest = () => { input.move.x = input.move.z = 0; input.jump = input.drop = false }
  const look = (yaw) => view.syncYaw(yaw - Math.PI)
  const hang = (pipe, s) => { rest(); const q = net.pointAt(pipe, s); control.teleport({ x: q.x, y: q.y - 2.05, z: q.z }, 0, { look: false }); control.hangAt(pipe, s); run(0.3) }
  const out = []
  const test = (name, ok, info = '') => out.push({ name, ok: !!ok, info })

  // Gap jumps with a wrong aim and from too far back.
  const jumpAt = (a, b, deg, back) => {
    const A = net.nodes[a]
    const B = net.nodes[b]
    const pipe = A.pipes[0]
    hang(pipe, pipe.A === A ? pipe.minS + back : pipe.maxS - back)
    look(Math.atan2(-(B.x - A.x), -(B.z - A.z)) + (deg * Math.PI) / 180)
    input.move.z = 1
    input.jump = true
    run(1.4, (i) => i > 3 && (p.state === ST.hang || p.position.y < -1))
    const ok = p.state === ST.hang && B.pipes.includes(p.pipe)
    rest()
    return ok
  }
  for (const [deg, back, need] of [[0, 0, 1], [12, 0, 1], [-20, 0, 1], [25, 0, 0.9], [0, 0.4, 1], [0, 0.7, 0.9], [15, 0.4, 0.9], [60, 0, 0]]) {
    const all = MAZES[0].jumps.flatMap(([a, b]) => [jumpAt(a, b, deg, back), jumpAt(b, a, deg, back)])
    const share = all.filter(Boolean).length / all.length
    test(`gap jump, ${deg} deg off, ${back} m early`, need ? share >= need : share < 0.3, `${(share * 100).toFixed(0)} % caught`)
  }
  // Buffered jump: pressed in the air just before the catch.
  const e = net.nodes.find((n) => n.type === 'e' && n.id !== MAZES[0].exit)
  const onPlatform = () => { rest(); control.teleport({ x: e.x, y: 0, z: e.z + 0.3 }, Math.PI); run(0.2) }
  onPlatform()
  input.jump = true
  test('standing jump catches the entry pipe', run(1, () => p.state === ST.hang) !== null)
  let grabbed = 0
  onPlatform()
  input.jump = true
  run(1.2, (i) => { if (p.state === ST.air && p.velocity.y < 6.2 && !grabbed) { grabbed = i } if (grabbed && i === grabbed + 6) input.jump = true })
  test('a jump pressed just before the catch is remembered or harmless', p.state === ST.hang || p.position.y > -7)
  // Coyote time off the platform edge.
  rest()
  control.teleport({ x: 3, y: 0, z: hall.z0 - HALL.platform + 1 }, Math.PI)
  look(0)
  input.move.z = 1
  let left = null
  run(1.2, (i) => { if (!p.grounded && left === null && i > 5) left = i; if (left !== null && i === left + 5) { input.jump = true } return left !== null && i > left + 8 })
  test('coyote time: a jump 80 ms after the edge still works', p.velocity.y > 2, `vy ${p.velocity.y.toFixed(1)}`)
  // Drop, no instant re-grab, land, not stuck.
  const mid = net.pipes.find((q) => q.len > 5 && !q.bend && q.A.z < hall.z0 - 40)
  hang(mid, mid.len / 2)
  input.drop = true
  run(3, () => p.state === ST.ground)
  test('drop falls to the floor and lands alive', p.state === ST.ground && Math.abs(p.position.y - HALL.floorY) < 0.1, `y ${p.position.y.toFixed(2)}`)
  // Dead end stops, does not throw you off.
  const tip = net.nodes.find((n) => n.type === 'p').pipes[0]
  hang(tip, tip.len / 2)
  const end = tip.B.type === 'p' ? tip.B : tip.A
  look(Math.atan2(-(end.x - p.position.x), -(end.z - p.position.z)))
  input.move.z = 1
  run(3)
  test('a pipe that ends in a pillar just stops you', p.state === ST.hang && Math.abs(p.along) < 0.01)
  // Turning at a joint by strafing while looking straight on.
  const joint = net.nodes.find((n) => n.type === 'j' && n.pipes.length >= 3)
  const from = joint.pipes[0]
  const side = joint.pipes.find((q) => Math.abs(q.dx * from.dx + q.dz * from.dz) < 0.1)
  hang(from, from.A === joint ? 1.0 : from.len - 1.0)
  const k = side.A === joint ? 1 : -1
  look(Math.atan2(-side.dx * k, -side.dz * k))
  input.move.z = 1
  run(1.5)
  test('pushing toward a side pipe near a joint turns into it', p.pipe === side, `pipe ${p.pipe?.id}`)
  // Every ladder, bottom to top.
  const { laddersOf } = await import('/src/shared/layout.js')
  for (const l of laddersOf(hall)) {
    await g.loadAround(l.z)
    rest()
    control.teleport({ x: l.x + 0.4, y: HALL.floorY, z: l.z + l.out * 2 }, 0)
    look(l.out > 0 ? 0 : Math.PI)
    input.move.z = 1
    const t = run(6, () => p.state === ST.ground && p.position.y > -0.1)
    test(`ladder at x ${l.x} (${l.far ? 'far' : 'start'}) climbs out`, t !== null, t && `${t.toFixed(1)} s`)
  }
  // Walls hold: run into everything for a while.
  let escaped = 0
  for (let n = 0; n < 40; n++) {
    rest()
    control.teleport({ x: (n % 8) * 7 - 25, y: n % 2 ? 0 : HALL.floorY, z: n % 2 ? hall.z0 - 5 : hall.z0 - 30 - n }, 0)
    look(n * 1.3)
    input.move.z = 1
    run(5, (i) => { if (i % 50 === 0) input.jump = true })
    if (Math.abs(p.position.x) > HALL.halfX || p.position.y < HALL.floorY - 0.5 || p.position.y > 5) escaped++
  }
  test('nobody runs through a wall', escaped === 0, `${escaped} of 40`)
  return out
})
let bad = 0
for (const t of r) { if (!t.ok) bad++; console.log(`${t.ok ? 'ok  ' : 'FAIL'} ${t.name}${t.info ? ` (${t.info})` : ''}`) }
await b.close()
process.exit(bad || page.errors.length ? 1 : 0)
