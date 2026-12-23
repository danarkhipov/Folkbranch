// Making a marker of one's own on the card: Genogram tab → add → «Make your own marker» offers the same as Settings: an
// icon searched over the library (English and Russian), a colour, an upload of a picture (a scripted SVG is refused),
// a preview; the kind is saved with them in one go, then added to the card and drawn on the chart. 914 and 390 px.
import { browser, finish, ok, open, O, COOKIE, shot, sleep } from './lib.mjs'

const api = async (path, json, method) => {
  const r = await fetch(`${O}/api/v1/${path}`, { method: method ?? (json ? 'POST' : 'GET'), headers: { cookie: COOKIE, origin: O, 'content-type': 'application/json' }, body: json ? JSON.stringify(json) : undefined })
  if (!r.ok) throw new Error(`${path} answered ${r.status}: ${await r.text()}`)
  return r.json()
}
const { persons } = await api('graph')
const people = { 'window-914': persons.find((p) => p.givenName === 'Basil'), 'phone-390': persons.find((p) => p.givenName === 'Jean') }
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')
const GOOD_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2"/></svg>'
const BAD_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><script>alert(1)</script><circle cx="12" cy="12" r="8"/></svg>'
const br = await browser()

for (const [label, size] of [['window-914', { width: 914, height: 992 }], ['phone-390', { width: 390, height: 844 }]]) {
  const person = people[label]
  const kindName = `Own icon ${label}`
  const { page, ctx, errors } = await open(br, size)
  await page.goto(`${O}/?p=${person.id}`)
  await page.locator('.panel').waitFor({ timeout: 60000 })
  await sleep(1200)
  await page.locator('.panel').getByRole('tab', { name: 'Genogram' }).click()
  await page.getByRole('button', { name: 'Add markers' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: /Make your own marker/ }).click()
  const form = dialog.locator('form[data-own-marker]')
  await form.waitFor({ timeout: 5000 })
  await form.getByLabel('Name of the marker').fill(kindName)
  ok(`${label}: the form has a preview, colours, an icon search and an upload`, await form.locator('[data-marker-preview]').isVisible() && (await form.getByRole('radiogroup', { name: 'Color' }).getByRole('radio').count()) >= 8 && await form.getByLabel('Find an icon').isVisible() && await form.getByRole('button', { name: 'Upload an icon' }).isVisible())

  // The search finds in Russian as well as English; pick one, choose a colour.
  const search = form.getByLabel('Find an icon')
  const grid = form.getByRole('radiogroup', { name: 'Icon' })
  await search.fill('дом')
  await grid.getByRole('radio', { name: 'house', exact: true }).waitFor({ timeout: 5000 })
  ok(`${label}: a Russian word finds the icon`, (await grid.getByRole('radio', { name: 'house', exact: true }).count()) === 1)
  await search.fill('house')
  const house = grid.getByRole('radio', { name: 'house', exact: true })
  await house.waitFor({ timeout: 5000 })
  const box = await house.boundingBox()
  ok(`${label}: an icon in the grid is at least 40 px to touch`, box.width >= 39.5 && box.height >= 39.5, JSON.stringify(box))
  await house.click()
  ok(`${label}: the chosen icon is marked`, (await house.getAttribute('aria-checked')) === 'true')
  const teal = form.getByRole('radiogroup', { name: 'Color' }).getByRole('radio', { name: 'Teal', exact: true })
  const tb = await teal.boundingBox()
  ok(`${label}: a colour is at least 40 px to touch on a phone`, label === 'window-914' || (tb.width >= 39.5 && tb.height >= 39.5), JSON.stringify(tb))
  await teal.click()
  const swatch = await teal.evaluate((el) => getComputedStyle(el).backgroundColor)
  const prev = await form.locator('[data-marker-preview] > span').first().evaluate((el) => ({ bg: getComputedStyle(el).backgroundColor, svg: el.querySelector('svg')?.innerHTML ?? '' }))
  const houseDrawing = await house.locator('svg').innerHTML()
  ok(`${label}: the preview shows the chosen icon and colour`, prev.bg === swatch && prev.svg === houseDrawing && houseDrawing.length > 20, JSON.stringify({ swatch, prev }))
  await shot(page, `own-marker-form-${label}`)
  const sw = await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)
  ok(`${label}: the page does not scroll sideways`, sw)

  // Upload: a scripted SVG is refused with the reason, nothing is kept.
  await form.getByLabel('Upload an icon').setInputFiles({ name: 'bad.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(BAD_SVG) })
  await form.getByRole('alert').waitFor({ timeout: 5000 })
  ok(`${label}: an SVG with a script is refused, and says why`, /without scripts or links/.test(await form.getByRole('alert').innerText()) && (await form.getByRole('button', { name: 'Remove the uploaded icon' }).count()) === 0)
  await form.getByLabel('Upload an icon').setInputFiles({ name: 'ok.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(GOOD_SVG) })
  await form.getByRole('button', { name: 'Remove the uploaded icon' }).waitFor({ timeout: 5000 })
  ok(`${label}: a plain SVG is taken, and the refusal goes`, (await form.getByRole('alert').count()) === 0)
  await form.getByRole('button', { name: 'Remove the uploaded icon' }).click()
  ok(`${label}: it can be removed again`, (await form.getByRole('button', { name: 'Upload an icon' }).count()) >= 1 && (await house.getAttribute('aria-checked')) === 'true')

  // Save: the kind keeps icon and colour; it is chosen, and added with the card's Add.
  await form.getByRole('button', { name: 'Create and choose' }).scrollIntoViewIfNeeded()
  await form.getByRole('button', { name: 'Create and choose' }).click()
  await dialog.getByRole('button', { name: 'Add 1' }).waitFor({ timeout: 10000 })
  const kind = (await api('marker-kinds')).find((k) => k.label === kindName)
  ok(`${label}: the kind is saved with the chosen icon and colour`, kind?.color === 'teal' && (kind.icon === 'house' || kind.iconName === 'house') && !kind.image, JSON.stringify(kind && { ...kind, image: kind.image?.slice(0, 20) }))
  await dialog.getByRole('button', { name: 'Add 1' }).click()
  const chip = page.locator('.panel .geno-chip', { hasText: kindName })
  await chip.waitFor({ timeout: 10000 })
  const onCard = await chip.evaluate((el) => { const b = el.querySelector('span[aria-hidden]'); return { bg: getComputedStyle(b).backgroundColor, svg: b.querySelector('svg')?.innerHTML ?? '' } })
  ok(`${label}: the marker shows on the card with the chosen icon and colour`, onCard.bg === swatch && onCard.svg === houseDrawing, JSON.stringify(onCard))
  await shot(page, `own-marker-card-${label}`)
  await sleep(800)
  ok(`${label}: and it is on the person`, (await api('graph')).persons.find((p) => p.id === person.id).markers.some((m) => m.kind === kind.id))
  await page.locator('.panel header button[aria-label="Close"]').click()
  await sleep(600)
  const mark = page.locator(`[data-person="${person.id}"] .geno-mark`).first()
  await mark.waitFor({ timeout: 15000 })
  ok(`${label}: the chart draws it`, (await page.locator(`[data-person="${person.id}"] .geno-mark svg`).evaluateAll((l) => l.map((s) => s.innerHTML))).includes(houseDrawing) || (await mark.getAttribute('data-kinds') ?? '').includes(kind.id) || (await mark.getAttribute('aria-label') ?? '').includes(kindName))

  // A picture: a PNG is saved with the kind in one go; editing the kind from the picker opens the same fields.
  await page.locator(`.pcard[data-person="${person.id}"] .card-main`).click()
  await page.locator('.panel').waitFor({ timeout: 10000 })
  await page.locator('.panel').getByRole('tab', { name: 'Genogram' }).click()
  await page.getByRole('button', { name: 'Add markers' }).click()
  await dialog.getByRole('button', { name: /Make your own marker/ }).click()
  await form.getByLabel('Name of the marker').fill(`${kindName} PNG`)
  await form.getByLabel('Upload an icon').setInputFiles({ name: 'dot.png', mimeType: 'image/png', buffer: PNG })
  await form.getByRole('button', { name: 'Remove the uploaded icon' }).waitFor({ timeout: 5000 })
  await form.getByRole('button', { name: 'Create and choose' }).scrollIntoViewIfNeeded()
  await form.getByRole('button', { name: 'Create and choose' }).click()
  await dialog.getByRole('button', { name: 'Add 1' }).waitFor({ timeout: 10000 })
  const png = (await api('marker-kinds')).find((k) => k.label === `${kindName} PNG`)
  ok(`${label}: an uploaded PNG is saved with the kind`, png?.image?.startsWith('data:image/png;base64,'), png?.image?.slice(0, 30))
  const row = dialog.getByRole('listitem').filter({ hasText: `${kindName} PNG` })
  await row.scrollIntoViewIfNeeded()
  ok(`${label}: the newly created PNG is selected`, await row.locator('[aria-checked]').getAttribute('aria-checked') === 'true')
  await row.getByRole('button', { name: 'Edit this marker' }).click()
  await form.getByRole('radiogroup', { name: 'Icon' }).waitFor({ timeout: 5000 })
  ok(`${label}: editing an own kind from the picker opens the same fields`, (await form.getByRole('button', { name: 'Remove the uploaded icon' }).count()) === 1 && await form.getByLabel('Name of the marker').inputValue() === `${kindName} PNG`)
  await shot(page, `own-marker-edit-${label}`)
  await form.getByRole('button', { name: 'Cancel' }).click()
  ok(`${label}: no script errors`, errors.length === 0, errors.join(' | '))
  await ctx.close()
}
await br.close()
finish()
