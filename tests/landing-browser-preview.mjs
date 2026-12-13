import assert from 'node:assert/strict'
import path from 'node:path'
import { chromium } from 'playwright-core'
import { createStaticPreviewServer } from './static-preview-server.mjs'

const output = path.resolve('landing/.generated-browser-preview')
const suppliedOrigin = process.env.LANDING_PREVIEW_ORIGIN
if (suppliedOrigin) {
  const url = new URL(suppliedOrigin)
  assert.equal(url.protocol, 'http:')
  assert.ok(url.hostname === '127.0.0.1' || url.hostname === 'localhost', 'real nginx smoke is restricted to a local container')
}
const host = suppliedOrigin ? null : createStaticPreviewServer(output, { allowPath: (pathname) => !pathname.startsWith('/api/') && pathname !== '/api' })
const unexpected = host?.unexpected ?? []
const origin = suppliedOrigin ?? await host.listen()
const apiRequests = []
const externalRequests = []
let browser
let activePage

async function guardNetwork(context) {
  await context.route('**/*', (route) => {
    const url = new URL(route.request().url())
    if (url.origin !== origin) {
      externalRequests.push(`${url.origin}${url.pathname}`)
      return route.abort()
    }
    if (/^\/api(?:\/|$)/.test(url.pathname)) {
      apiRequests.push(url.pathname)
      return route.abort()
    }
    return route.continue()
  })
}

async function clickPreview(page, landingPath, linkName, language, archiveLanguage) {
  activePage = page
  await page.goto(`${origin}${landingPath}`)
  const cta = page.getByRole('link', { name: linkName }).first()
  assert.equal(await cta.getAttribute('href'), `/browser-demo/?lang=${language}`)
  const [navigation] = await Promise.all([page.waitForNavigation(), cta.click()])
  await page.waitForURL((url) => url.origin === origin && url.pathname === '/browser-demo/' && url.search === `?lang=${language}`)
  const responseHeaders = await navigation?.allHeaders()
  assert.equal(responseHeaders?.['cross-origin-opener-policy'], 'same-origin')
  assert.equal(responseHeaders?.['cross-origin-embedder-policy'], 'require-corp')
  assert.equal(responseHeaders?.['x-content-type-options'], 'nosniff')
  assert.equal(responseHeaders?.['referrer-policy'], 'strict-origin-when-cross-origin')
  assert.equal(responseHeaders?.['x-frame-options'], 'SAMEORIGIN')
  assert.equal(responseHeaders?.['strict-transport-security'], 'max-age=31536000')
  assert.equal(responseHeaders?.['cache-control'], 'no-cache')
  await page.locator('.pcard').first().waitFor({ timeout: 20000 })
  await page.waitForFunction(([lang, archive]) => document.documentElement.lang === lang && document.documentElement.dataset.archiveLang === archive, [language, archiveLanguage])
  assert.equal(new URL(page.url()).origin, origin, 'the landing CTA must enter the preview on the same origin')
  const headers = await page.evaluate(() => ({ isolated: crossOriginIsolated, sharedArrayBuffer: typeof SharedArrayBuffer !== 'undefined' }))
  assert.ok(headers.isolated && headers.sharedArrayBuffer, 'COOP/COEP must make the static preview cross-origin isolated')
  const treeLabel = { en: 'Tree', ru: 'Схема', es: 'Árbol', ca: 'Arbre' }[language]
  assert.ok(treeLabel, 'missing localized tree label')
  await page.getByRole('radio', { name: treeLabel }).waitFor()
  return page
}

