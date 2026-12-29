# The hub

The lobby before a run: hall, shops, parties. Everything of it lives here, in `hub-tools/`, `public/hub/` and `Hang-or-fall-backend/src/hub/`.

- `boot.js` page entry: hub, then a run, then the hub. `hub.js` builds, runs and disposes of one visit.
- `interface.js` **the only file the gameplay needs** (browser). `backend/src/hub/runs.ts` is its server half.
- `shared/` config (every price, value and bonus), hall layout, messages. Source of truth for both sides: after a change run `npm run sync:hub` in the backend.
- `world/` hall, stalls, monster, doorways, boards, particles. `kit.js` merges shapes and bakes light into vertex colours.
- `player/`, `net/`, `ui/`, `audio/`, `settings.js`, `platform.js` (Bloxity calls only the hub uses; the rest goes through `src/core/bloxity.js`).

## Run and test
`npm start` in the backend, `npm run dev` here, open http://localhost:5173. Options: `?player=anna` another save, `?game=stub` a stand-in for the runs, `?server=ws://...`. Robot browsers get the game itself on the plain address (the gameplay's own tests need that); `?hub` gives them the hub.

Tests (dev server on 5180 from `hub-tools/vite.config.js`, hub server on 2580): `npm run test:hub -- party window shop solo sound leak`, and `overlap`, `bloxity`, `crowd`, `realrun`, `shots`, `view` in `hub-tools/`. Run few at once: weak graphics cards drop the picture.

## Connecting the gameplay
Connected. `HallRoom` applies the run, takes used tools off the save and calls `endRun` itself (`GAME_REPORTS_RUNS = true`; the outside watcher is off). It only accepts runs registered by `openRun`, and each player proves their place with the secret `seat` from the launch message. Everybody without a seat is refused; a reload with the seat comes back. A room closes 45 s after its team is gone. Results of stages: `store.ts finishRun` (stars, times, challenges), of the tower: `towerFloor`, `towerOver`. A new mode, difficulty or monster count: add it to `src/shared/run.js`, then to `GAME_SUPPORT` once it works. Tests: `npm run test:runs`.

The hub's stylesheet sits inside its root element, so it leaves with the hub.

## Licences
All hub models, pictures, icons and sounds: own work. Fonts: Luckiest Guy (Apache 2.0), Fredoka (SIL OFL 1.1, `assets/fredoka-LICENSE.txt`).
