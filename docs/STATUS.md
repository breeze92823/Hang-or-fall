# Status (29 December 2026)

48 stages in 8 worlds, stars, team votes, world challenges and the Endless Tower are built. Not deployed from here. Everything was tested on one Windows PC (Intel Iris Plus graphics, Chrome). **No real phone, no real Bloxity portal and no human playtest yet.**

## Content
| World | New | Monsters | First clear (estimate, Easy) |
|---|---|---|---|
| 1 Pillar Halls | jumps | 1, finale 2 | 12 to 15 min |
| 2 Rust Works | red pipes break after 2.7 s | 2 | 14 to 16 |
| 3 Steam Plant | vents blow 1.7 s of every 5.2 s | 2 | 15 to 17 |
| 4 Flooded Cisterns | water: slower, louder | 2 | 16 to 19 |
| 5 Cold Storage | ice: hands slip when you stop | 2 to 3 | 17 to 20 |
| 6 Blackout Wing | most lamps dead | 2 to 3 | 18 to 26 |
| 7 Machine Halls | pipes that travel | 3 | 19 to 26 |
| 8 The Nest | everything | 3 | 21 to 24 |

All first clears on Easy: 14.4 hours by the estimate of `check:maze` (a simulated beginner). Stars, Normal and Hard, 24 world challenges and the tower come on top. An expert needs about 2 h 40 min for all 48 (3 to 4.5 min each), so real numbers depend on real players.

Coins: first clears pay 60 (1-1) to 436 (8-6) on Easy, replays 40 %, every new star 15, challenges 120 to 400, tower floors 26 and up. Permanent things cost 17,950 (tools, upgrades, shop) and 17,600 (styles, only looks).

## Measured
| What | Result | Where from |
|---|---|---|
| Every stage played by the autopilot with the real controls | 48 of 48, no falls | `test:route` |
| Every stage, three difficulties, against the rules | 48 of 48 | `check:maze` |
| Phone screen, CPU slowed 6x, 10 players, stages 1, 12, 40, 48 | 51 to 59 FPS Medium, 59 to 60 Low; at most 65 draw calls, 93k triangles | **emulated**, `tools/phone.mjs 6` |
| Stage change | 1.1 to 1.8 s at 6x slowdown | **emulated** |
| All 48 stages in one sitting, one page, one room | memory flat, no errors | `test:long` |
| Network per player | 0.7 KB/s down, 0.15 KB/s up | `test:load` |
| Server, 100 players in 10 rooms | 5 % of a core, 104 MB; all halls in memory: +39 MB | PC |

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
| Matchmaker: joining, runs, coming back after a break | Done | `test:relay` (stand-in that behaves as measured on the live one), `src/core/relay.js` run against the live matchmaker | Every request for a server kills the address given out before; see the top of `relay.js` |
| Room size 10, health check, clean shutdown | Partly | Load test, shutdown test | Check after the deploy |
| Saving (MongoDB) | Partly | Tests with an in-memory database | Bloxity provides the real one |
| Deploy workflows (prod, optional stage) | Not tested | | Set `LEGION_GAME_ID` and `LEGION_DEPLOY_TOKEN` in both GitHub repos |
| Gems, Game Store | Left out | | On purpose |

## Known issues and choices
- **Nobody has listened to the sounds.** They are synthesised and only measured. Expect to want changes.
- **Rescue uses a rope.** The pit is 10 m deep, so the helper lowers a knotted rope until the hands meet.
- **In first person your own body is hidden**; slim arms like image 6 are drawn, in the avatar's colours.
- Badge names and pictures (emoji) are my suggestions, in the server's `src/bloxity.ts`.
- The calm-camera switch is in the stall windows, because Bloxity does not allow a settings button.
- Push and Scare only work in halls opened without the hub: a team cannot harm itself.
- The first-time estimates do not know how dark world 6 is.
- Steam, breaking rust, splashes and ice have new synthesised sounds nobody has listened to.
- After a long wait for a cold server you can explore alone; when it answers, the run restarts at the beginning.
- `npm audit` on the server lists problems inside Colyseus' own login module, which this game does not use.
- The reference screenshots show another player's name. The repos are public: leave the images out if that matters.
