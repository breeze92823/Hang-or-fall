// The local player's avatar: the Bloxity base rig dressed with the signed-in player's look,
// rebuilt on every customizer change. Falls back to the bundled rig, then to a built one.
import * as bloxity from '../core/bloxity.js'
import { buildDefaultCharacter, loadBaseCharacter } from './character.js'
import { applyProportions, attachEquippedAccessories, loadCustomCharacter } from './loader.js'

export function installLocalAvatar(view) {
  let generation = 0
  let handle = null
  let resolveReady
  const ready = new Promise((r) => (resolveReady = r))
  view.setModel(buildDefaultCharacter())

  async function load() {
    // The SDK fires twice per change (optimistic + confirmed); only the newest load may land.
    const mine = ++generation
    try {
      handle?.dispose?.()
      handle = null
      const base = await loadBaseCharacter()
      const equipped = bloxity.getEquippedAvatar()
      const key = bloxity.sdk()?.avatar?.getOutfitKey?.()
      const kit = equipped ? await bloxity.dressCharacter(base, key) : null
      if (mine !== generation) return kit?.dispose?.()
      if (kit) {
        handle = kit
        view.setModel(base)
        return
      }
      const custom = equipped ? await loadCustomCharacter(equipped) : null
      const model = custom ?? base
      if (equipped) await attachEquippedAccessories(model, equipped, { skinTextureUrl: bloxity.getSkinTextureUrl(), custom: !!custom })
      if (mine !== generation) return
      applyProportions(model, bloxity.getProportions())
      view.setModel(model)
    } catch (err) {
      console.warn('[avatar] keeping the default look', err)
    } finally {
      if (mine === generation) resolveReady()
    }
  }
  let who
  bloxity.subscribeAuth((s) => {
    const now = s.user?._id ?? ''
    if (now !== who) {
      who = now
      load()
    }
  })
  bloxity.onAvatarChanged(load)
  bloxity.onProportionsChanged(() => {
    if (handle) return load() // the kit draws the body shape
    applyProportions(view.model, bloxity.getProportions())
    view.refresh()
  })
  return ready
}
