#!/usr/bin/env node
// How fast the side panels open, measured: the person's card and each of its tabs, History, Review, the assistant and
// Settings, on a large archive (600 people, a stand's genogram data) under a slowed CPU, at a laptop and at a phone width.
//   pnpm build && node scripts/perf-sidebars.mjs [--runs 10] [--throttle 4,6] [--size 914,390] [--only card,genogram] [--people 600] [--port 3811x] [--out DIR] [--json FILE] [--trace]
// Prints a table of medians: first frame, end of animation, settling, longest long task, dropped frames, React commits.
import { writeFileSync, mkdirSync } from 'node:fs'
import path from 'node:path'
import { startApp } from '../tests/ui/serve.mjs'
import { launch, openPage, throttle, measure, median, seedStand, sleep } from '../tests/ui/perf-lib.mjs'

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? d : process.argv[i + 1] }
const RUNS = +arg('runs', 10), RATES = arg('throttle', '4,6').split(',').map(Number), PEOPLE = +arg('people', 600), PORT = +arg('port', 3731)
const SIZES = arg('size', '914,390').split(',').map((w) => (+w <= 640 ? { width: +w, height: 844 } : { width: +w, height: 992 }))
const ONLY = arg('only', '').split(',').filter(Boolean)
const OUT = arg('out', ''), JSON_OUT = arg('json', '')

const app = await startApp({ port: PORT, people: PEOPLE, env: { NEXT_TELEMETRY_DISABLED: '1' } })
const rows = []
try {
  const br = await launch()
  // The person with 40 markers is one whose card is on the first screen of the chart.
  const first = await openPage(br, app.B, app.cookie, SIZES[0])
  await first.page.goto(app.B + '/'); await first.page.locator('.pcard').first().waitFor({ timeout: 90000 })
  const bigId = await first.page.locator('.pcard[data-person]').first().getAttribute('data-person')
  await first.ctx.close()
  await seedStand(app.B, app.cookie, bigId)
  const TABS = ['details', 'pages', 'family', 'photos', 'stories', 'genogram']
  for (const size of SIZES) for (const rate of RATES) {
    const { page, cdp } = await openPage(br, app.B, app.cookie, size)
    await page.goto(app.B + '/')
    await page.locator('.pcard').first().waitFor({ timeout: 90000 })
    await sleep(1500)
    const card = `.pcard[data-person="${bigId}"] .card-main`
    await page.locator(card).waitFor({ state: 'attached', timeout: 30000 })
    await throttle(cdp, rate)
    const label = `${size.width}px ×${rate}`
    const want = (n) => !ONLY.length || ONLY.some((o) => n.includes(o) || (o === 'tabs' && n.startsWith('tab-')))
    const record = async (name, fn) => {
      if (!want(name)) return
      const runs = []
      for (let i = 0; i < RUNS; i++) runs.push(await fn(i))
      const f = (k) => median(runs.map((r) => r[k]))
      rows.push({ label, name, first: f('first'), anim: f('anim'), settle: f('settle'), longMax: f('longMax'), longDuring: f('longDuring'), tbt: f('tbt'), dropped: f('dropped'), commits: f('commits'), runs })
      console.log(`${label.padEnd(14)} ${name.padEnd(18)} first ${String(f('first')).padStart(6)}  anim ${String(f('anim')).padStart(6)}  settle ${String(f('settle')).padStart(6)}  long ${String(f('longMax')).padStart(4)}  tbt ${String(f('tbt')).padStart(4)}  drop ${f('dropped')}  commits ${f('commits')}`)
    }
    const closeCard = async () => { await page.locator('aside.panel header button[aria-label="Close"]').click(); await page.locator('aside.panel').waitFor({ state: 'detached' }); await sleep(500) }
    // The card, opened from nothing.
    await record('card-open', async () => {
      const r = await measure(page, () => page.locator(card).evaluate((el) => el.click()), 'aside.panel')
      await closeCard()
      return r
    })
    // Each tab of the card, from another tab.
    if (!ONLY.length || ONLY.some((o) => TABS.includes(o) || o === 'tabs')) {
      await page.locator(card).evaluate((el) => el.click())
      await page.locator('aside.panel').waitFor(); await sleep(1500)
      for (const t of TABS) {
        await record(`tab-${t}`, async (i) => {
          const other = page.locator('[role=tab]').nth(t === 'details' ? 1 : 0)
          await other.click(); await sleep(700)
          return measure(page, () => page.locator(`[role=tab][id$="-trigger-${t}"]`).click(), `[role=tabpanel][id$="-content-${t}"]`)
        })
      }
      await closeCard()
    }
    const panelTests = [
      ['history', "button[aria-label=\"History\"]", 'aside.side-sheet'],
      ['review', 'button[aria-label="Review"]', 'aside.side-sheet'],
      ['assistant', 'button[aria-label="AI assistant"]', 'aside.assistant:not([hidden])'],
      ['settings', 'button[aria-label^="Settings"]', '[role=dialog]'],
    ]
    for (const [name, btn, watch] of panelTests) {
      await record(name, async () => {
        const r = await measure(page, () => page.locator(btn).first().evaluate((el) => el.click()), watch)
        if (name === 'settings') await page.keyboard.press('Escape'); else await page.locator(btn).first().evaluate((el) => el.click())
        await sleep(600)
        return r
      })
    }
    await page.context().close()
  }
  await br.close()
} finally { app.stop() }
if (OUT) { mkdirSync(OUT, { recursive: true }); writeFileSync(path.join(OUT, 'perf-sidebars.json'), JSON.stringify(rows, null, 1)) }
if (JSON_OUT) writeFileSync(JSON_OUT, JSON.stringify(rows, null, 1))
