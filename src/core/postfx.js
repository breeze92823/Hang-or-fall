import { HalfFloatType, Vector2, WebGLRenderTarget } from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { BLOOM } from '../config.js'

// Optional bloom for lamps, neon pads and the checkpoint line. The scene renders into a
// half-float target; only what is brighter than BLOOM.threshold glows. The blur runs at a
// quarter of the screen size (it costs the most). Off on Low and Medium.
export function createPostFx(renderer, scene, camera) {
  let composer = null
  let bloom = null
  let enabled = false
  let built = -1 // samples of the composer that stands
  const size = new Vector2()

  // The composer leaves its passes alone, and the glow has eleven buffers of its own.
  function drop() {
    for (const p of composer?.passes ?? []) p.dispose?.()
    composer?.dispose()
    composer = bloom = null
    built = -1
  }
  function build(samples) {
    drop()
    built = samples
    renderer.getSize(size)
    const target = new WebGLRenderTarget(size.x, size.y, { type: HalfFloatType, samples })
    composer = new EffectComposer(renderer, target)
    composer.addPass(new RenderPass(scene, camera))
    bloom = new UnrealBloomPass(new Vector2(size.x, size.y), BLOOM.strength, BLOOM.radius, BLOOM.threshold)
    const full = bloom.setSize.bind(bloom)
    bloom.setSize = (w, h) => full(w / 2, h / 2)
    composer.addPass(bloom)
    composer.addPass(new OutputPass())
    composer.setPixelRatio(renderer.getPixelRatio())
    composer.setSize(size.x, size.y)
  }

  return {
    get bloom() {
      return bloom // for tuning from the dev console
    },
    // preset: a graphicsPreset() result (bloom + antialias decide the setup).
    configure(preset) {
      enabled = !!preset.bloom
      if (!enabled) {
        drop()
        return
      }
      // Automatic quality mostly changes the resolution only: setSize() does that.
      const samples = preset.antialias ? (preset.dpr > 1.5 ? 4 : 2) : 0
      if (samples !== built) build(samples)
    },
    setSize(w, h) {
      if (!composer) return
      composer.setPixelRatio(renderer.getPixelRatio())
      composer.setSize(w, h)
    },
    render() {
      if (enabled && composer) composer.render()
      else renderer.render(scene, camera)
    },
  }
}
