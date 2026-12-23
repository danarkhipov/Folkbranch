// Story focus follows the entry while the timeline plays, then gives the whole family back.
import { browser, finish, ok, open, O } from './lib.mjs'

const br = await browser()
const { page, ctx, errors } = await open(br, { width: 1440, height: 900 })
await page.goto(`${O}/?view=map&y=1948`)
await page.locator('.map-face').first().waitFor({ state: 'attached', timeout: 60000 })
await page.locator('.chronicle-tab').click()
await page.getByRole('button', { name: 'Show only those it touched' }).click()
await page.locator('.family-map.storying').waitFor()
for (let i = 0; i < 3; i++) await page.getByRole('button', { name: /^Speed:/ }).click()
await page.getByRole('button', { name: 'Play', exact: true }).click()
const captionWhilePlaying = await page.locator('.map-caption').innerText()
ok('family events remain visible while the timeline plays', captionWhilePlaying.includes('Family'), captionWhilePlaying)
await page.waitForFunction(() => Number(document.querySelector('.map-track')?.getAttribute('aria-valuenow')) >= 1952, null, { timeout: 30000 })
ok('story focus ends as playback leaves the entry', await page.locator('.family-map.storying').count() === 0)
await page.goto(`${O}/?view=map&y=1948`)
await page.locator('.map-face').first().waitFor({ state: 'attached', timeout: 60000 })
await page.locator('.chronicle-tab').click()
await page.getByRole('button', { name: 'Show only those it touched' }).click()
await page.locator('[data-chronicle-line]', { hasText: 'Gregory Harlan' }).click()
await page.locator('.family-map.focusing').waitFor()
await page.getByRole('button', { name: 'The whole family', exact: true }).click()
ok('the whole family also stops following a relative', await page.locator('.family-map.focusing').count() === 0)

// One person can have several lines, including dates outside the entry's span.
const saved = await page.evaluate(async () => {
  const graph = await (await fetch('/api/v1/graph')).json()
  const personId = graph.persons.find((person) => person.givenName === 'Gregory' && person.surname === 'Harlan').id
  const response = await fetch('/api/v1/chronicle/lines-outside', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ from: '1948', lead: true, title: { en: 'Lines outside' }, people: [
    { personId, at: '1930', text: { en: 'Earlier event' } },
    { personId, at: '1970', text: { en: 'Later event' } },
    { personId, at: '1100', text: { en: 'Before birth' } },
  ] }) })
  return response.status
})
ok('a person can have two dated lines in an entry', saved === 200)
for (const [label, expected] of [['Earlier event', 1930], ['Later event', 1970], ['Before birth', 1920]]) {
  await page.goto(`${O}/?view=map&y=1948`)
  await page.locator('.map-face').first().waitFor({ state: 'attached', timeout: 60000 })
  await page.locator('.chronicle-tab').click()
  await page.locator('[data-chronicle-line]', { hasText: label }).click()
  await page.waitForFunction((year) => Number(document.querySelector('.map-track')?.getAttribute('aria-valuenow')) === year, expected, { timeout: 5000 }).catch(() => {})
  const track = page.locator('.map-track')
  const actual = await track.getAttribute('aria-valuenow')
  ok(`the ${label.toLowerCase()} opens the expected year`, Number(actual) === expected, `got ${actual}, range ${await track.getAttribute('aria-valuemin')}–${await track.getAttribute('aria-valuemax')}`)
}
ok('no script error during playback', errors.length === 0, errors.join(' | '))
await ctx.close()
await br.close()
finish()
