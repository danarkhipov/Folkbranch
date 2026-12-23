#!/usr/bin/env node
// Can a finger hit what it means to? Opens the app's main screens on a tablet and a phone (touch), and lists every control
// that is smaller than 40 px and every two small neighbours closer than 8 px to each other.
//   node scripts/audit-targets.mjs                 report, using the build already in .next
//   node scripts/audit-targets.mjs --strict        exit 1 when anything is found
//   AUDIT_OUT=dir node scripts/audit-targets.mjs   also write report.json and a picture of each screen with findings
// Not counted: the controls on the people of the chart (they grow and shrink with its zoom), text fields, links inside running text, and the items of a segmented control, tab line, menu or list, which
// are one strip by design (each still has to be 40 px). Nothing real is read: the invented family, thrown away afterwards.
import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { chromium, webkit } from 'playwright-core'
import { cookiesFor, startApp } from '../tests/ui/serve.mjs'
import { addGenogram } from './dev-seed.mjs'

const MIN = 40
const GAP = 8
const strict = process.argv.includes('--strict')
const out = process.env.AUDIT_OUT
if (out) mkdirSync(out, { recursive: true })
const only = process.argv.slice(2).filter((a) => !a.startsWith('--'))

const app = await startApp({ port: 3931, language: 'ru' })
const { B, cookie } = app
const report = []
try {
  await addGenogram(B, cookie)
  const graph = await (await fetch(`${B}/api/v1/graph`, { headers: { cookie, origin: B } })).json()
  const basil = graph.persons.find((p) => (p.markers ?? []).some((m) => m.kind === 'patriarch')) ?? graph.persons[0]
  const card = (tab) => async (page) => {
    await page.goto(`${B}/?p=${basil.id}`)
    await page.locator('aside.panel .panel-tabs').waitFor({ timeout: 60000 })
    if (tab) await page.locator('aside.panel').getByRole('tab', { name: tab, exact: true }).click()
  }
  const home = (query = '') => async (page) => {
    await page.goto(`${B}/${query}`)
    await page.locator(query.includes('map') ? '.map-bar' : '.pcard').first().waitFor({ timeout: 60000 })
  }
  // The bar's buttons; on a compact screen some of them are folded into "More".
  const press = async (page, name, root = 'nav.main-bar') => {
    const button = page.locator(root).getByRole('button', { name, exact: true }).first()
    if (await button.isVisible().catch(() => false)) return button.click()
    await page.locator('nav.main-bar').getByRole('button', { name: 'Ещё', exact: true }).click()
    await page.locator('[data-slot=popover-content], [role=menu]').getByRole('button', { name, exact: true }).or(page.getByRole('menuitem', { name, exact: true })).first().click()
  }
  const then = (first, ...rest) => async (page) => { await first(page); await page.waitForTimeout(700); for (const step of rest) { await step(page); await page.waitForTimeout(700) } }
  const screens = {
    chart: home(),
    'card-pages': card(),
    'card-expanded': then(card(), (p) => p.locator('aside.panel header [data-kind=expand]').click()),
    'card-menu': then(card(), (p) => p.locator('aside.panel header [data-action=more]').click()),
    'card-details': card('Сведения'),
    'card-family': card('Семья'),
    'card-photos': card('Фото'),
    'card-stories': card('Рассказы'),
    'card-genogram': card('Генограмма'),
    'card-history': card('История изменений'),
    'photo-window': then(card('Фото'), (p) => p.locator('aside.panel [role=tabpanel][data-state=active] img').first().click()),
    'history-sheet': then(home(), (p) => press(p, 'История')),
    'review-sheet': then(home(), (p) => press(p, 'Проверка')),
    assistant: then(home(), (p) => p.locator('.assistant-entry button, button.assistant-entry').first().click()),
    search: then(home(), (p) => press(p, 'Поиск людей')),
    settings: then(home(), (p) => press(p, 'Настройки')),
    legend: then(home(), (p) => press(p, 'Легенда', '.view-tools')),
    'add-person': then(card('Семья'), (p) => p.locator('aside.panel [role=tabpanel][data-state=active] .add-btn, aside.panel [role=tabpanel][data-state=active] [data-action=add]').first().click()),
    'link-panel': then(home(`?p=${basil.id}`), (p) => p.locator('aside.panel header [data-kind=close]').click(), async (p) => {
      await p.keyboard.press('0')
      await p.waitForTimeout(800)
      const centre = async (loc) => { const b = await loc.boundingBox(); return { x: b.x + b.width / 2, y: b.y + Math.min(30, b.height / 2) } }
      const ids = await p.locator('.pcard').evaluateAll((els) => els.filter((e) => { const r = e.getBoundingClientRect(); return r.left > 0 && r.top > 0 && r.right < innerWidth && r.bottom < innerHeight }).map((e) => e.dataset.person))
      const from = await centre(p.locator(`.pcard[data-person="${ids[0]}"] .ava`)), to = await centre(p.locator(`.pcard[data-person="${ids.at(-1)}"] .card-main`))
      await p.mouse.move(from.x, from.y); await p.mouse.down(); await p.mouse.move(to.x, to.y, { steps: 12 }); await p.waitForTimeout(200); await p.mouse.up()
    }),
    map: home('?view=map'),
  }

  const collect = ([MIN, GAP]) => {
    const picked = 'button, a[href], [role=button], [role=tab], [role=switch], [role=radio], [role=checkbox], [role=menuitem], [role=option], [role=combobox], select, summary, input[type=checkbox], input[type=radio], input[type=range]'
    const name = (e) => (e.getAttribute('aria-label') || e.textContent || e.getAttribute('title') || e.tagName).trim().replace(/\s+/g, ' ').slice(0, 30)
    const where = (e) => (e.closest('[data-link-panel]') ? 'link-panel' : e.closest('[role=dialog]') ? 'dialog' : e.closest('.side-sheet') ? 'sheet' : e.closest('aside.panel') ? 'card' : e.closest('.view-tools') ? 'view-tools' : e.closest('nav') ? 'bar' : e.closest('.pcard') ? 'chart-card' : 'page')
    const found = []
    for (const el of document.querySelectorAll(picked)) {
      // A person on the chart is a target as large as the chart's zoom makes it; the chart has its own checks.
      if (el.matches('.card-main') || el.closest('[aria-hidden=true], [inert], svg')) continue
      if (el.matches('input:not([type=checkbox], [type=radio], [type=range]), textarea')) continue
      // Words in a text are read, not aimed at as buttons.
      if (el.closest('.bn-editor, [contenteditable=true], p')) continue
      const box = (el.matches('input[type=checkbox], input[type=radio]') && el.closest('label')) || el
      const s = getComputedStyle(el)
      if (s.visibility === 'hidden' || s.pointerEvents === 'none' || Number(s.opacity) === 0) continue
      const r = box.getBoundingClientRect()
      if (r.width < 2 || r.height < 2) continue
      // Only what can be pressed now: in the window, and not under something else.
      const x = r.left + r.width / 2, y = r.top + r.height / 2
      if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) continue
      const at = document.elementFromPoint(x, y)
      if (!at || !(box === at || box.contains(at) || at.contains(box) && at.matches(picked))) continue
      // What the finger can reach: the drawn box, or a wider invisible one laid over it (::before / ::after).
      let w = r.width, h = r.height
      for (const pseudo of ['::before', '::after']) {
        const p = getComputedStyle(el, pseudo)
        if (p.content === 'none' || p.position !== 'absolute') continue
        w = Math.max(w, parseFloat(p.width) || 0); h = Math.max(h, parseFloat(p.height) || 0)
      }
      found.push({ el, box, name: name(el), where: where(el), r: { l: x - w / 2, t: y - h / 2, r: x + w / 2, b: y + h / 2 }, w, h, strip: el.closest('[role=tablist], [role=radiogroup], [role=menu], [role=listbox], ul, ol, table, .rows') })
    }
    const chart = found.filter((f) => f.where === 'chart-card' && (f.w < MIN - 0.5 || f.h < MIN - 0.5)).length
    for (let i = found.length - 1; i >= 0; i--) if (found[i].where === 'chart-card') found.splice(i, 1)
    const small = found.filter((f) => f.w < MIN - 0.5 || f.h < MIN - 0.5).map((f) => ({ name: f.name, where: f.where, w: Math.round(f.w), h: Math.round(f.h) }))
    const close = []
    for (let i = 0; i < found.length; i++) for (let j = i + 1; j < found.length; j++) {
      const a = found[i], b = found[j]
      if (a.box.contains(b.box) || b.box.contains(a.box)) continue
      if (a.strip && a.strip === b.strip) continue
      const dx = Math.max(b.r.l - a.r.r, a.r.l - b.r.r), dy = Math.max(b.r.t - a.r.b, a.r.t - b.r.b)
      const gap = Math.max(dx, dy)
      if (gap >= GAP - 0.5) continue
      // Rows one over another, each as wide as a list, are not "two buttons side by side".
      if (dy > dx && Math.max(a.w, b.w) >= 120) continue
      // Two wide buttons side by side are aimed at by their words, not by their edges.
      if (Math.min(a.w, b.w) >= 120 && Math.min(a.h, b.h) >= MIN) continue
      close.push({ a: a.name, b: b.name, where: a.where, gap: Math.round(gap) })
    }
    return { controls: found.length, small, close, chart }
  }

  const views = [['ipad-portrait', webkit, { width: 820, height: 1180 }], ['ipad-landscape', webkit, { width: 1180, height: 820 }], ['iphone', webkit, { width: 390, height: 844 }]]
  for (const [view, engine, size] of views) {
    const br = await (process.env.FG_ENGINE === 'chromium' ? chromium : engine).launch({ headless: true })
    for (const [screen, go] of Object.entries(screens)) {
      if (only.length && !only.some((w) => screen.includes(w))) continue
      const ctx = await br.newContext({ viewport: size, hasTouch: true, isMobile: true, locale: 'en-GB' })
      await ctx.addCookies([...cookiesFor(B, cookie), { name: 'folkbranch-lang', value: 'ru', url: B }])
      await ctx.addInitScript(() => { try { localStorage.setItem('folkbranch-tour', '1'); localStorage.setItem('folkbranch-loader-seen', '1') } catch {} })
      const page = await ctx.newPage()
      page.setDefaultTimeout(20000)
      try {
        await go(page)
        await page.waitForFunction(() => !document.querySelector('.fb-loader-screen'), null, { timeout: 30000 })
        await page.waitForTimeout(900)
        const found = await page.evaluate(collect, [MIN, GAP])
        report.push({ view, screen, ...found })
        if (out) await page.screenshot({ path: path.join(out, `${view}-${screen}.png`) })
      } catch (e) {
        report.push({ view, screen, error: e.message.split('\n')[0] })
      }
      await ctx.close()
    }
    await br.close()
  }
} finally { await app.stop() }

let total = 0
for (const r of report) {
  if (r.error) { console.log(`?? ${r.view} ${r.screen}: could not be opened: ${r.error}`); continue }
  const n = r.small.length + r.close.length
  total += n
  console.log(`${n ? '!!' : 'ok'} ${r.view} ${r.screen}: ${r.controls} controls, ${r.small.length} small, ${r.close.length} too close`)
  for (const s of r.small) console.log(`     small  [${s.where}] "${s.name}" ${s.w}×${s.h}`)
  for (const c of r.close) console.log(`     close  [${c.where}] "${c.a}" ↔ "${c.b}" ${c.gap}px`)
}
if (out) writeFileSync(path.join(out, 'report.json'), JSON.stringify(report, null, 1))
console.log(`\n${total} findings, ${report.filter((r) => r.error).length} screens not opened`)
process.exit(strict && (total || report.some((r) => r.error)) ? 1 : 0)