try {
  browser = await chromium.launch({ channel: 'chrome', headless: true })

  // The EN and RU seed checks use separate browser contexts so each starts with a clean OPFS archive.
  const englishContext = await browser.newContext({ locale: 'en-US' })
  await guardNetwork(englishContext)
  const englishPage = await englishContext.newPage()
  await clickPreview(englishPage, '/', 'Open Folkbranch demo', 'en', 'en')
  await englishPage.locator('.pcard', { hasText: 'Stephen Whitlock' }).first().waitFor({ timeout: 10000 })
  const wasmHeaders = await englishPage.evaluate(async () => {
    const response = await fetch('/browser-demo/sqlite3.wasm', { method: 'HEAD' })
    return {
      ok: response.ok,
      type: response.headers.get('content-type'),
      cache: response.headers.get('cache-control'),
      noSniff: response.headers.get('x-content-type-options'),
      opener: response.headers.get('cross-origin-opener-policy'),
      embedder: response.headers.get('cross-origin-embedder-policy'),
    }
  })
  assert.deepEqual(wasmHeaders, { ok: true, type: 'application/wasm', cache: 'no-cache', noSniff: 'nosniff', opener: 'same-origin', embedder: 'require-corp' }, 'the static server must expose SQLite WASM with correct security headers and MIME type')

  // A person edit proves that a later RU query changes only the UI language; the stored EN archive remains intact.
  const visibleCard = await englishPage.waitForFunction(() => Array.from(document.querySelectorAll('.pcard')).find((card) => {
    const box = card.getBoundingClientRect()
    const x = box.left + box.width / 2
    const y = box.top + box.height / 2
    return x > 0 && y > 0 && x < innerWidth && y < innerHeight && card.contains(document.elementFromPoint(x, y))
  })?.getAttribute('data-person'))
  const personId = await visibleCard.jsonValue()
  await englishPage.locator(`[data-person="${personId}"]`).click()
  const givenName = englishPage.getByLabel('Given name').first()
  await givenName.waitFor()
  await givenName.fill('PreservedLocalPreviewPerson')
  await givenName.press('Enter')
  await englishPage.locator('.pcard', { hasText: 'PreservedLocalPreviewPerson' }).first().waitFor()
  await clickPreview(englishPage, '/ru/', 'Открыть демо Folkbranch', 'ru', 'en')
  await englishPage.locator('.pcard', { hasText: 'PreservedLocalPreviewPerson' }).first().waitFor()
  await englishPage.locator('.pcard', { hasText: 'Stephen Whitlock' }).first().waitFor()

  const russianContext = await browser.newContext({ locale: 'en-US' })
  await guardNetwork(russianContext)
  const russianPage = await russianContext.newPage()
  await clickPreview(russianPage, '/ru/', 'Открыть демо Folkbranch', 'ru', 'ru')
  await russianPage.locator('.pcard', { hasText: 'Сергей' }).first().waitFor({ timeout: 10000 })

  for (const [lang, label] of [['es', 'Abrir la demo de Folkbranch'], ['ca', 'Obre la demo de Folkbranch']]) {
    const context = await browser.newContext({ locale: 'en-US' })
    await guardNetwork(context)
    await clickPreview(await context.newPage(), `/${lang}/`, label, lang, lang)
    await context.close()
  }

  const fallbackContext = await browser.newContext({ locale: 'ru-RU' })
  await guardNetwork(fallbackContext)
  const fallbackPage = await fallbackContext.newPage()
  await fallbackPage.goto(`${origin}/browser-demo/?lang=invalid`)
  await fallbackPage.locator('.pcard').first().waitFor({ timeout: 20000 })
  await fallbackPage.waitForFunction(() => document.documentElement.lang === 'ru' && document.documentElement.dataset.archiveLang === 'ru')

  assert.deepEqual(apiRequests, [], 'the landing-to-preview journey must never call the server API')
  assert.deepEqual(externalRequests, [], 'the landing-to-preview journey must not load another origin')
  assert.deepEqual(unexpected, [], 'all preview assets and seeds must be present in the generated landing output')
  console.log('PASS: EN/ES/RU/CA landing CTAs open same-origin browser previews with isolated seeds and language fallback')
} catch (error) {
  const details = await activePage?.evaluate(() => ({ url: location.href, lang: document.documentElement.lang, archiveLang: document.documentElement.dataset.archiveLang, text: document.body.innerText.slice(0, 400) })).catch(() => null)
  console.error(`Landing preview smoke failed; page=${JSON.stringify(details)}; API=${JSON.stringify(apiRequests)}; external=${JSON.stringify(externalRequests)}; unexpected=${JSON.stringify(unexpected)}`)
  throw error
} finally {
  await browser?.close()
  await host?.close()
}
