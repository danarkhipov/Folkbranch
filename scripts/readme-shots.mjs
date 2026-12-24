#!/usr/bin/env node
// Real screenshots of the app on the invented demo family, for the README, the website and GitHub's social preview.
// Nothing real is read: a built copy (pnpm build) starts on a throwaway data folder.
//   node scripts/readme-shots.mjs [outDir] [--heroes]       default docs/images
// With --landing <dir> it writes only the website's how-it-works shots instead (see below).
// Writes chart-<lang>.png, hero-<lang>.png, map-<lang>.png, story-phone-<lang>.png and social-preview.png (1280x640).
import { chromium } from 'playwright-core'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { startApp, cookiesFor } from '../tests/ui/serve.mjs'
import { addGenogramToShots, prepareTiePortraits } from './readme-genogram.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const out = path.resolve(process.argv[2]?.startsWith('--') ? path.join(root, 'docs/images') : (process.argv[2] ?? path.join(root, 'docs/images')))
mkdirSync(out, { recursive: true })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
// Playwright's own bundled Chromium by default; FG_CHANNEL=chrome (or msedge) picks an installed browser instead.
const br = await chromium.launch({ ...(process.env.FG_CHANNEL && process.env.FG_CHANNEL !== 'bundled' ? { channel: process.env.FG_CHANNEL } : {}), headless: true, args: ['--use-mock-keychain', '--password-store=basic'] })
const P = (name) => path.join(out, name)

async function session(app, size, { phone = false, lang = 'en', scale = 1 } = {}) {
  const ctx = await br.newContext({ viewport: size, isMobile: phone, hasTouch: phone, deviceScaleFactor: phone ? 2 : scale, locale: lang === 'ru' ? 'ru-RU' : 'en-GB' })
  await ctx.addCookies(cookiesFor(app.B, app.cookie))
  await ctx.addInitScript(() => { try { localStorage.setItem('folkbranch-tour', '1') } catch {} })
  return { ctx, page: await ctx.newPage() }
}

