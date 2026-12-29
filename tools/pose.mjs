// Pictures of the character in its different states: node tools/pose.mjs <outDir>
import { launch, open, sleep } from './lib.mjs'
const out = process.argv[2]
const b = await launch()
const p = await open(b, { w: 1280, h: 660 })
const go = (f, ...a) => p.evaluate(f, ...a)
const shot = async (n) => { await p.screenshot({ path: `${out}/${n}.jpg`, type: 'jpeg', quality: 85 }) }
await go(async () => { __game.quality.auto = false; await __game.teleport(-19.25, 0, -14.2, Math.PI) })
const entry = await go(() => { const n = __game.netAt(-14).nodes.filter((n) => n.type === 'e'); return n.map((e) => [e.x, e.z]) })
await go(async ([x, z]) => { await __game.teleport(x, 0, z + 0.6, Math.PI) }, entry[0])
await sleep(300)
await p.keyboard.down('KeyW'); await sleep(60); await p.keyboard.press('Space'); await sleep(2300)
await shot('hang-move')
await go(() => { __game.view.getPitch(); __game.input.look.dy = -260 }); await sleep(500); await shot('hang-up')
await p.keyboard.up('KeyW'); await sleep(900); await go(() => { __game.input.look.dy = 260 }); await sleep(300); await shot('hang-idle')
await go(() => __game.view.setFirst(false)); await sleep(700); await shot('third-idle')
await go(() => { __game.input.look.dx = 500; __game.input.look.dy = -120 }); await sleep(600); await shot('third-side')
await p.keyboard.down('KeyD'); await sleep(900); await shot('third-move'); await p.keyboard.up('KeyD')
await p.keyboard.press('KeyC'); await sleep(420); await shot('third-fall'); await sleep(900); await shot('third-floor')
console.log(await go(() => JSON.stringify(__game.player.position)))
await go(async () => { await __game.teleport(-15.5, -6.6, -18.5, 0) }); await p.keyboard.down('KeyW'); await sleep(1700); await shot('ladder'); await sleep(2200); await p.keyboard.up('KeyW'); await shot('ladder-top')
console.log(await go(() => JSON.stringify([__game.player.position, __game.player.state])), p.errors.length)
await b.close()
