// Bloxity features only the hub uses (docs.bloxity.io). Everything goes through the SDK object of
// core/bloxity.js; without it every call quietly gives its fallback.
import * as bloxity from '../core/bloxity.js'
import { BOARDS } from '../shared/rules.js'
import { HIDE_PLATFORM_DUPLICATES, HUB_BOARDS } from './shared/config.js'

const call = (fn, fallback = null) => {
  try {
    const s = bloxity.sdk()
    return s ? fn(s) ?? fallback : fallback
  } catch {
    return fallback
  }
}
export const embedded = () => call((s) => s.portal.isEmbeddedInLegion(), false) === true
// Bloxity draws Settings, Invite and friends itself and forbids games to draw them as well.
export const hidesDuplicates = () => HIDE_PLATFORM_DUPLICATES && embedded()
export const defineBoards = () => call((s) => s.leaderboard?.define?.([...BOARDS, ...HUB_BOARDS]))

export async function friends() {
  try {
    const list = await bloxity.sdk()?.social?.getFriends?.()
    return Array.isArray(list) ? list : []
  } catch {
    return []
  }
}
// The room must have been reported first (net.js does it on joining).
export async function invite(id) {
  try {
    return (await bloxity.sdk()?.social?.inviteFriend?.(id)) === true
  } catch {
    return false
  }
}
export function inviteLink(address) {
  const link = call((s) => s.social?.getInviteFriendsLink?.({ roomId: address }), '')
  if (link) return link
  const u = new URL(location.href)
  u.search = ''
  if (address) u.searchParams.set('roomId', address)
  return u.toString()
}
export const onBadge = (fn) => call((s) => s.badges?.onEarned?.(fn)) ?? (() => {})
export const canLogin = () => !embedded() && typeof call((s) => s.auth?.showAuthPopup) === 'function'
export const login = () => call((s) => s.auth.showAuthPopup())

// A save of its own per browser, only understood by a development server.
export function devId() {
  if (!import.meta.env.DEV) return undefined
  const asked = new URLSearchParams(location.search).get('player')
  if (asked) return asked.toLowerCase().replace(/[^a-z0-9]/g, '').padEnd(6, '0').slice(0, 24)
  try {
    let id = localStorage.getItem('hof.dev')
    if (!id) localStorage.setItem('hof.dev', (id = Math.random().toString(36).slice(2, 12).padEnd(8, '0')))
    return id
  } catch {
    return undefined
  }
}