// --landing <dir>: the four steps of folkbranch.com ("how it works") and the phone shot for its first screen, from the same invented family.
//   node scripts/readme-shots.mjs --landing landing/site/assets   writes step-*-<lang>.png and phone-page-<lang>.png; convert them to webp for the site.
if (process.argv.includes('--landing')) {
  const dir = path.resolve(process.argv[process.argv.indexOf('--landing') + 1] ?? path.join(root, 'landing/site/assets'))
  mkdirSync(dir, { recursive: true })
  for (const [i, lang] of ['en', 'ru'].entries()) {
    const words = lang === 'ru' ? JSON.parse(readFileSync(path.join(root, 'locales/ru.json'), 'utf8')) : {}
    const tr = (k) => words[k] ?? k
    // Links read https://demo.folkbranch.com/tell/..., not a localhost address: the app takes its link address from this file.
    const data = mkdtempSync(path.join(tmpdir(), 'folkbranch-landing-'))
    writeFileSync(path.join(data, 'public-address'), 'https://demo.folkbranch.com\n')
    const app = await startApp({ port: 3950 + i, language: lang, env: { DATA_DIR: data } })
    try {
      const H = { cookie: app.cookie, origin: app.B, 'content-type': 'application/json' }
      const graph = await (await fetch(app.B + '/api/v1/graph', { headers: H })).json()
      const links = new Map()
      for (const l of graph.parentChild) for (const id of [l.parentId, l.childId]) links.set(id, (links.get(id) ?? 0) + 1)
      const hub = [...links].sort((a, b) => b[1] - a[1])[0][0]
      const question = lang === 'ru' ? 'Каким Серёжа был в детстве?' : 'What was Stephen like as a boy?'
      const transcript = lang === 'ru'
        ? 'Серёжа родился в Ярославле зимой сорок шестого. Каждое лето мы уезжали на Волгу. Этот текст, как и вся демо-семья, выдуман.'
        : 'Stephen was born in Portland in the winter of 1946. Every summer we went to the coast. This text, like everyone in the demo family, is invented.'
      // Phone-sized screens, so the pictures stay readable on a phone page. The owner's side is shown on a phone too.
      const { ctx, page } = await session(app, { width: 390, height: 1040 }, { phone: true, lang })
      const tab = (name) => page.getByRole('tab', { name: tr(name), exact: true }).click()
      await page.goto(`${app.B}/?p=${hub}`)
      await page.locator('img').first().waitFor({ timeout: 60000 })
      await sleep(2500)
      // 1. The owner asks a relative by a link.
      await tab('Stories')
      await page.getByRole('button', { name: tr('Ask to tell by a link') }).click()
      await page.getByPlaceholder(tr('For example, Grandma Nina')).fill(lang === 'ru' ? 'Бабушка Нина' : 'Grandma Nina')
      await page.getByLabel(tr('Questions'), { exact: true }).fill(question)
      await page.getByRole('button', { name: tr('Create a story link') }).click()
      await page.getByRole('button', { name: tr('Done') }).waitFor()
      await sleep(500)
      const found = (await page.locator('[role=dialog]').innerText()).match(/https:\/\/demo\.folkbranch\.com\/tell\/(\S+)/)
      if (!found) throw new Error('the link does not read demo.folkbranch.com')
      const token = found[1]
      await page.locator('[role=dialog]').screenshot({ path: path.join(dir, `step-ask-${lang}.png`) })
      await page.getByRole('button', { name: tr('Done') }).click()
      // 2. The relative's page, and the recording that arrives from it.
      const rel = await session(app, { width: 390, height: 844 }, { phone: true, lang })
      await rel.page.goto(`${app.B}/tell/${token}`)
      await sleep(2500)
      await rel.page.screenshot({ path: path.join(dir, `step-voice-${lang}.png`), clip: { x: 0, y: 0, width: 390, height: 440 } })
      await rel.ctx.close()
      const n = 8000 * 3, buf = Buffer.alloc(44 + n * 2)
      buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write('WAVEfmt ', 8); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22); buf.writeUInt32LE(8000, 24); buf.writeUInt32LE(16000, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(n * 2, 40)
      const form = new FormData(); form.append('audio', new File([buf], 'a.wav', { type: 'audio/wav' })); form.append('seconds', '192'); form.append('topic', '0')
      const sent = await fetch(app.B + '/api/tell/' + token, { method: 'POST', headers: { origin: app.B, referer: app.B + '/tell/' + token }, body: form })
      if (!sent.ok) throw new Error('recording answered ' + sent.status)
      // 3. The owner checks it before it joins the archive.
      await page.goto(`${app.B}/`)
      await sleep(2500)
      await page.getByRole('button', { name: new RegExp(tr('Review')) }).first().click()
      await page.getByRole('button', { name: tr('Accept') }).first().waitFor()
      await sleep(800)
      await page.screenshot({ path: path.join(dir, `step-review-full-${lang}.png`) })
      await page.getByRole('button', { name: tr('Accept') }).first().click()
      await sleep(1500)
      // 4. Accepted: it sits on the person's page, with what was said written down (here typed in, as no speech service is connected).
      const mine = await (await fetch(app.B + `/api/v1/persons/${hub}/stories`, { headers: H })).json()
      const story = mine[0]
      const put = await fetch(app.B + `/api/v1/stories/${story.id}`, { method: 'PATCH', headers: H, body: JSON.stringify({ baseUpdatedAt: story.updatedAt, about: [hub], body: transcript }) })
      if (!put.ok) throw new Error('story update answered ' + put.status + ' ' + (await put.text()))
      await page.goto(`${app.B}/?p=${hub}`)
      await sleep(2500)
      await page.getByRole('tab', { name: tr('Stories'), exact: true }).click({ force: true })
      await sleep(1200)
      await page.getByRole('button', { name: new RegExp(tr('Close the link')) }).click()
      await page.getByRole('button', { name: tr('Close'), exact: true }).last().click()
      await sleep(1500)
      await page.screenshot({ path: path.join(dir, `step-page-full-${lang}.png`) })
      // The story's own card: title, who told it, the voice and what was said.
      await page.getByText(transcript.slice(0, 24)).locator('xpath=ancestor::*[contains(@class, "rounded")][1]').screenshot({ path: path.join(dir, `step-page-${lang}.png`) })
      await ctx.close()
      // The first screen on a wide window: the chart with a person's biography open beside it.
      const wide = await session(app, { width: 1000, height: 740 }, { lang })
      await wide.page.goto(`${app.B}/?p=${hub}`)
      await wide.page.locator('img').first().waitFor({ timeout: 60000 })
      await sleep(3000)
      await wide.page.getByRole('tab', { name: tr('Stories'), exact: true }).click()
      await sleep(1200)
      // Slide the chart right so nobody at the left edge is cut off.
      await wide.page.mouse.move(250, 560); await wide.page.mouse.down(); await wide.page.mouse.move(400, 560, { steps: 8 }); await wide.page.mouse.up()
      await sleep(600)
      await wide.page.screenshot({ path: path.join(dir, `hero-wide-${lang}.png`) })
      await wide.ctx.close()
    } finally { app.stop(); rmSync(data, { recursive: true, force: true }) }
  }
  await br.close()
  process.exit(0)
}

