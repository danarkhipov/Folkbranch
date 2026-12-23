// A paper with a grain costs the chart's zoom nothing that is felt: the same zoom and pan by the wheel on the app's own paper
// and on the two heaviest papers, with squares over them; the long frames are counted. Nothing of the grain moves with the zoom.
import { browser, finish, ok, open, O, COOKIE, sleep } from './lib.mjs'

const put = async (patch) => { const first = await fetch(`${O}/api/v1/chart-look`, { headers: { cookie: COOKIE } }).then((r) => r.json()); await fetch(`${O}/api/v1/chart-look`, { method: 'PUT', headers: { cookie: COOKIE, origin: O, 'content-type': 'application/json' }, body: JSON.stringify({ ...first, ...patch }) }) }
const br = await browser()
const run = async (patch) => {
  await put(patch)
  const { page, ctx, errors } = await open(br, { width: 1440, height: 900 })
  await page.goto(O + '/')
  await page.locator('main#chart:not([data-opening])').waitFor({ state: 'attached', timeout: 90_000 })
  await sleep(3500)
  await page.mouse.move(720, 450)
  await page.evaluate(() => { const t = window.__frames = []; let last = performance.now(); const tick = (now) => { t.push(now - last); last = now; requestAnimationFrame(tick) }; requestAnimationFrame(tick) })
  const tile = () => page.evaluate(() => { const c = getComputedStyle(document.querySelector('.canvas')); return [c.backgroundSize.split(', ').at(-1), c.backgroundPosition.split(', ').at(-1)].join(' ') })
  const before = await tile()
  for (let i = 0; i < 90; i++) { await page.mouse.wheel(i % 3 ? 0 : 30, i < 45 ? 40 : -40); await sleep(16) }
  const after = await tile()
  const frames = (await page.evaluate(() => window.__frames)).slice(5).sort((a, b) => a - b)
  await ctx.close()
  return { p50: Math.round(frames[frames.length >> 1] * 10) / 10, p95: Math.round(frames[Math.floor(frames.length * 0.95)] * 10) / 10, long: frames.filter((f) => f > 50).length, n: frames.length, still: before === after, errors }
}
await run({})
const plain = await run({ paper: 'milk', pattern: 'dots' })
console.log('the app\'s own', JSON.stringify(plain))
for (const paper of ['cardboard', 'watercolor']) {
  const r = await run({ paper, pattern: 'dots' })
  ok(`${paper}: the zoom is as smooth as on the app's own paper`, r.p95 <= plain.p95 * 1.3 + 4 && r.long <= plain.long + 3, JSON.stringify(r))
  ok(`${paper}: the grain keeps its size and place`, r.still && !r.errors.length, r.errors.join(' | '))
}
await put({ paper: 'milk', pattern: 'dots' })
await br.close()
finish()
