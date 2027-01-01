// The AI assistant is a switch of the person's own (Settings > My account), on by default. Off: no button (the bottom row closes
// the gap, also on a phone), no panel, no code of it and no request to it, no Ctrl+J, no dock; on again: all back without a reload.
// It is kept on the server per person, so it survives a reload.
import { browser, COOKIE, finish, ok, open, O, shot, sleep, pressBar } from './lib.mjs'

const put = (on) => fetch(`${O}/api/v1/me/assistant-shown`, { method: 'PUT', headers: { cookie: COOKIE, origin: O, 'content-type': 'application/json' }, body: JSON.stringify({ on }) })
const ASSISTANT_API = /\/api\/(v1\/)?(assistant|agent)(\/|\?|$)/
await put(true)
/** A section of Settings by its name; on a phone the list and a section take turns, so go back to the list first. */
const goTo = async (dialog, name) => {
  const item = dialog.locator('nav .settings-item', { hasText: name }).first()
  // The window may still be its frame while its file comes (Data Saver fetches nothing ahead).
  await dialog.locator('nav .settings-item').first().waitFor({ state: 'attached', timeout: 30000 })
  if (!(await item.isVisible())) await dialog.locator('[data-settings-back]').click()
  await item.click()
}
const br = await browser()
for (const size of [{ width: 1440, height: 900 }, { width: 914, height: 992 }, { width: 390, height: 844 }]) {
  const L = `${size.width}`
  const { page, ctx, errors } = await open(br, size)
  page.setDefaultTimeout(15000)
  const asked = [], scripts = new Set()
  page.on('request', (r) => { if (ASSISTANT_API.test(new URL(r.url()).pathname)) asked.push(`${r.method()} ${new URL(r.url()).pathname}`); if (r.resourceType() === 'script') scripts.add(r.url()) })
  // With Data Saver nothing is fetched ahead in the background (components/warm-windows.ts), so what the press brings is the
  // chat's own code. Without it the chat may already be here by the press.
  await page.addInitScript(() => Object.defineProperty(navigator, 'connection', { value: { saveData: true }, configurable: true }))
  await page.goto(O + '/')
  await page.locator('.pcard').first().waitFor({ timeout: 60000 })
  await sleep(1000)
  const startup = new Set(scripts)
  const phone = size.width <= 640
  const entry = page.locator(phone ? '.main-bar .assistant-entry' : '.bottom-row .assistant-entry')
  const panel = page.locator('aside.assistant')
  const dock = () => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--dock-w').trim())
  ok(`${L} by default the AI button is there`, (await entry.count()) === 1)

  // Open the chat, to count the code it brings and to turn the switch off with it open.
  await entry.click(); await panel.waitFor({ timeout: 20000 }); await sleep(800)
  const onOpen = [...scripts].filter((url) => !startup.has(url))
  ok(`${L} opening the chat loads its deferred scripts`, onOpen.length > 0, String(onOpen.length))
  const docked = (await dock()) !== '0px' && (await dock()) !== ''
  if (size.width >= 1000) ok(`${L} the chat is docked: the app has stepped aside`, docked, await dock())
  await shot(page, `assistant-toggle-on-${L}`)

  // The full-screen phone chat covers Settings until it is dismissed.
  if (phone) {
    await panel.locator('header [data-kit=close-button]').click()
    await panel.waitFor({ state: 'hidden' })
  }
  await pressBar(page, /^Settings/)
  const dialog = page.getByRole('dialog'); await dialog.waitFor()
  await goTo(dialog, 'My account')
  const sw = dialog.getByRole('switch', { name: 'AI assistant' })
  await sw.waitFor()
  ok(`${L} Settings > My account has the switch, on`, (await sw.getAttribute('aria-checked')) === 'true')
  ok(`${L} with its one-line description`, (await dialog.getByText('Show the AI assistant button and chat. Turn off if you do not use it.').count()) === 1)
  await page.evaluate(() => { window.__same = 1 })
  const sent = asked.length
  await sw.click()
  await page.waitForFunction(() => !document.querySelector('.assistant-entry'), null, { timeout: 10000 })
  await sleep(600)
  ok(`${L} after switching off: the button, the panel and the dock are gone`, (await entry.count()) === 0 && (await panel.count()) === 0 && ['0px', ''].includes(await dock()), await dock())
  ok(`${L} the switch stays reachable and says off`, (await sw.getAttribute('aria-checked')) === 'false' && await sw.isVisible())
  ok(`${L} focus stays on the switch`, await sw.evaluate((el) => document.activeElement === el))
  ok(`${L} turning it off made no call to the assistant`, asked.length === sent, asked.slice(sent).join(','))
  await shot(page, `assistant-toggle-settings-${L}`)
  // The AI screens say why it is missing.
  await dialog.getByRole('button', { name: /^Close/ }).first().click()
  await sleep(500)
  ok(`${L} the same page, no reload`, (await page.evaluate(() => window.__same)) === 1)
  if (phone) {
    ok(`${L} the main bar keeps More without a second row`, await page.locator('.main-bar .more-trigger').isVisible() && await page.locator('.bottom-row').count() === 0)
  } else ok(`${L} the bottom row has no AI button and no gap: the view bar stands at its left edge`, await page.evaluate(() => {
    const row = document.querySelector('.bottom-row'), first = row?.firstElementChild
    return !!first && first.classList.contains('view-bar') && Math.abs(first.getBoundingClientRect().left - row.getBoundingClientRect().left) < 1
  }))
  const afterOff = asked.length
  await page.locator('body').click({ position: { x: 3, y: 3 } }).catch(() => {})
  await page.keyboard.press('Control+j'); await sleep(500)
  ok(`${L} Ctrl+J does nothing`, (await panel.count()) === 0 && ['0px', ''].includes(await dock()))
  await shot(page, `assistant-toggle-off-${L}`)
  if (size.width === 1440) {
    await page.goto(`${O}/?view=map`)
    await page.locator('.map-face').first().waitFor({ state: 'attached', timeout: 60000 })
    await sleep(1200)
    ok(`${L} on the map, the view controls remain without the assistant`, await page.locator('.bottom-row .view-bar').isVisible() && (await page.locator('.assistant-entry').count()) === 0)
    await shot(page, `assistant-toggle-map-off-${L}`)
  }

  // Kept for the person: a reload, and the AI screen of the owner with its line.
  await page.goto(O + '/')
  await page.locator('.pcard').first().waitFor({ timeout: 60000 })
  scripts.clear()
  await page.reload()
  await page.locator('.pcard').first().waitFor({ timeout: 60000 })
  await sleep(1500)
  ok(`${L} after a reload it is still off, and nothing of it is asked`, (await page.locator('.assistant-entry').count()) === 0 && asked.length === afterOff, asked.slice(afterOff).join(','))
  ok(`${L} the hidden assistant loads none of the chat scripts`, onOpen.every((url) => !scripts.has(url)), onOpen.filter((url) => scripts.has(url)).join(', '))
  await pressBar(page, /^Settings/)
  await dialog.waitFor()
  await goTo(dialog, /^AI$/)
  await dialog.locator('[data-assistant-hidden]').waitFor()
  ok(`${L} Settings > AI says the assistant is hidden and where to turn it on`, /Settings > My account/.test(await dialog.locator('[data-assistant-hidden]').innerText()))
  await shot(page, `assistant-toggle-ai-screen-${L}`)

  // On again, live.
  await goTo(dialog, 'My account')
  await page.evaluate(() => { window.__same = 2 })
  await dialog.getByRole('switch', { name: 'AI assistant' }).click()
  await entry.waitFor()
  ok(`${L} on again: the button is back without a reload`, (await page.evaluate(() => window.__same)) === 2)
  await dialog.getByRole('button', { name: /^Close/ }).first().click()
  await sleep(400)
  await entry.click(); await panel.waitFor({ timeout: 20000 })
  ok(`${L} and the chat opens`, (await panel.count()) === 1)
  ok(`${L} no script error`, errors.length === 0, errors.join(' | '))
  await ctx.close()
  await put(true)
}
await put(true)
await br.close()
finish()