for (const [i, lang] of ['en', 'ru'].entries()) {
  const words = lang === 'ru' ? JSON.parse(readFileSync(path.join(root, 'locales/ru.json'), 'utf8')) : {}
  const tr = (k) => words[k] ?? k.replace(/_.*$/, '')  // a key with a context suffix (Zoom out_far) reads as English without it
  // The invented chronicle (English names only, so not in the Russian run) is on, so the map shows its entries; the genogram is added to the demo family's own markers.
  const app = await startApp({ port: Number(process.env.FG_PORT ?? 3930) + i, language: lang, chronicle: lang === 'en' })
  try {
    await addGenogramToShots(app.B, app.cookie)
    const graph = await (await fetch(app.B + '/api/v1/graph', { headers: { cookie: app.cookie, origin: app.B } })).json()
    // Stephen (the Russian archive names him differently), the middle of the family worth showing.
    const hub = graph.persons.find((p) => p.givenName === 'Stephen' || p.givenName === 'Сергей').id
    const settle = async (page) => {
      // The hint about moving the chart goes by itself; a picture without it is cleaner.
      await page.getByText(/wider than the screen|шире экрана/).waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
    }

    // Frame five generations around the selected portrait, leaving the card and toolbars clear.
    if (lang === 'ru') {
      const response = await fetch(app.B + '/api/v1/settings', {
        method: 'PATCH', headers: { cookie: app.cookie, origin: app.B, 'content-type': 'application/json' },
        body: JSON.stringify({ familyName: 'Соколовы' }),
      })
      if (!response.ok) throw new Error('Could not name the Russian demo archive')
    }
    const hero = await session(app, { width: 1440, height: 946 }, { lang, scale: 2 })
    const h = hero.page
    await h.goto(`${app.B}/?p=${hub}`)
    await h.getByRole('tab', { name: tr('Genogram'), exact: true }).click()
    await sleep(2500)
    await settle(h)
    await h.getByRole('button', { name: tr('Zoom out_far'), exact: true }).first().click()
    await sleep(1000)
    const face = await h.locator(`.pcard[data-person="${hub}"] .ava`).boundingBox()
    await h.mouse.move(700, 370)
    await h.mouse.down()
    await h.mouse.move(700 + 502 - face.x - face.width / 2, 370 + 452 - face.y - face.height / 2, { steps: 12 })
    await h.mouse.up()
    await h.mouse.move(1320, 895)
    await sleep(1000)
    await prepareTiePortraits(h)
    if (lang === 'ru') {
      await h.getByText('Соколовы', { exact: true }).first().waitFor()
      // The 1.12 Russian locale keeps the English abbreviation on the toolbar.
      await h.getByText('AI', { exact: true }).first().evaluate(el => {
        for (const node of el.childNodes) if (node.nodeValue?.trim() === 'AI') node.nodeValue = 'ИИ'
      })
    }
    await h.screenshot({ path: P(`hero-${lang}.png`) })
    await hero.ctx.close()
    if (process.argv.includes('--heroes')) continue

    // The whole chart: a few generations, faces, names, markers and lines readable, with the Legend open.
    let { ctx, page } = await session(app, { width: 1600, height: 1100 }, { lang })
    await page.goto(`${app.B}/`)
    await page.locator('img').first().waitFor({ timeout: 60000 })
    await sleep(3000)
    await page.getByRole('button', { name: tr('Zoom out_far') }).click()
    await sleep(1200)
    await settle(page)
    await page.mouse.move(900, 900); await page.mouse.down(); await page.mouse.move(1010, 960, { steps: 10 }); await page.mouse.up()
    await sleep(600)
    await page.getByRole('button', { name: tr('Legend_panel') }).first().click()
    await sleep(600)
    await page.getByRole('tab', { name: tr('Lines & symbols'), exact: true }).click()
    await sleep(900)
    // The panel scrolls: show the relationship lines below the symbols, which the genogram added.
    await page.mouse.move(1400, 800); await page.mouse.wheel(0, 420)
    await sleep(800)
    await page.mouse.move(700, 1000)
    await page.screenshot({ path: P(`chart-${lang}.png`) })
    // The legend folds away again for the next pictures (it keeps its state per device).
    await page.getByRole('button', { name: tr('Legend_panel') }).first().click()
    // The family on the map: zoomed to the coast where most of them lived, the timeline playing, people moving between places.
    await page.goto(`${app.B}/?view=map&y=1990`)
    await page.locator('.map-face').first().waitFor({ state: 'attached', timeout: 60000 })
    await sleep(3500)
    // Where the family's biggest group stands on the first screen of the map, and where to slide it.
    const at = lang === 'ru' ? { dbl: [110, 409], from: [200, 600], to: [890, 690] } : { dbl: [1373, 749], from: [1300, 700], to: [1000, 480] }
    for (let k = 0; k < 3; k++) { await page.mouse.dblclick(...at.dbl); await sleep(1400) }
    await page.mouse.move(...at.from); await page.mouse.down(); await page.mouse.move(...at.to, { steps: 12 }); await page.mouse.up()
    await sleep(1500)
    await page.getByRole('button', { name: tr('Play'), exact: true }).click()
    await page.mouse.move(1450, 250)
    await sleep(Number(process.env.FG_MAP_PLAY ?? 4500))
    await page.screenshot({ path: P(`map-${lang}.png`) })
    await ctx.close()

    // What a relative sees on a phone when asked for a story: no account, one button.
    const made = await (await fetch(app.B + '/api/v1/story-requests', { method: 'POST', headers: { cookie: app.cookie, origin: app.B, 'content-type': 'application/json' }, body: JSON.stringify({ personId: hub, tellerName: lang === 'ru' ? 'Анна' : 'Ann', question: lang === 'ru' ? 'Расскажите, как вы познакомились с дедушкой' : 'Tell us how you met grandfather' }) })).json()
    if (made.token) {
      ;({ ctx, page } = await session(app, { width: 390, height: 844 }, { phone: true, lang }))
      await page.goto(`${app.B}/tell/${made.token}`)
      await sleep(2500)
      await page.screenshot({ path: P(`story-phone-${lang}.png`) })
      await ctx.close()
    }
  } finally { await app.stop() }
}

