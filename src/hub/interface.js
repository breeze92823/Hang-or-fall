// THE HUB <-> GAME INTERFACE, BROWSER SIDE. (Server side: Hang-or-fall-backend/src/hub/runs.ts.)
// This is the only file of the hub that knows how a run is started, and the only one the
// gameplay ever needs to import.
//
// HUB -> GAME. getRun() gives the run this page is playing, or null (game opened on its own):
//   {
//     runId, kind: 'solo' | 'party',
//     map, stage,                             // world id and stage number (shared/stages.js)
//     mode: 'standard' | 'chained' | 'redlight' | 'hyper',
//     difficulty: 'easy' | 'normal' | 'hard', monsters: 1 | 2 | 3,
//     partyId, partySize, host,              // names only, account ids stay on the server
//     players: [{ name, loadout: ['pebbles', ...], uses: { pebbles: 5 }, upgrades: { range: 2 } }],
//     me,                                    // index of this player in players
//   }
//   upgradeValue(id, level) and TOOL_VALUES in shared/config.js turn those into numbers.
//   The same object reaches the server as the create option of the hall room: onCreate({ run }).
//   The party's room is already open; its id is in ?roomId=, which src/net/net.js joins.
//
// GAME -> HUB. returnToHub() goes back. Results (escaped or caught, map, mode, difficulty,
//   monsters, coins, time) are reported on the SERVER with endRun(runId, playerId, report), never
//   from the browser; the hub shows them when the player is back.
//
// What the game supports is listed once, in GAME_SUPPORT (shared/config.js).
import { GAME_SUPPORT, applied, upgradeValue } from './shared/config.js'

export { GAME_SUPPORT, applied, upgradeValue }
const KEY = 'hof.run'
let current
export function getRun() {
  if (current === undefined) {
    try { current = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') } catch { current = null }
  }
  return current
}
function keep(run) {
  current = run
  try { run ? sessionStorage.setItem(KEY, JSON.stringify(run)) : sessionStorage.removeItem(KEY) } catch { /* only for this page */ }
}

// Called by the hub once it has shut itself down. run = null: joining a friend's running game.
export async function enterRun(run, address) {
  keep(run)
  const query = new URLSearchParams(location.search)
  if (import.meta.env.DEV && query.get('game') === 'stub') {
    // STUB: a stand-in for the game, development only (?game=stub). Shows what it was given.
    const { playStub } = await import('./stub.js')
    return playStub(run, address)
  }
  query.set('roomId', address)
  history.replaceState(null, '', `${location.pathname}?${query}${location.hash}`)
  await import('../main.js')
  const { mountExit } = await import('./exit.js')
  mountExit()
  return 'game'
}

// Back to the hub. The game has no way to take itself apart, so the page starts afresh: nothing
// of the run stays in memory.
export function returnToHub() {
  keep(null)
  const query = new URLSearchParams(location.search)
  query.delete('roomId')
  const q = query.toString()
  location.replace(`${location.pathname}${q ? `?${q}` : ''}${location.hash}`)
}
