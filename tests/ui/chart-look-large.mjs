// Chart style on a family of a thousand: the window draws only a sample, so a choice is on the screen at once, and the whole
// chart takes the new look in about the time it takes to lay it out.
import { browser, finish, ok, open, O, COOKIE, pressBar, sleep } from './lib.mjs'

const graph = await fetch(`${O}/api/v1/graph`, { headers: { cookie: COOKIE } }).then((r) => r.json())
const br = await browser()
const { page, ctx, errors } = await open(br, { width: 1440, height: 900 })
await page.goto(O + '/')
await page.locator('main#chart:not([data-opening])').waitFor({ state: 'attached', timeout: 90_000 })
await sleep(4000)
await pressBar(page, 'Chart style')
const win = page.locator('[data-look=window]')
await page.locator('[data-look-preview] .pcard').first().waitFor()
const cards = await page.locator('[data-look-preview] .pcard').count()
ok(`the preview of ${graph.persons.length} people draws a sample`, graph.persons.length >= 900 && cards >= 11 && cards <= 24, `${cards} cards`)
await win.getByRole('tab', { name: 'Lines' }).click()
// From the press to the frame that shows it.
const press = (name) => page.evaluate((label) => new Promise((done) => {
  const el = [...document.querySelectorAll('[data-look=window] [role=radio]')].find((x) => x.textContent === label)
  const at = performance.now()
  el.click()
  requestAnimationFrame(() => setTimeout(() => done(performance.now() - at)))
}), name)
const times = []
for (let i = 0; i < 5; i++) for (const name of ['Sharp corners', 'Smooth curves', 'Round corners', 'Stepped', 'Straight']) times.push(await press(name))
times.sort((a, b) => a - b)
ok('a choice is drawn at once', times[Math.floor(times.length * 0.9)] < 120, `median ${Math.round(times[Math.floor(times.length / 2)])} ms, nine of ten under ${Math.round(times[Math.floor(times.length * 0.9)])} ms`)
await press('Smooth curves')
const drawn = () => page.evaluate(() => [...document.querySelectorAll('.canvas path.line')].map((p) => p.getAttribute('d')).join(''))
const before = await drawn()
const at = Date.now()
await win.getByRole('button', { name: 'Apply' }).click()
await page.waitForFunction((old) => [...document.querySelectorAll('.canvas path.line')].map((p) => p.getAttribute('d')).join('') !== old, before, { polling: 'raf', timeout: 20_000 })
ok('the lines on the screen take the new look', Date.now() - at < 2500, `${Date.now() - at} ms`)
// A curve is drawn only for a small family whose children are near, and the opening view of a thousand may hold none such
// (which families it holds follows the records' ids): the curves are looked for on the whole chart.
await win.waitFor({ state: 'detached', timeout: 10_000 })
for (let i = 0; i < 12; i++) { await page.keyboard.press('-'); await sleep(150) }
const curved = await page.waitForFunction(() => [...document.querySelectorAll('.canvas path.line')].filter((p) => /C/.test(p.getAttribute('d'))).length, null, { timeout: 20_000 }).then((h) => h.jsonValue())
ok('the whole chart takes the new look', curved > 0, `${curved} curved lines`)
ok('no script error', !errors.length, errors.join(' | '))
await ctx.close()
await br.close()
finish()
