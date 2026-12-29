# Status (29 December 2026)

All ten phases are built. Nothing is committed, pushed or deployed. Everything was tested on one Windows PC (Intel Iris Plus graphics, Chrome); no real phone and no human playtest yet.

## Measured
| What | Result | Where from |
|---|---|---|
| 15 minutes, 10 players, 1280x720, High | 60 FPS, 95 % of frames under 19 ms, 8 frames over 50 ms, memory 31 to 28 MB, no errors | PC, `test:soak` |
| Phone screen, CPU slowed 4x, 10 players | 60 FPS (Medium and Low), about 44 draw calls, 52k triangles | **emulated** |
| Phone screen, CPU slowed 6x, 10 players | 43 FPS Medium, 49 FPS Low | **emulated** |
| Next hall loading while running | worst frame 36 ms, 79 ms at 4x slowdown | PC / **emulated** |
| Download until playable | 1.8 MB | production build |
| Time until playable | 3.5 s; 7.8 s at 4x slowdown and 20 Mbit/s; 10.2 s at 6x and 5 Mbit/s | PC / **emulated** |
| Network per player | 0.7 KB/s down, 0.15 KB/s up | 10 scripted players |
| Server | 10 players: 2 % of a core, 90 MB. 100 players in 10 rooms: 6 %, 148 MB | PC |
| Others' movement at 200 ms with stalls | no backward or frozen frames, drawn 0.5 s behind | through a proxy |
| Sound after the limiter | highest peak 0.91, nothing clipped, 13 voices at most | `test:soak` |
| Area 1 | autopilot 2:25. Estimate: expert 3:04, first time 11:33 | `test:route`, `check:maze` |
| Area 2 | autopilot 2:30. Estimate: expert 3:11, first time 13:52 | same |

## Runs from the hub
Tested on one PC with two browser players through the real hub (`test:runs`, `test:hub`, `realrun.mjs`) and with server tests. Nobody has played these by hand yet, so the balance is a first guess.

| Feature | Status | Notes |
|---|---|---|
| Party in one private hall, own start spots, 1 to 3 monsters per hall | Done | Up to 6 players in a server test, 2 in browsers |
| Escapes, catches and leaving reported to the hub | Done | One count of Coins in hub and run |
| Easy, normal, hard | Done | Wider gaps, smaller grab reach, faster monsters. The autopilot finishes both halls on all three without a fall |
| Seven tools and their eight upgrades | Done | Used ones leave the save. Values: hub's `config.js`, `shared/run.js` |
| Red Light Green Light, Hyper, Chained | Done | Numbers in `shared/run.js` |
| Escape window, lobby door, stalls pointing to the hub | Done | |
| Party room gone | Done | Back to the hub after about 20 s |

A guest who is not signed in gets a new save on each visit to the hub, so results are only kept for signed-in players.

## Bloxity
"Stand-in" = a fake SDK that records every call (`test:bloxity`); avatar files, emotes and walks came from the real CDN. Nothing was tested inside the real portal, because that needs a deploy.

| Feature | Status | How it was tested | Reason or what you must do |
|---|---|---|---|
| SDK start, loading steps, gameplay start/end, environment | Done | Stand-in; real SDK script loads outside the portal | |
| Works with the SDK blocked | Done | All Bloxity addresses blocked | |
| Sign-in and guests, token check on the server | Partly | Forged token refused by the real API; accepted tokens only with a fake answer | Sign in once after the dev deploy |
| Full looks on all players, also hanging and emoting | Done | 11 real accessories plus skin, shirt, pants, face, body shape, seen by a second player | |
| Custom characters, Bloxity's character kit | Partly | Code follows the docs, never run | Needs an account that wears one / the kit switched on |
| Emotes, walks, chat bubbles | Done | Stand-in with real clips | |
| Invites, join by room, "Open Rooms" | Partly | Joining by `?roomId=` tested; room directory only runs on Bloxity hosting | Check after the dev deploy |
| Party play, play with friends | Not tested | Automatic for games using the matchmaker | Try with friends after the dev deploy |
| Portal settings, reserved areas, Esc menu, P left free | Done | Stand-in, 8 screen sizes | |
| Respawn request, death screen with countdown | Done | Stand-in | |
| Ad breaks, ad screens | Done | Stand-in: pauses, mutes, resumes by itself, monsters keep away | |
| Revive and Coin videos | Partly | Server checks tested with fake tokens, skipped video tested | Real videos exist only in the portal |
| Leaderboards, stats, badges, event knobs | Partly | Declaration in the client tested; server reports never sent | Need the token Bloxity hosting provides. Read the server log after the deploy |
| Matchmaker, room size 10, health check, clean shutdown | Partly | Stand-in matchmaker, load test, shutdown test | Real matchmaker after the deploy |
| Saving (MongoDB) | Partly | Tests with an in-memory database | Bloxity provides the real one |
| Deploy workflows (prod, optional stage) | Not tested | | Set `LEGION_GAME_ID` and `LEGION_DEPLOY_TOKEN` in both GitHub repos |
| Gems, Game Store | Left out | | On purpose |

## Known issues and choices
- **Nobody has listened to the sounds.** They are synthesised and only measured. Expect to want changes.
- **Rescue uses a rope.** The pit is 10 m deep, so the helper lowers a knotted rope until the hands meet.
- **In first person your own body is hidden**; slim arms like image 6 are drawn, in the avatar's colours.
- Coins per area are 30 and 45, not the 6 in image 17: with 6, a Push (25) would take five clears.
- Badge names and pictures (emoji) are my suggestions, in the server's `src/bloxity.ts`.
- The calm-camera switch is in the stall windows, because Bloxity does not allow a settings button.
- After a long wait for a cold server you can explore alone; when it answers, the run restarts at the beginning.
- `npm audit` on the server lists problems inside Colyseus' own login module, which this game does not use.
- The reference screenshots show another player's name. The repos are public: leave the images out if that matters.
