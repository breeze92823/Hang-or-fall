// STUB RUN, development only (?game=stub): stands in for the game behind interface.js, shows the
// settings that arrived, and ends with a result. The development server books it like a real one.
export const STUB_KEY = 'hof.stub'
export function playStub(run, address) {
  return new Promise((done) => {
    const el = document.createElement('div')
    el.id = 'stub-run'
    el.style.cssText = 'position:fixed;inset:0;z-index:90;background:#6b4d1f;color:#fff;font:600 15px/1.5 system-ui;padding:24px;overflow:auto'
    el.innerHTML = `<h2>STUB RUN (development only)</h2><p>Room <code>${address}</code></p><pre style="white-space:pre-wrap"></pre><button data-r="escaped">Escape</button> <button data-r="caught">Get caught</button>`
    el.querySelector('pre').textContent = JSON.stringify(run, null, 2)
    window.__stub = { run, address }
    const t0 = performance.now()
    el.onclick = (e) => {
      const result = e.target.dataset?.r
      if (!result) return
      sessionStorage.setItem(STUB_KEY, JSON.stringify({ result, stage: run.stage, mode: run.mode, difficulty: run.difficulty, monsters: run.monsters, ms: Math.round(performance.now() - t0) + 60000 }))
      el.remove()
      window.__stub = null
      done('hub')
    }
    document.body.append(el)
  })
}
