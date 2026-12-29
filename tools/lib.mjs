// Shared helpers for the browser tests (puppeteer-core + the installed Chrome).
import puppeteer from 'puppeteer-core'
export const URL_ = process.env.GAME_URL ?? 'http://localhost:5173'
export async function launch(extra = []) {
  // A failed test must not leave a browser sitting in the room.
  process.on('uncaughtException', (e) => { console.error(e); browser?.process()?.kill(); process.exit(1) })
  let browser = null
  return browser = await puppeteer.launch({ executablePath: process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, protocolTimeout: 900000, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio', '--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', ...extra] })
}
export async function open(browser, { w = 1280, h = 720, mobile = false, dpr = 1, query = '', quiet = false } = {}) {
  const ctx = await browser.createBrowserContext()
  const page = await ctx.newPage()
  await page.setViewport({ width: w, height: h, isMobile: mobile, hasTouch: mobile, deviceScaleFactor: dpr })
  page.errors = []
  page.on('console', (m) => { if (m.type() === 'error' && !/404|Failed to load resource|ERR_CONNECTION/.test(m.text())) { page.errors.push(m.text()); if (!quiet) console.log('[console]', m.text().slice(0, 300)) } })
  page.on('pageerror', (e) => { page.errors.push(e.message); console.log('[pageerror]', e.message, e.stack?.split('\n')[1] ?? '') })
  await page.goto(`${URL_}/?${query}`)
  await page.waitForFunction('window.__game?.player', { timeout: 90000 })
  // Tests move the player about: not before the join put them at the start.
  if (!/offline/.test(query)) await page.waitForFunction("['online', 'offline'].includes(__game.net.status)", { timeout: 40000 })
  return page
}
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
