// Text in a field never looks underlined, and every field is one look. Walks the card's tabs, the marker and relationship
// editors, Settings, quick add and search at 914 and 390 px and reads each visible text field's computed style: no
// text-decoration, no border on the bottom edge alone (also while the field has focus), no line drawn under the text by a
// shadow, and no spellcheck squiggle on a short field (names, places, notes); long free text (the assistant's message, a
// story, an entry) keeps its spellcheck. The marker editor's dates are one compact row.
import { browser, finish, ok, open, O, COOKIE, pressBar, shot, sleep } from './lib.mjs'

const graph = await (await fetch(`${O}/api/v1/graph`, { headers: { cookie: COOKIE, origin: O } })).json()
const basil = graph.persons.find((p) => p.givenName === 'Basil')

/** Everything wrong with the visible fields of a page, each as a short line. Every field is focused in turn: a focus state may not draw a line either. */
async function scan(page, where) {
  // A tab out of a popover would dismiss it. Home restores keyboard cues inside it.
  const popover = page.locator('[data-slot=popover-content]:visible').last()
  const scope = await popover.isVisible() ? popover : page
  await page.keyboard.press(scope === page ? 'Tab' : 'Home')
  // The ring fades in; read it when it has arrived.
  await page.evaluate(() => { if (!document.getElementById('no-transitions')) { const st = document.createElement('style'); st.id = 'no-transitions'; st.textContent = '*, *::before, *::after { transition: none !important }'; document.head.append(st) } })
  // Editing can remount the rich text surface. Read styles on the mounted field.
  const handles = await scope.locator('input:visible, textarea:visible, [contenteditable=true]:visible').all()
  const bad = []
  let count = 0
  for (const h of handles) {
    const info = await h.evaluate((el) => {
      const type = el.getAttribute('type') ?? 'text'
      if (el.hasAttribute('data-page-title')) return null // the page's title is the pages work's own look
      if (['checkbox', 'radio', 'file', 'range', 'color', 'hidden', 'submit', 'button'].includes(type)) return null
      const r = el.getBoundingClientRect()
      return { tag: el.tagName, name: el.getAttribute('aria-label') || el.getAttribute('placeholder') || el.className.toString().slice(0, 30), box: r.width > 0 && r.height > 0, max: el.maxLength > 0 ? el.maxLength : 0, edit: el.tagName === 'DIV' }
    })
    if (!info || !info.box) continue
    count++
    for (const state of ['rest', 'focus']) {
      if (state === 'focus') await h.evaluate((el) => { window.__rest = (() => { const s = getComputedStyle(el); return { bg: s.backgroundColor, bs: s.boxShadow, bc: s.borderTopColor + s.borderBottomColor } })(); el.scrollIntoView({ block: 'center', inline: 'nearest' }); el.focus({ preventScroll: true }) }).catch(() => {})
      const ring = state === 'focus' ? await h.evaluate((el) => {
        // One ring only: an outline, or a ring shadow, never both; and nothing else changes (no fill, no border colour).
        // The editor surface and the search box of a list are framed by what holds them, by design (see the focus rule in globals.css); a field behind a modal cannot take focus.
        if (document.activeElement !== el || el.matches('[cmdk-input], [contenteditable]')) return { outline: true, shadowRing: false, filled: false, clipped: [] }
        const s = getComputedStyle(el), z = window.__rest ?? {}
        const outline = parseFloat(s.outlineWidth) > 0 && s.outlineStyle !== 'none'
        const shadowRing = s.boxShadow !== z.bs && s.boxShadow !== 'none'
        const filled = s.backgroundColor !== z.bg
        const grown = []
        for (let n = el.parentElement; n && n !== document.body; n = n.parentElement) {
          const o = getComputedStyle(n); if (!/(hidden|clip)/.test(o.overflowX + o.overflowY)) continue
          const b = n.getBoundingClientRect(), r = el.getBoundingClientRect(), g = outline ? parseFloat(s.outlineWidth) + (parseFloat(s.outlineOffset) || 0) : 0
          if (r.left - g < b.left - 0.5 || r.right + g > b.right + 0.5 || r.top - g < b.top - 0.5 || r.bottom + g > b.bottom + 0.5) grown.push(n.tagName.toLowerCase() + ' ' + [r.left - g - b.left, b.right - r.right - g, r.top - g - b.top, b.bottom - r.bottom - g].map((v) => Math.round(v * 10) / 10).join('/'))
        }
        return { outline, shadowRing, filled, clipped: grown }
      }).catch(() => null) : null
      if (ring) {
        if (ring.outline === ring.shadowRing) bad.push(`${where} · ${info.name} (focus): ${ring.outline ? 'an outline and a ring shadow' : 'no focus ring'}`)
        if (ring.filled) bad.push(`${where} · ${info.name} (focus): the fill changes on focus`)
        if (ring.clipped.length) bad.push(`${where} · ${info.name} (focus): the ring is cut by ${ring.clipped.join(',')}`)
      }
      const r = await h.evaluate((el) => {
        const s = getComputedStyle(el)
        let deco = s.textDecorationLine
        for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) { const d = getComputedStyle(p).textDecorationLine; if (d !== 'none') deco = d }
        const w = (k) => parseFloat(s[`border${k}Width`]) || 0
        const bottomOnly = w('Top') === 0 && w('Left') === 0 && w('Right') === 0 && w('Bottom') > 0 && s.borderBottomStyle !== 'none'
        // A shadow that is only a line below the text: one layer, no blur or spread, pushed straight down.
        const lineShadow = /rgba?\([^)]*\)\s+0px\s+[1-3]px\s+0px\s+0px/.test(s.boxShadow) && !s.boxShadow.includes('),')
        return { deco, bottomOnly, lineShadow, spell: el.spellcheck }
      })
      if (r.deco !== 'none') bad.push(`${where} · ${info.name} (${state}): text-decoration ${r.deco}`)
      if (r.bottomOnly) bad.push(`${where} · ${info.name} (${state}): a bottom border alone`)
      if (r.lineShadow) bad.push(`${where} · ${info.name} (${state}): a shadow drawn as an underline`)
      if (state === 'rest' && !info.edit) {
        const long = info.tag === 'TEXTAREA' && (info.max >= 1000 || /assistant/i.test(info.name))
        if (!long && r.spell !== false) bad.push(`${where} · ${info.name}: spellcheck is on for a short field`)
        if (long && r.spell !== true) bad.push(`${where} · ${info.name}: spellcheck is off for long text`)
      }
    }
    await h.evaluate((el) => el.blur()).catch(() => {})
  }
  return { bad, count }
}

