// The date format: the chart's cards show dates in the format the archive chose (ISO and the language's own), the setting
// in Settings shows each choice with a live sample, and what is stored never changes.
import { browser, finish, ok, open, O, COOKIE, shot, SIZES, sleep } from './lib.mjs'

const api = async (path, json, method) => {
  const r = await fetch(`${O}/api/v1/${path}`, { method: method ?? (json ? 'POST' : 'GET'), headers: { cookie: COOKIE, origin: O, 'content-type': 'application/json' }, body: json ? JSON.stringify(json) : undefined })
  if (!r.ok) throw new Error(`${path} answered ${r.status}: ${await r.text()}`)
  return r.json()
}
const { persons } = await api('graph')
const dated = persons.filter((p) => /^\d{4}-\d{2}-\d{2}$/.test(p.birthDate ?? ''))
ok('the family has people with a full birth date', dated.length > 0, `${dated.length}`)
const before = Object.fromEntries(dated.map((p) => [p.id, p.birthDate]))
const years = async (page) => (await page.locator('.pcard .yr').allTextContents()).join(' | ')
const br = await browser()

for (const [lang, format, shape] of [['ru', 'auto', /\b\d{2}\.\d{2}\.\d{4}\b/], ['ru', 'iso', /\b\d{4}-\d{2}-\d{2}\b/], ['en', 'mdy-slash', /\b\d{2}\/\d{2}\/\d{4}\b/]]) {
  await api('settings', { dateFormat: format }, 'PATCH')
  const { page, ctx, errors } = await open(br, SIZES['desktop-1440'], { lang })
  await page.goto(O + '/')
  await page.locator('.pcard').first().waitFor({ timeout: 60000 })
  await sleep(500)
  const text = await years(page)
  ok(`chart cards: ${lang} / ${format} shows ${shape}`, shape.test(text), text.slice(0, 120))
  if (format === 'auto') ok('with the format left to the language, no card shows ISO dashes', !/\b\d{4}-\d{2}-\d{2}\b/.test(text))
  await shot(page, `date-format-chart-${lang}-${format}`)
  if (lang === 'ru' && format === 'auto') {
    await page.getByRole('button', { name: /^Настройки/ }).first().click()
    const dialog = page.getByRole('dialog')
    await dialog.waitFor({ timeout: 20000 })
    const group = dialog.locator('[data-date-format="archive"]')
    const items = dialog.locator('nav .settings-item')
    for (let i = 0; i < await items.count() && !(await group.count()); i++) { await items.nth(i).click(); await sleep(200) }
    ok('Settings has the date-format choice with a live sample on each', (await group.locator('[data-sample]').count()) >= 5)
    const samples = await group.locator('[data-sample]').allTextContents()
    ok('the samples are one date in each format', samples.includes('23.08.1970') && samples.includes('1970-08-23') && samples.includes('08/23/1970') && samples.includes('23 августа 1970'), samples.join(' | '))
    await group.locator('[data-choice="iso"]').click()
    await page.waitForFunction(() => document.documentElement.dataset.dateFormat === 'iso', null, { timeout: 15000 })
    ok('choosing a format changes the screen at once', (await page.evaluate(() => document.documentElement.dataset.dateFormat)) === 'iso')
    await shot(page, 'date-format-settings')
  }
  ok(`no page errors: ${lang} / ${format}`, errors.length === 0, errors.join('; '))
  await ctx.close()
}

const { persons: after } = await api('graph')
ok('what is stored did not change', dated.every((p) => after.find((a) => a.id === p.id)?.birthDate === before[p.id]))
await api('settings', { dateFormat: 'auto' }, 'PATCH')
await br.close()
finish()
