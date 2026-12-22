// Verify copy targets without touching the system clipboard or running any command.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { createStaticPreviewServer } from '../../tests/static-preview-server.mjs'

const host = createStaticPreviewServer('landing/site')
const origin = await host.listen()
const browser = await chromium.launch({ headless:true, args:['--use-mock-keychain','--password-store=basic'] })
try {
  const page = await browser.newPage({viewport:{width:390,height:844}})
  await page.route('**/*', route => route.request().url().startsWith(origin) ? route.continue() : route.abort())
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {value:{writeText:async text => { window.copied = text }}})
  })
  for (const path of ['/', '/ru/', '/es/', '/ca/', '/install/', '/ru/install/', '/es/install/']) {
    await page.goto(origin + path)
    const guide = path.endsWith('/install/')
    const commands = page.locator(guide ? 'main pre' : '#c-mac')
    assert.equal(await commands.count(), guide ? 18 : 1, path)
    for (const command of await commands.all()) {
      const value = await command.textContent()
      assert(value.trim())
      assert.equal(await command.evaluate(el => getComputedStyle(el).whiteSpace), 'pre')
      await page.evaluate(() => { window.copied = null })
      await command.locator('+ button').click({timeout:3000})
      assert.equal(await page.evaluate(() => window.copied), value, path)
    }
    if (!guide) {
      await page.locator('.showPrompt').click()
      await page.locator('.copyBox .copy').click()
      assert.equal(await page.evaluate(() => window.copied), await page.locator('#promptText').innerText())
    }
    for (const width of [320,390,820,1440]) {
      await page.setViewportSize({width,height:844})
      assert(await page.locator('header .demo-direct').isVisible())
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width,path)
      assert(await page.locator('.command-line button').evaluateAll(buttons=>buttons.every(button=>button.getBoundingClientRect().right<=innerWidth)))
    }
    console.log(path, 'clipboard contents and responsive controls OK')
  }
} finally { await browser.close(); await host.close() }
