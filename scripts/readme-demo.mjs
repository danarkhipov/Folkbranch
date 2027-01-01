#!/usr/bin/env node
// pnpm build && node scripts/readme-demo.mjs [out.webp]   (requires libwebp's img2webp)
// Capture RGB frames directly. A video intermediate and a shared GIF palette lose fine lines and portrait colours.
import { chromium } from 'playwright-core'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { startApp, cookiesFor } from '../tests/ui/serve.mjs'
import { addGenogramToShots, prepareTiePortraits } from './readme-genogram.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const output = path.resolve(process.argv[2] ?? path.join(root, 'docs/images/demo.webp'))
const work = process.env.FG_KEEP ?? mkdtempSync(path.join(root, '.readme-frames-'))
mkdirSync(work, { recursive: true })
// A visible pointer (a recorded page has none) that glides instead of jumping.
const CURSOR = () => {
  const c = document.createElement('div')
  c.style.cssText = 'position:fixed;left:0;top:0;width:22px;height:22px;z-index:2147483647;pointer-events:none;transform:translate(-100px,-100px);filter:drop-shadow(0 1px 2px rgba(0,0,0,.35))'
  c.innerHTML = '<svg width="22" height="22" viewBox="0 0 22 22"><path d="M3 2l14 8.5-6.2 1.6L8 18.5z" fill="#fff" stroke="#2a2620" stroke-width="1.5" stroke-linejoin="round"/></svg>'
  const add = () => document.documentElement.appendChild(c)
  if (document.documentElement) add()
  else addEventListener('DOMContentLoaded', add)
  addEventListener('mousemove', (e) => { c.style.transform = `translate(${e.clientX - 3}px,${e.clientY - 2}px)` }, true)
  addEventListener('mousedown', () => { c.style.filter = 'drop-shadow(0 0 0 rgba(0,0,0,0)) brightness(.85)' }, true)
  addEventListener('mouseup', () => { c.style.filter = 'drop-shadow(0 1px 2px rgba(0,0,0,.35))' }, true)
}

const app = await startApp({ port: Number(process.env.FG_PORT ?? 3970), chronicle: true })
const frames = []
let browser
try {
  await addGenogramToShots(app.B, app.cookie)
  browser = await chromium.launch({ args: ['--use-mock-keychain', '--password-store=basic'] })
  const page = await browser.newPage({ viewport: { width: 1344, height: 850 } })
  await page.context().addCookies(cookiesFor(app.B, app.cookie))
  await page.addInitScript(() => {
    localStorage.setItem('folkbranch-tour', '1')
    localStorage.setItem('folkbranch.print.settings', JSON.stringify({ paper: 'A1' }))
  })
  await page.addInitScript(CURSOR)
  const wait = ms => page.waitForTimeout(ms)
  const frame = async ms => {
    const file = path.join(work, `${frames.length / 3}.png`)
    await page.screenshot({ path: file })
    frames.push('-d', String(ms), file)
  }
  const button = name => page.getByRole('button', { name, exact: true }).first()
  let x = 715, y = 540
  const point = async (locator, steps = 14) => {
    await locator.scrollIntoViewIfNeeded()
    const box = await locator.boundingBox()
    const tx = box.x + box.width / 2, ty = box.y + box.height / 2
    for (let i = 1; i <= steps; i++) {
      const t = (1 - Math.cos(Math.PI * i / steps)) / 2
      await page.mouse.move(x + t * (tx - x), y + t * (ty - y))
      await frame(i === steps ? 220 : 50)
    }
    x = tx
    y = ty
  }
  const tree = async () => {
    await page.goto(app.B)
    await page.locator('.pcard').first().waitFor()
    await wait(3000)
    await page.getByText(/wider than the screen/).waitFor({ state: 'detached' })
    const name = page.getByText('Stephen Whitlock', { exact: true }).first()
    const box = await name.boundingBox()
    await page.mouse.move(700, 570)
    await page.mouse.down()
    await page.mouse.move(700 + 410 - box.x - box.width / 2, 570 + 392 - box.y, { steps: 12 })
    await page.mouse.up()
    await page.mouse.move(x, y)
    await wait(800)
    return name
  }

  const stephen = await tree()
  await frame(1600)
  await point(stephen)
  await page.mouse.click(x, y)
  await page.getByRole('tab', { name: 'Biography', selected: true }).waitFor()
  await wait(900)
  await frame(2100)
  await point(page.getByRole('tab', { name: 'Genogram', exact: true }))
  await page.mouse.click(x, y)
  await page.getByText(/Close and conflicted/).first().waitFor()
  await wait(700)
  await prepareTiePortraits(page)
  await frame(1400)
  await point(page.getByText(/Close and conflicted/).first())
  await wait(400)
  await frame(1500)

  await page.goto(app.B + '/?view=map&y=1990')
  await page.locator('.map-face').first().waitFor({ state: 'attached' })
  await wait(3000)
  for (let i = 0; i < 3; i++) {
    await page.mouse.dblclick(1140, 558)
    await wait(800)
  }
  // Pan from empty land, clear of the portrait clusters that open person cards.
  await page.mouse.move(750, 430)
  await page.mouse.down()
  await page.mouse.move(275, 95, { steps: 18 })
  await page.mouse.up()
  await wait(1000)
  await page.mouse.move(x, y)
  await page.getByRole('tab', { name: 'Biography' }).waitFor({ state: 'detached' })
  await frame(1200)
  await point(button('Play'))
  await page.mouse.click(x, y)
  const start = Date.now()
  for (let i = 0; i < 40; i++) {
    await wait(Math.max(0, start + i * 100 - Date.now()))
    await frame(100)
  }
  await frame(900)

  x = 460
  y = 650
  await tree()
  await frame(700)
  await point(button('Print or picture'))
  await page.mouse.click(x, y)
  await page.getByRole('img', { name: 'How the chart fits on paper' }).waitFor()
  await wait(1500)
  await frame(2600)
} finally {
  await browser?.close()
  await app.stop()
}
mkdirSync(path.dirname(output), { recursive: true })
execFileSync('img2webp', ['-lossless', '-loop', '0', ...frames, '-o', output])
if (!process.env.FG_KEEP) rmSync(work, { recursive: true, force: true })