const br = await browser()
for (const [label, size] of [['window-914', { width: 914, height: 992 }], ['phone-390', { width: 390, height: 844 }]]) {
  const { page, ctx, errors } = await open(br, size, { lang: 'en' })
  page.setDefaultTimeout(15000)
  const all = []
  let seen = 0
  const take = async (where) => { await sleep(350); const r = await scan(page, `${label} ${where}`); all.push(...r.bad); seen += r.count; return r.count }

  await page.goto(`${O}/?p=${basil.id}`)
  await page.locator('.panel').waitFor({ timeout: 60000 })
  await sleep(1200)
  const tabs = await page.locator('.panel [role=tab]').allInnerTexts()
  for (const name of tabs) {
    await page.locator('.panel').getByRole('tab', { name, exact: true }).click().catch(() => {})
    await take(`card ${name}`)
  }
  ok(`${label}: the card has the tabs Details, Family, Photos, Stories and Genogram`, ['Details', 'Family', 'Photos', 'Stories', 'Genogram'].every((n) => tabs.some((t) => t.trim() === n)), tabs.join(','))

  // The marker editor: dates in one compact row, the note boxed like the source.
  await page.locator('.panel').getByRole('tab', { name: 'Genogram' }).click()
  await page.locator('.panel').getByRole('button', { name: /^Patriarch/ }).first().click()
  const detail = page.locator('[data-slot=popover-content]')
  await detail.waitFor({ timeout: 5000 })
  await sleep(300)
  await sleep(500)
  await shot(page, `fields-look-marker-${label}`)
  await take('marker editor')
  const m = await detail.evaluate((el) => {
    const q = (s) => el.querySelector(s)
    const from = q('[role=group][aria-label=From]'), to = q('[role=group][aria-label=To]')
    const note = q('textarea[aria-label=Note]'), source = [...el.querySelectorAll('input')].find((i) => /document, archive/.test(i.placeholder))
    const box = (n) => n.getBoundingClientRect()
    const ns = getComputedStyle(note), ss = getComputedStyle(source)
    return { fromH: Math.round(box(from).height), sameRow: Math.abs(box(from).top - box(to).top) < 4, fits: box(to).right <= box(el).right + 1, h: Math.round(box(el).height), noteBorder: ns.borderTopWidth + ns.borderTopStyle === ss.borderTopWidth + ss.borderTopStyle, noteRadius: ns.borderTopLeftRadius === ss.borderTopLeftRadius, steppers: el.querySelectorAll('button[aria-label*="year" i]').length, selects: el.querySelectorAll('[role=combobox][aria-label*="Month"],[role=combobox][aria-label*="Day"]').length }
  })
  ok(`${label}: the marker's date is one row of the field height, with no steppers and no month or day lists`, m.fromH <= 44 && m.steppers === 0 && m.selects === 0, JSON.stringify(m))
  ok(`${label}: the note is boxed like the source`, m.noteBorder && m.noteRadius, JSON.stringify(m))
  if (size.width > 600) ok(`${label}: From and To share a row`, m.sameRow, JSON.stringify(m))
  const sw = await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)
  ok(`${label}: the page does not scroll sideways`, sw)
  await page.keyboard.press('Escape')
  await sleep(400)

  // The relationship editor.
  await page.goto(`${O}/?p=${basil.id}`)
  await page.locator('.panel').getByRole('tab', { name: 'Genogram' }).click()
  await page.locator('.panel').getByRole('button', { name: 'Add relationship' }).click()
  const editor = page.getByRole('dialog', { name: 'Add relationship' })
  await editor.waitFor({ timeout: 5000 })
  await take('relationship editor')
  await page.keyboard.press('Escape')
  await sleep(300)

  // Settings, every section.
  await page.goto(`${O}/`)
  await page.locator('.pcard').first().waitFor({ timeout: 60000 })
  await sleep(800)
  await pressBar(page, /^Settings/)
  const nav = page.getByRole('dialog').getByRole('navigation', { name: 'Settings' })
  await nav.waitFor({ timeout: 10000 })
  const sections = await nav.locator('.settings-item').allInnerTexts()
  for (const s of sections) {
    const back = page.locator('[data-settings-back]:visible')
    if (await back.isVisible()) await back.click()
    await nav.getByRole('button', { name: s.trim(), exact: true }).click()
    await take(`settings ${s.trim()}`)
  }
  await page.keyboard.press('Escape')
  await sleep(300)

  // Quick add and search.
  const add = page.getByRole('button', { name: /^Add (a )?person|^New person|^Add$/ }).first()
  if (await add.count()) { await add.click().catch(() => {}); await take('quick add'); await page.keyboard.press('Escape'); await sleep(300) }
  await page.keyboard.press('Control+k')
  await sleep(500)
  await take('search')
  await page.keyboard.press('Escape')

  ok(`${label}: ${seen} fields scanned`, seen >= 15, String(seen))
  ok(`${label}: no field looks underlined, none has a bottom border alone, short fields have no spellcheck`, all.length === 0, all.slice(0, 12).join(' | '))
  ok(`${label}: no script errors`, errors.length === 0, errors.join(' | '))
  await ctx.close()
}
await br.close()
finish()
