// Exercise the runtime consent script without contacting PostHog or using a real project.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'

const site = new URL('../site/', import.meta.url)
const output = new URL('build/', import.meta.url)
fs.mkdirSync(output, { recursive: true })
const profile = fs.mkdtempSync(fileURLToPath(new URL('consent-', output)))
const context = await chromium.launchPersistentContext(profile, {
  headless: true, args: ['--use-mock-keychain', '--password-store=basic'],
})
try {
  for (const lang of ['es', 'en', 'ru', 'ca']) {
    const page = await context.newPage()
    await page.addInitScript(() => { Object.defineProperty(navigator, 'webdriver', { get: () => false }); Object.defineProperty(navigator, 'userAgent', { get: () => 'Mozilla/5.0 Chrome/131' }) })
    const origin = 'https://' + lang + '.invalid'
    const prefix = lang === 'en' ? '/' : '/' + lang + '/'
    const events = []
    await page.route('**/*', route => {
      const request = route.request()
      const url = new URL(request.url())
      if (url.href === 'https://eu.i.posthog.com/batch/') {
        assert.equal(request.headers().referer, undefined)
        assert.doesNotMatch(request.postData(), /private-test-value/)
        events.push(...request.postDataJSON().batch)
        return route.fulfill({ json: { status: 1 } })
      }
      if (url.origin !== origin) return route.abort()
      if (url.pathname === '/analytics-policy') return route.fulfill({ body: 'prompt' })
      if (url.pathname === '/analytics.js') return route.fulfill({ path: fileURLToPath(new URL('analytics.js', site)) })
      if (url.pathname === prefix) {
        const html = fs.readFileSync(new URL('.' + prefix + 'index.html', site), 'utf8')
        return route.fulfill({ contentType: 'text/html', body: html.replace('</body>', '<script data-ph-project="phc_test" src="/analytics.js"></script></body>') })
      }
      return route.abort()
    })
    await page.goto(origin + prefix + '?code=private-test-value#private-test-value')
    const panel = page.locator('#fb-consent-panel')
    await panel.waitFor({ state: 'visible', timeout: 4000 })
    assert.equal(await panel.locator('a').getAttribute('href'), (lang === 'ca' ? '/' : prefix) + 'privacy/')
    assert.equal(events.length, 0)
    await panel.locator('button').last().click()
    await page.locator('#fb-consent-choice').click()
    assert.equal(events.length, 0)
    await panel.locator('button').first().click()
    await page.evaluate(() => document.addEventListener('click', e => e.preventDefault(), true))
    const template = page.locator('a[href="https://railway.com/deploy/folkbranch-private-family-tree"]').first()
    await template.click({ timeout: 4000 })
    await page.waitForTimeout(300)
    const actions = () => events.filter(e => e.event === 'landing_action' && e.properties.action === 'railway')
    assert.equal(actions().length, 1)
    assert.equal(events.find(e => e.event === '$pageview')?.properties.language, lang)
    await page.locator('#fb-consent-choice').click()
    await panel.locator('button').last().click()
    await template.click({ timeout: 4000 })
    await page.waitForTimeout(200)
    assert.equal(actions().length, 1)
    console.log(lang, 'consent, privacy link, filtered URL, Railway click and withdrawal passed')
    await page.close()
  }
} finally {
  await context.close()
  fs.rmSync(profile, { recursive: true, force: true })
}
