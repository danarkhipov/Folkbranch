#!/usr/bin/env node
// The README's short walkthrough, docs/images/demo.gif, recorded from the real app on the invented demo family:
// open Stephen, mark him with a marker, draw a relationship line, see both in History, then the map playing.
// Playwright's bundled Chromium records two videos (the chart, the map), ffmpeg joins them and makes the GIF.
//   pnpm build && node scripts/readme-gif.mjs [out.gif]        (FG_PORT picks the port; FG_KEEP=dir keeps the videos)
import { chromium } from 'playwright-core'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { startApp, cookiesFor } from '../tests/ui/serve.mjs'
import { addGenogramToShots } from './readme-genogram.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const outGif = path.resolve(process.argv[2] ?? path.join(root, 'docs/images/demo.gif'))
const work = process.env.FG_KEEP ? path.resolve(process.env.FG_KEEP) : mkdtempSync(path.join(tmpdir(), 'folkbranch-gif-'))
mkdirSync(work, { recursive: true })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const W = 1280, H = 760
const br = await chromium.launch({ ...(process.env.FG_CHANNEL && process.env.FG_CHANNEL !== 'bundled' ? { channel: process.env.FG_CHANNEL } : {}), headless: true })
// FG_REUSE=1 with FG_KEEP=dir skips recording and only makes the GIF again from the videos kept there.
const reuse = process.env.FG_REUSE && existsSync(path.join(work, 'meta.json'))
const app = reuse ? null : await startApp({ port: Number(process.env.FG_PORT ?? 3970), language: 'en', chronicle: true })

// A visible pointer (a recorded page has none) that glides instead of jumping.
const CURSOR = () => {
  const c = document.createElement('div')
  c.style.cssText = 'position:fixed;left:0;top:0;width:22px;height:22px;z-index:2147483647;pointer-events:none;transform:translate(-100px,-100px);filter:drop-shadow(0 1px 2px rgba(0,0,0,.35))'
  c.innerHTML = '<svg width="22" height="22" viewBox="0 0 22 22"><path d="M3 2l14 8.5-6.2 1.6L8 18.5z" fill="#fff" stroke="#2a2620" stroke-width="1.5" stroke-linejoin="round"/></svg>'
  const add = () => document.documentElement.appendChild(c)
  document.documentElement ? add() : addEventListener('DOMContentLoaded', add)
  addEventListener('mousemove', (e) => { c.style.transform = `translate(${e.clientX - 3}px,${e.clientY - 2}px)` }, true)
  addEventListener('mousedown', () => { c.style.filter = 'drop-shadow(0 0 0 rgba(0,0,0,0)) brightness(.85)' }, true)
  addEventListener('mouseup', () => { c.style.filter = 'drop-shadow(0 1px 2px rgba(0,0,0,.35))' }, true)
}

async function record(name, run) {
  const dir = path.join(work, name)
  const ctx = await br.newContext({ viewport: { width: W, height: H }, recordVideo: { dir, size: { width: W, height: H } } })
  await ctx.addCookies(cookiesFor(app.B, app.cookie))
  await ctx.addInitScript(() => { try { localStorage.setItem('folkbranch-tour', '1') } catch {} })
  await ctx.addInitScript(CURSOR)
  const started = Date.now()
  const page = await ctx.newPage()
  let at = { x: W * 0.55, y: H * 0.5 }
  const glide = async (x, y, ms = 650) => {
    const n = Math.max(8, Math.round(ms / 25)), from = at
    for (let i = 1; i <= n; i++) { const t = i / n, e = t < .5 ? 2 * t * t : 1 - ((-2 * t + 2) ** 2) / 2; await page.mouse.move(from.x + (x - from.x) * e, from.y + (y - from.y) * e); await sleep(ms / n) }
    at = { x, y }
  }
  const centre = async (loc) => { const b = await loc.boundingBox(); if (!b) throw new Error('nothing to point at'); return [b.x + b.width / 2, b.y + b.height / 2] }
  const click = async (loc, ms) => { if (process.env.FG_LOG) console.log(((Date.now() - started) / 1000).toFixed(1), String(loc).slice(0, 70)); let [x, y] = await centre(loc); await glide(x, y, ms); const [x2, y2] = await centre(loc); if (Math.hypot(x2 - x, y2 - y) > 3) await glide(x2, y2, 200); await sleep(100); await page.mouse.down(); await sleep(70); await page.mouse.up() }
  const ctl = { page, glide, click, centre, sleep, at: (x, y) => { at = { x, y } }, ready: null, mark: () => { ctl.ready = Date.now() - started } }
  try { await run(ctl) } catch (e) { await page.screenshot({ path: path.join(work, `${name}-failed.png`) }).catch(() => {}); throw e }
  const end = Date.now() - started
  await ctx.close()
  const file = path.join(dir, readdirSync(dir).find((f) => f.endsWith('.webm')))
  return { file, from: ctl.ready / 1000, length: (end - ctl.ready) / 1000 }
}

