// What the assistant can switch on the screen: the chart's and the map's layers. A model that costs nothing
// (tests/ui/model-stub.mjs) calls the tools; the panel must apply the answer to this browser, and nothing else.
import { browser, finish, ok, open, O, COOKIE, shot, sleep } from './lib.mjs'

const origin = { origin: O, cookie: COOKIE, 'content-type': 'application/json' }
await fetch(`${O}/api/v1/settings`, { method: 'PATCH', headers: origin, body: JSON.stringify({ assistantEnabled: '1' }) })

const br = await browser()
const { page, ctx, errors } = await open(br, { width: 1440, height: 900 }, { lang: 'en' })
await page.goto(O + '/')
await page.locator('.pcard').first().waitFor({ timeout: 60000 })
const stored = (key) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null'), key)
ok('the chart shows every layer to begin with', (await stored('folkbranch.chart.layers.2'))?.markers !== false)

await page.getByRole('button', { name: /^AI/ }).first().click()
const box = page.getByRole('textbox').last()
await box.waitFor({ timeout: 20000 })
await box.fill('CALL:use_tools:{"groups":["screen"]};set_chart_layers:{"markers":false,"ties":false,"hiddenCategories":["health"]};set_map_layers:{"routes":"all","hiddenKinds":["work"]}')
await box.press('Enter')
const end = Date.now() + 40000
while (Date.now() < end && !(await page.getByText('Done.').count())) await sleep(200)
ok('the assistant finished', await page.getByText('Done.').count() > 0)
await sleep(300)
const chart = await stored('folkbranch.chart.layers.2')
const map = await stored('folkbranch.map.layers')
ok('the chart layers it chose are on in this browser', chart?.markers === false && chart?.ties === false && JSON.stringify(chart?.hidden) === '["health"]', JSON.stringify(chart))
ok('what it did not mention stayed as it was', chart?.photos === true && chart?.dates === true && chart?.kinship === true, JSON.stringify(chart))
ok('the map layers it chose are on in this browser', map?.routes === 'all' && JSON.stringify(map?.hidden) === '["work"]', JSON.stringify(map))
await shot(page, 'assistant-layers')

// Reopening the conversation must not apply the same answer again: switch a layer back by hand, reload, and it stays.
await page.evaluate(() => localStorage.setItem('folkbranch.chart.layers.2', JSON.stringify({ markers: true, ties: true, photos: true, dates: true, kinship: true, hidden: [] })))
await page.reload()
await page.locator('.pcard').first().waitFor({ timeout: 60000 })
await page.getByRole('button', { name: /^AI/ }).first().click()
await sleep(1500)
ok('a reopened conversation does not apply its tools again', (await stored('folkbranch.chart.layers.2'))?.markers === true, JSON.stringify(await stored('folkbranch.chart.layers.2')))
ok('no script error', errors.length === 0, errors.join(' | '))
await ctx.close()
await br.close()
finish()
