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
// Exercise a multi-line surname beside a short one in this disposable family.
const partner = persons.find(p => p.givenName === 'Liubov' && p.surname === 'Kim')
await api(`persons/${partner.id}`, { surname: 'Konstantinovskaya' }, 'PATCH')
const plates = (page) => page.locator('.pcard:has(.nm:is([title="Oleg Kim"], [title="Liubov Konstantinovskaya"])) .cap').evaluateAll((caps) => caps.map((cap) => {
  const { x, y, width, height } = cap.getBoundingClientRect()
  return [x, y, width, height]
}))
// The first text fragment can sit lower even when the caption boxes line up.
const nameOffsets = (page) => page.locator('.pcard:not(.afar) .nm').evaluateAll(names => names.flatMap(name => {
  const face = name.closest('.card-main').querySelector('.ava').getBoundingClientRect()
  if (face.right < 0 || face.left > innerWidth || face.bottom < 0 || face.top > innerHeight) return []
  const range = document.createRange()
  range.selectNodeContents(name)
  return [range.getClientRects()[0].top - face.bottom]
}))
const br = await browser()

for (const [lang, format, shape] of [['ru', 'auto', /\b\d{2}\.\d{2}\.\d{4}\b/], ['ru', 'iso', /\b\d{4}-\d{2}-\d{2}\b/], ['en', 'mdy-slash', /\b\d{2}\/\d{2}\/\d{4}\b/]]) {
  await api('settings', { dateFormat: format }, 'PATCH')
  const { page, ctx, errors } = await open(br, SIZES['desktop-1440'], { lang })
  await page.goto(O + '/')
  await page.locator('.pcard').first().waitFor({ timeout: 60000 })
  const card = page.locator('.pcard:has(.nm[title="Oleg Kim"])')
  const date = card.locator('.yr[data-full]')
  await date.waitFor({ timeout: 15000 })
  // The opening view can refit as the toolbar loads. Measure only once it has settled.
  await sleep(4100)
  await page.keyboard.press('Tab')
  await card.locator('.card-main').focus()
  await page.evaluate(() => document.fonts.ready)
  await page.waitForSelector('.world:not(.animate) .pcard .yr', { timeout: 10000 })
  ok('keyboard focus reveals the date', await date.evaluate(e => getComputedStyle(e, '::after').display === 'block'))
  await page.mouse.move(1, 1)
  await page.evaluate(() => document.activeElement.blur())
  // Keyboard centering can still be interpolating the scale at this point.
  await card.evaluate(async el => {
    await new Promise(requestAnimationFrame)
    await Promise.allSettled(el.closest('.world').getAnimations().map(animation => animation.finished))
  })
  const offsets = await nameOffsets(page)
  const beforeHover = await plates(page)
  ok('both partners have a plate', beforeHover.length === 2)
  ok('only years at rest', (await date.innerText()) === '1948–2010' && await date.evaluate(e => getComputedStyle(e, '::after').display === 'none'))
  const portrait = await card.locator('.ava').boundingBox()
  await page.mouse.move(portrait.x + portrait.width / 2, portrait.y + portrait.height / 2)
  await page.locator('.card-main > .rel.kin').first().waitFor({ timeout: 5000 })
  const text = await date.evaluate(e => {
    const full = getComputedStyle(e, '::after')
    return full.display === 'none' ? '' : full.content
  })
  const all = offsets.concat(await nameOffsets(page))
  ok('first lines align at rest and on hover', offsets.length > 1 && Math.max(...all) - Math.min(...all) <= 0.5)
  const afterHover = await plates(page)
  ok('hover keeps plates and neighbours still', JSON.stringify(beforeHover) === JSON.stringify(afterHover), JSON.stringify({ beforeHover, afterHover }))
  ok('kinship is below the plate', await page.locator('.cap .rel').count() === 0)
  ok(`chart cards: ${lang} / ${format} shows ${shape}`, shape.test(text), text.slice(0, 120))
  if (format === 'auto') ok('with the format left to the language, no card shows ISO dashes', !/\b\d{4}-\d{2}-\d{2}\b/.test(text))
  await shot(page, `date-format-chart-${lang}-${format}`)
  await page.mouse.move(1, 1)
  ok('leaving restores the years and clears the ring', await date.evaluate(e =>
    getComputedStyle(e, '::after').display === 'none' && getComputedStyle(e.parentElement).boxShadow === 'none'))
  if (lang === 'ru' && format === 'auto') {
    await page.getByRole('button', { name: /^Настройки/ }).first().click()
    const dialog = page.getByRole('dialog')
    await dialog.waitFor({ timeout: 20000 })
    const group = dialog.locator('[data-date-format="archive"]')
    await dialog.locator('nav .settings-item[title="Общие параметры"]').click()
    await group.waitFor({ timeout: 15000 })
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

await api(`persons/${partner.id}`, { surname: partner.surname }, 'PATCH')
const { persons: after } = await api('graph')
ok('what is stored did not change', dated.every((p) => after.find((a) => a.id === p.id)?.birthDate === before[p.id]))
await api('settings', { dateFormat: 'auto' }, 'PATCH')
await br.close()
finish()
