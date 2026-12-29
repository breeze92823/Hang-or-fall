# Hang or Fall: client

Multiplayer (10 per room) first-person browser game: hang from ceiling pipes, cross huge halls, monsters hunt on the floor. Desktop and phones.

- Client: `C:\ThreeJS\Hang-or-fall\Hang-or-fall` (this repo: three.js, Vite, Rapier). Server: `C:\ThreeJS\Hang-or-fall\Hang-or-fall-backend` (Colyseus, MongoDB; see its CLAUDE.md).
- The look is defined by `Reference-Screenshots/` (described in its README). Plan and dimensions: `docs/PLAN.md`. State of the work: `docs/STATUS.md`. Asset sources: `CREDITS.md`.
- Nothing is ever sold for Gems/Robux. Everything costs in-game Coins (`COINS`, `ABILITIES` in `src/shared/rules.js`).

## Commands
`npm run dev` (needs the server's `npm start` for monsters, coins and others; without it you explore alone), `npm run build`.
Checks: `check:maze` (add `-- --sketch` for maps), `test:route` (autopilot through both halls), `test:movement`, `test:ui`. With the server running with `HOF_TEST=1`: `test:net`, `test:bloxity`, `test:soak`. `test:runs` plays runs from the hub with two browsers (dev server 5180, game server 2580, see `hub-tools/lib.mjs`). Run browser tests one at a time. They use the installed Chrome (`CHROME` env to change). `tools/shot.mjs`, `tools/pose.mjs` make pictures.
Generated files, never edited by hand: `src/shared/mazes.js` (`gen:maze`), `public/models/monster.bin` (`make:monster`), `public/audio/*` (`make:audio`).

## Structure (`src/`)
- `shared/`: rules, world layout, mazes, pipe graph, network protocol. **The source of truth for both projects**; no imports from outside. After a change run `npm run sync:shared` in the backend (its tests compare the copies).
- `main.js`: boot order and frame loop. `config.js`: look, camera, quality levels, rig.
- `core/`: Bloxity SDK facade (`bloxity.js`, the only file that touches the SDK; nothing there may throw), Rapier, input, automatic quality, bloom, debug overlay (F3 or `?debug`).
- `world/`: the run is a list of sections along -Z (room, tunnel, hall, ...). `world.js` builds sections near the player a few ms per frame and frees far ones. `baker.js` turns shapes into one mesh per cell with light baked per vertex; `material.js` is the single world shader (texture array, height fog, flicker, the light round the player) and patches three's fog so characters match: give every new lit material `withHallFog`.
- `player/`: `player.js` (walk, fall, hang, ladder, scripted states; 60 Hz), `hands.js`, `camera.js`.
- `avatar/`: Bloxity rig, full looks (`loader.js`, `cdn.js`), animator, arm IK, emote/walk clips, first-person arms.
- `net/`: connection and matchmaker (`net.js`), playback of remote motion on the sender's clock (`interp.js`), other players.
- `monster/`: model loading and fully procedural animation. Behaviour is on the server.
- `game/session.js`: runs, clears, catching, rescue, Push/Scare as the player sees them. The server decides them.
- `audio/`: `audio.js` (one AudioContext, channels, voice limit, limiter), `mood.js` (which music, monster voices).
- `ui/`: HUD and windows, touch controls, tutorial, icons.

## Rules
- **Runs from the hub:** the server room gets the run (`knownRun`), `src/shared/run.js` holds modes, difficulties and tool numbers, `src/game/{tune,tools,chain}.js` show them. Never trust run details from a browser; a player's secret `seat` says who they are.
- **New hall:** add a SPEC in `tools/gen-maze.mjs` (or hand-made data), run `gen:maze`, `check:maze`, `test:route`, sync shared, add its Coins to `COINS.areaClear`.
- **Bloxity draws** menu, chat, emotes, avatar editor, invites, leaderboards and sign-in. Never draw those buttons, keep out of `onReservedAreas`. Never bind P. Never connect to a fixed server address, only through `resolveServerEndpoint`.
- **Phones:** every action needs a touch path, targets at least 44 px, works at 360 px width in both orientations with notches. Run `test:ui` after UI changes.
- **Budget (phone):** under 150 draw calls, 300k triangles, 15 MB first load. No real-time lights or shadows for scenery, no per-frame allocations in the loop.
- Effects must respect the calm setting (`hud.calm`) and never cover the pipes.
