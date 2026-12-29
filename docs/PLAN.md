# Hang or Fall: plan (Phase 0)

> History. The game has moved on to one hall per stage; see `STATUS.md` and `CLAUDE.md`.

## Keep, change, remove
| | Client | Server |
|---|---|---|
| Keep | Rapier world + character controller, input/touch base, Bloxity facade, avatar rig / loader / animator, graphics presets, bloom, deploy workflow | Colyseus app, Mongo layer with "no database" fallback, daily reward clock, leaderboard cache, reconnect handling, Dockerfile, deploy workflow, test harness |
| Rewrite | camera, config, main loop, touch layout, lighting (baked), world | room (server authority), schema, presence, saves (the client never writes one) |
| Remove | beach, sea, clouds, sun/day-night, old text painters, zoom | boats, engines, partners, trails, pets, gifts, potions, spin wheel, rebirths, gems, client-written saves |

## Architecture
- `src/shared/` (plain JS, no imports from outside): `rules.js` numbers, `layout.js` world sections, `stages/` pipe data, `pipes.js` graph, `protocol.js` messages. The server has a synced copy, checked by a test.
- **World** is a list of sections along -Z: room, tunnel, hall 1, tunnel, hall 2, sealed tunnel. Each section builds its own meshes and colliders on demand and frees them again.
- **Lighting** is baked into vertices at load time (lamps, bounce, corner darkening) and drawn by one cheap unlit shader that adds height fog, lamp flicker and the soft light around the player. No real-time lights or shadow maps in the halls.
- **Movement** runs on the client at 60 Hz (walk and fall in Rapier, hanging on the pipe graph). The server checks speed, bounds and that hanging players really are at a pipe.
- **Server decides** monsters, catches, rescues, Push/Scare, Coins, area clears, daily reward and saves. Account ids come only from Bloxity's token check.
- **Net**: 12 pose reports/s, 12 patches/s, positions as 2 cm integers, clients draw others about 150 ms in the past.

## Dimensions (metres, player 1.8)
| | |
|---|---|
| Starting room | 26 x 21, 6.4 high; arch 6 wide, 6 high |
| Tunnels | 8 wide, 5.2 high; 6 / 28 / 16 long |
| Hall | 68.5 wide, 123 long, ceiling 5 above the platform, monster floor 6.6 below |
| Platforms | 10 deep, full hall width |
| Pipes | 5.5 grid, 2.65 / 3.1 / 3.55 above the platform |
| Pillars | radius 2.1, every 16.5 m, 24 per hall |
| Jump from a hang | up to 4.3 m; planned gaps 2.5 to 2.8 m (area 2: up to 3.15 m) |

## Area 1 from above
`=` `#` main route, `-` `|` other pipes, `. .` jump gap, `O` pillar, `,` pipe ending in a pillar, `S` entry, `E` exit.
```
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~  far platform (exit E)
  E
  |
  |
  +===+===+   +===+===+   +. .+===+===+===+===+
          #   #   ,   #   #   ,               #
      O ,-+===+   O   +===+   O           O ,-+
                  ,                           #
  +===+===+===+===+===+===+===+. .+===+===+===+
  #   |                       |               |
  +---+   +===+===+===+. .+   +. .+   +---+---+
  #       #       ,       #       |   |
  +-, O ,-+       O   +---+-, O ,-+---+   O
  #       #       ,   |   #           |
  +       +   +---+---+   +===+===+   +   +---+
  .       #   |   .               #   |   |   |
  +===+===+   +---+   +===+===+===+   +---+   +
      ,   |   |   ,   #       ,       |       |
      O   +---+   O   +       O   +---+   O ,-+
      ,               .           .   |       |
  +---+---+---+---+   +           +---+---+---+
  |               |   #
  +           +. .+   +   +===+===+===+===+===+
  .           |   ,   #   #   ,               #
  +   O   +. .+   O   +===+   O           O ,-+
  |   ,   |       ,                           #
  +   +---+       +---+---+---+---+---+---+---+
  |   |   |       |                           .
  +   +. .+   +---+       +===+. .+===+       +
  |       |   |   ,       #           #       #
  +-, O ,-+---+   O   +===+-, O       +-, O ,-+
  |               ,   #               #       #
  +---+---+---+---+---+. .+===+===+   +---+   +
                                  #   #   |   #
                                  +   +===+===+
                                  #       ,
      O           O           O ,-+       O
                                  #
                                  +
                                  |
                                  S

~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~  start platform (entries S)
```
`npm run check:maze -- --sketch` prints both halls with the measured route length and time estimates.

## Main risks
1. **Hanging feel** decides the game: built early on a test course, numbers all in `rules.js`.
2. **Phone performance**: big halls. Answer: baked light, merged cells, fog culling, under 150 draw calls.
3. **Time target**: 10 minutes for beginners is an estimate from a simulated player until real people play.
4. **Client-side movement** can be cheated within the speed limits the server allows; rewards stay server-side.
5. **Bloxity features** can only be fully confirmed inside the portal after a deploy.
