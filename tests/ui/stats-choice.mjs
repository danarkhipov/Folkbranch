// The owner's choice about anonymous install counting: a quiet card on Getting started until chosen, the exact payload on request, a switch
// in General settings, and nothing from the browser to anyone else. At the width of a window (914 px) and of a phone (390 px).
import { browser, finish, ok, open, O, shot, sleep } from './lib.mjs'

const SIZES = { 'window-914': { width: 914, height: 768 }, 'phone-390': { width: 390, height: 844 } }
const br = await browser()
const phone = (name) => name === 'phone-390'

/** Anything in the settings column that pokes out sideways, or a payload box wider than the column. */
const overflow = (page) => page.evaluate(() => {
  const col = document.querySelector('[data-settings-scroll]')
  const pre = document.querySelector('[data-test="stats-payload"] pre')
  return { column: col ? col.scrollWidth - col.clientWidth : 0, page: document.documentElement.scrollWidth - innerWidth, pre: pre ? pre.getBoundingClientRect().right - col.getBoundingClientRect().right : 0 }
})

// One size per run (FG_SIZE), each on a fresh copy: the card is shown once, so a second size would find it gone.
for (const [name, size] of Object.entries(SIZES).filter(([n]) => n === (process.env.FG_SIZE ?? 'window-914'))) {
  const { page, ctx, errors } = await open(br, size, { lang: 'en' })
  const outside = []
  page.on('request', (r) => { const u = new URL(r.url()); if (!['127.0.0.1', 'localhost'].includes(u.hostname) && !/^(data|blob):/.test(u.protocol + '')) outside.push(u.hostname) })
  await page.goto(O + '/')
  await page.locator('.pcard').first().waitFor({ timeout: 60000 })
  await page.getByRole('button', { name: /^Settings/ }).first().click()
  const dialog = page.getByRole('dialog')
  await dialog.waitFor({ timeout: 20000 })
  const go = async (label) => {
    const item = dialog.locator(`nav .settings-item[title="${label}"]`)
    if (phone(name)) await item.tap(); else await item.click()
    await dialog.getByRole('heading', { name: label, exact: true }).waitFor()
    await sleep(200)
  }
  await go('Getting started')
  const card = dialog.locator('[data-test="stats-card"]')
  await card.waitFor({ timeout: 20000 })
  ok(`the first-time card offers the choice, off by default: ${name}`, await card.getByRole('button', { name: 'Count me' }).isVisible() && await card.getByRole('button', { name: 'Not now' }).isVisible())
  ok(`nothing is promised that is not true: ${name}`, /off until you switch it on/.test(await card.innerText()))
  await card.getByRole('button', { name: 'What is sent' }).click()
  const payload = dialog.locator('[data-test="stats-payload"] pre')
  await payload.waitFor()
  const text = await payload.innerText()
  const fields = Object.keys(JSON.parse(text)).sort().join(',')
  ok(`the exact payload is shown: ${name}`, fields === 'arch,assistant,id,lang,os,people,run,v,version', fields)
  ok(`no id exists before the owner says yes: ${name}`, /random id is made/.test(text))
  const o = await overflow(page)
  ok(`the card does not scroll sideways: ${name}`, o.column <= 1 && o.page <= 1 && o.pre <= 1, JSON.stringify(o))
  await shot(page, `stats-card-${name}`)

  await card.getByRole('button', { name: 'Count me' }).click()
  await card.waitFor({ state: 'detached' })
  ok(`choosing hides the card: ${name}`, await card.count() === 0)

  if (phone(name)) await dialog.locator('[data-settings-back]').tap()
  await go('General settings')
  const box = dialog.locator('[data-test="stats-settings"]')
  const toggle = box.getByRole('switch', { name: 'Count me' })
  await toggle.waitFor()
  ok(`General settings shows counting on after the choice: ${name}`, await toggle.getAttribute('aria-checked') === 'true')
  await box.getByRole('button', { name: 'What is sent' }).click()
  const shown = JSON.parse(await dialog.locator('[data-test="stats-payload"] pre').innerText())
  ok(`now the payload carries a real random id: ${name}`, /^[0-9a-f-]{36}$/.test(shown.id), shown.id)
  const o2 = await overflow(page)
  ok(`General settings does not scroll sideways: ${name}`, o2.column <= 1 && o2.page <= 1 && o2.pre <= 1, JSON.stringify(o2))
  await shot(page, `stats-settings-${name}`)
  ok(`a link to the privacy page is there: ${name}`, /PRIVACY\.md$/.test(await box.getByRole('link').getAttribute('href') ?? ''))
  await toggle.click()
  await page.waitForFunction(() => document.querySelector('[data-test="stats-settings"] [role="switch"]')?.getAttribute('aria-checked') === 'false')
  ok(`switching off works at any time: ${name}`, true)
  await page.reload()
  await page.locator('.pcard').first().waitFor({ timeout: 60000 })
  ok(`the browser asked no one but this server: ${name}`, outside.length === 0, [...new Set(outside)].join(', '))
  ok(`no page errors: ${name}`, errors.length === 0, errors.join(' | '))
  await ctx.close()
}
await br.close()
finish()