let a, b
try {
  if (reuse) { ;({ a, b } = JSON.parse(readFileSync(path.join(work, 'meta.json'), 'utf8'))) } else {
  await addGenogramToShots(app.B, app.cookie)
  const graph = await (await fetch(app.B + '/api/v1/graph', { headers: { cookie: app.cookie, origin: app.B } })).json()
  const hub = graph.persons.find((p) => p.givenName === 'Stephen').id

  // 1. The chart, a person, a marker, a relationship line, History.
  a = await record('chart', async (c) => {
    const { page, click, glide, sleep } = c
    await page.goto(`${app.B}/`)
    await page.locator('img').first().waitFor({ timeout: 60000 })
    await sleep(2500)
    await page.getByText(/wider than the screen/).waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
    c.mark()
    await sleep(800)
    await click(page.getByText('Stephen Whitlock', { exact: true }).first(), 700)
    await page.getByRole('tab', { name: 'Genogram', exact: true }).waitFor()
    await sleep(700)
    await click(page.getByRole('tab', { name: 'Genogram', exact: true }), 600)
    await sleep(400)
    await click(page.getByRole('button', { name: /Add markers?/ }).first(), 600)
    await page.getByText('Defused conflicts').waitFor(); await sleep(400)
    await click(page.getByText('Defused conflicts'), 500)
    await sleep(300)
    await click(page.locator('[role=dialog]').getByRole('button', { name: /^Add\b/ }).last(), 500)
    await sleep(800)
    // A relationship line is drawn on the chart itself: hold Alt and drag from one person to the other.
    const portrait = async (name) => { const b = await page.getByText(name, { exact: true }).first().boundingBox(); return [b.x + b.width / 2, b.y - 20] }
    const [sx, sy] = await portrait('Stephen Whitlock'), [jx, jy] = await portrait('John Whitlock')
    await glide(sx, sy, 700)
    await page.keyboard.down('Alt'); await page.mouse.down()
    for (let i = 1; i <= 20; i++) { await page.mouse.move(sx + (jx - sx) * i / 20, sy + (jy - sy) * i / 20); await sleep(30) }
    c.at(jx, jy)
    await sleep(300)
    await page.mouse.up(); await page.keyboard.up('Alt')
    await sleep(500)
    await click(page.getByPlaceholder('Find a kind of relationship'), 500)
    await page.keyboard.type('love', { delay: 70 }); await sleep(300)
    await click(page.getByText(/Close and conflicted/).last(), 500)
    await sleep(300)
    await click(page.locator('[role=dialog]').getByRole('button', { name: /^Add\b/ }).last(), 500)
    await sleep(1500)
    await click(page.getByText('History', { exact: true }).first(), 600)
    await sleep(2200)
  })

  // 2. The map: the timeline plays and people move between places.
  b = await record('map', async (c) => {
    const { page, glide, click, sleep } = c
    await page.goto(`${app.B}/?view=map&y=1990`)
    await page.locator('.map-face').first().waitFor({ state: 'attached', timeout: 60000 })
    await sleep(3000)
    c.mark()
    await sleep(300)
    // The coast where most of the family lived: double-click zooms toward the pointer.
    await glide(1082, 533, 600)
    for (let k = 0; k < 3; k++) { await page.mouse.dblclick(1082, 533); await sleep(650) }
    await glide(1000, 300, 400)
    await page.mouse.down()
    for (let i = 1; i <= 16; i++) { await page.mouse.move(1000 - 440 * i / 16, 300 - 173 * i / 16); await sleep(25) }
    await page.mouse.up()
    await sleep(500)
    await click(page.getByRole('button', { name: 'Play', exact: true }), 600)
    await glide(1150, 250, 500)
    await sleep(3000)
  })
  if (process.env.FG_KEEP) writeFileSync(path.join(work, 'meta.json'), JSON.stringify({ a, b }))
  }
} finally { await app?.stop(); await br.close() }

// Join the two clips (a short cross-fade), end by fading back to the first picture so the loop is clean, make a 10 fps GIF.
const total = a.length + b.length
const speed = Math.max(1, total / Number(process.env.FG_SECONDS ?? 22))   // only when it would run over; never slows down
const la = a.length / speed, lb = b.length / speed
const first = path.join(work, 'first.png')
execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', String(a.from), '-i', a.file, '-frames:v', '1', first])
const prep = (i, name) => `[${i}:v]setpts=(PTS-STARTPTS)/${speed.toFixed(4)},fps=${process.env.FG_FPS ?? 10},scale=${process.env.FG_WIDTH ?? 720}:-1:flags=lanczos,format=yuv420p[${name}]`
const filter = [
  prep(0, 'a'), prep(1, 'b'),
  `[2:v]scale=${process.env.FG_WIDTH ?? 720}:-1:flags=lanczos,fps=${process.env.FG_FPS ?? 10},format=yuv420p[c]`,
  `[a][b]xfade=transition=fade:duration=0.4:offset=${(la - 0.4).toFixed(3)}[ab]`,
  `[ab][c]xfade=transition=fade:duration=0.5:offset=${(la + lb - 0.4 - 0.5).toFixed(3)}[o]`,
  `[o]split[x][y]`, `[x]palettegen=max_colors=${process.env.FG_COLORS ?? 32}:stats_mode=diff[p]`,
  `[y][p]paletteuse=dither=${process.env.FG_DITHER ?? 'none'}:diff_mode=rectangle`,
].join(';')
mkdirSync(path.dirname(outGif), { recursive: true })
execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', String(a.from), '-t', String(a.length), '-i', a.file, '-ss', String(b.from), '-t', String(b.length), '-i', b.file, '-loop', '1', '-t', '1', '-i', first, '-filter_complex', filter, '-loop', '0', outGif])
console.log(`${outGif}: ${(statSync(outGif).size / 1048576).toFixed(2)} MB, about ${(la + lb - 0.9).toFixed(1)} s (chart ${a.length.toFixed(1)} s + map ${b.length.toFixed(1)} s, speed ${speed.toFixed(2)}x)`)
if (!process.env.FG_KEEP) rmSync(work, { recursive: true, force: true })