if (process.argv.includes('--heroes')) { await br.close(); process.exit(0) }

// The social preview: one headline, a big real screen, three words. Legible at 600x300.
const uri = (file, type) => `data:${type};base64,${readFileSync(file).toString('base64')}`
const css = `
@font-face { font-family: Lit; src: url(${uri(path.join(root, 'public/fonts/Literata-SemiBold.ttf'), 'font/ttf')}) }
@font-face { font-family: Gol; src: url(${uri(path.join(root, 'public/fonts/GolosText-Regular.ttf'), 'font/ttf')}) }
body { margin: 0; width: 1280px; height: 640px; background: #f6f2ea; font-family: Gol, sans-serif; color: #2a2620; display: flex; overflow: hidden }
.t { width: 500px; padding: 64px 0 0 64px; box-sizing: border-box }
.logo { display: flex; align-items: center; gap: 14px; font: 600 30px Lit, serif }
h1 { font: 600 54px/1.08 Lit, serif; margin: 44px 0 20px }
p { font-size: 25px; line-height: 1.35; margin: 0; color: #5d554a }
.w { position: absolute; left: 64px; bottom: 54px; font-size: 24px; letter-spacing: .02em; color: #8a3a1c }
/* The whole window inside the picture with room on every side: a screen cut off at the edge reads as a broken image. */
.s { position: absolute; left: 520px; top: 80px; width: 700px; height: 481px; border-radius: 14px; overflow: hidden; box-shadow: 0 10px 40px #2a262033; border: 1px solid #d9d2c3 }
.s img { width: 700px; display: block }`
const page = await (await br.newContext({ viewport: { width: 1280, height: 640 } })).newPage()
await page.setContent(`<style>${css}</style><div class=t><div class=logo><img src="${uri(path.join(root, 'docs/brand/logo.svg'), 'image/svg+xml')}" width=44 height=44>Folkbranch</div><h1>Your family's story, together</h1><p>Family tree, photos and voice stories on your own computer or server.</p></div><div class=w>Free · Private · Open source</div><div class=s><img src="${uri(P('hero-en.png'), 'image/png')}"></div>`)
await sleep(800)
await page.screenshot({ path: P('social-preview.png') })
await br.close()
for (const f of ['chart-en', 'hero-en', 'map-en', 'story-phone-en', 'chart-ru', 'hero-ru', 'map-ru', 'story-phone-ru', 'social-preview']) { try { console.log(f, Math.round(statSync(P(f + '.png')).size / 1024) + ' KB') } catch { console.log(f, 'missing') } }
