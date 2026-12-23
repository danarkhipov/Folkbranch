// The demo's first screen on a slow line (node tests/demo-loader.mjs [origin], after pnpm build:demo-website): the loader's step
// is named in the page's language from the first time it is seen, never first in English, and its bar moves from the first
// seconds, while the demo's own files are still coming (components/ui/loader-progress.ts, scripts/browser-demo-ui.mjs). Beside
// the step and the bar it says one short line, nothing more.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { createStaticPreviewServer } from './static-preview-server.mjs'

const host = createStaticPreviewServer('.local/browser-demo-website')
const origin = process.argv[2] || await host.listen()
const browser = await chromium.launch({ headless: true, args: ['--use-mock-keychain', '--password-store=basic'] })
try {
  const page = await browser.newPage({ viewport: { width: 360, height: 800 }, hasTouch: true, isMobile: true, locale: 'ru-RU' })
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
  await cdp.send('Network.enable')
  // Chrome's own "Slow 4G".
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 562.5, downloadThroughput: 1.6 * 1024 * 1024 * 0.9 / 8, uploadThroughput: 750 * 1024 * 0.9 / 8 })
  await page.addInitScript(() => {
    const L = window.__demoLoader = { names: [], bars: [] }
    const t0 = performance.now()
    const look = () => {
      const block = document.querySelector('#demo-message:not([hidden]) .fb-progress, #app .fb-progress.on')
      const name = block?.querySelector('.fb-step')?.textContent
      if (name && L.names.at(-1) !== name) L.names.push(name)
      const box = document.getElementById('demo-message')
      if (box && !box.hidden && name) { L.note ??= box.querySelector('.fb-demo-note')?.textContent ?? null; L.texts ??= [...box.querySelectorAll('h1, h2, p')].length }
      if (block?.classList.contains('on')) {
        const track = block.querySelector('.fb-bar'), fill = track.querySelector('i')
        L.bars.push([Math.round(performance.now() - t0), fill.getBoundingClientRect().width / track.getBoundingClientRect().width])
      }
      if (!window.__fbProgress?.log.some(([, event]) => event === 'finish')) requestAnimationFrame(look)
      else L.done = true
    }
    requestAnimationFrame(look)
  })
  await page.goto(origin + '/?lang=ru', { waitUntil: 'commit' })
  await page.locator('.pcard').first().waitFor({ timeout: 90000 })
  await page.waitForFunction(() => window.__demoLoader.done)
  const { names, bars, note, texts } = await page.evaluate(() => window.__demoLoader)
  assert.equal(note, 'Вымышленная семья. Изменения не сохраняются.', `one short line under the bar: «${note}»`)
  assert.equal(texts, 1, `no heading, no other paragraph: ${texts} blocks of text`)
  assert.ok(names.length > 0 && names.every((n) => /[а-яё]/i.test(n)), `every step named in Russian from the first: ${names.join(' · ')}`)
  assert.equal(new Set(names.map(n => n.split(' ')[0])).size, names.length, names.join(' · '))
  assert.ok(names.some(n => ['Подключаем библиотеки', 'Готовим инструменты', 'Настраиваем оформление'].includes(n)), names.join(' · '))
  const first = bars[0], soon = bars.filter(([t]) => t <= first[0] + 3000).at(-1)
  assert.equal(first[1], 0, 'the first visible frame starts empty')
  assert.ok(bars.slice(1).every(([, value], i) => value >= bars[i][1] - 0.005 && value - bars[i][1] <= 0.15), 'no jumps or reversals')
  assert.ok(first[0] < 2500, `the bar is shown within 2.5 s: at ${first[0]} ms`)
  assert.ok(soon[1] > first[1] + 0.03, `it moves in its first 3 s: ${Math.round(first[1] * 100)} → ${Math.round(soon[1] * 100)} %`)
  console.log(`PASS: the demo's loader speaks Russian from the first (${names.join(' · ')}) and its bar moves from ${first[0]} ms (${Math.round(first[1] * 100)} → ${Math.round(soon[1] * 100)} % in 3 s)`)
} finally {
  await browser.close()
  await host.close()
}
