// Settings on small and medium screens: the dialog lays itself out by its own width (a list and a section in turn on a
// phone, a rail of icons in a narrow window, icons with names when there is room), every section fits without a
// sideways scroll, the AI usage titles wrap without clipping, and the assistant's picker never stands empty.
import { browser, finish, ok, open, O, pressBar, shot, sleep } from './lib.mjs'

const SIZES = {
  'phone-320': { width: 320, height: 640 },
  'phone-390': { width: 390, height: 844 },
  'narrow-640': { width: 640, height: 900 },
  'tablet-768': { width: 768, height: 1024 },
  'window-914': { width: 914, height: 768 },
}
/** What each width should show: the list and a section taking turns, a rail of icons, or icons with names. */
const MODE = { 'phone-320': 'turns', 'phone-390': 'turns', 'narrow-640': 'rail', 'tablet-768': 'names', 'window-914': 'names' }
const LABELS = {
  ru: { settings: /^Настройки/, ai: /^AI$/ },
  en: { settings: /^Settings/, ai: /^AI$/ },
}
const RUNS = [['ru', 'phone-320'], ['ru', 'phone-390'], ['ru', 'narrow-640'], ['ru', 'tablet-768'], ['ru', 'window-914'], ['en', 'narrow-640']]
const connected = { connected: true, provider: 'openrouter', label: 'OpenRouter', model: 'a/very-long-model-name-that-no-list-offers', auto: false, source: 'app', keyEnding: 'abcd', tokensToday: 47194, dailyLimit: 5_000_000, month: { dollars: 1234.56, unpriced: 0, input: 0, cached: 0, output: 0 } }

/** The dialog's parts and how wide they are; anything that pokes out of the dialog or makes a column scroll sideways. */
const measure = (page) => page.evaluate(() => {
  const dialog = document.querySelector('[role="dialog"]')
  const nav = dialog?.querySelector('nav')
  const column = dialog?.querySelector('[data-settings-scroll]')
  const shown = (el) => !!el && el.getClientRects().length > 0 && getComputedStyle(el).display !== 'none'
  const over = []
  if (document.documentElement.scrollWidth > innerWidth + 1) over.push(`page ${document.documentElement.scrollWidth} > ${innerWidth}`)
  const box = dialog.getBoundingClientRect()
  if (box.left < -0.5 || box.right > innerWidth + 0.5) over.push(`dialog ${Math.round(box.left)}..${Math.round(box.right)} of ${innerWidth}`)
  for (const [name, el] of [['nav', nav], ['section', column]]) {
    if (!shown(el) || el.scrollWidth <= el.clientWidth + 1) continue
    // Say which element is too wide, so a failure points at it.
    const edge = el.getBoundingClientRect().left + el.clientWidth
    const culprit = [...el.querySelectorAll('*')].find((x) => { const r = x.getBoundingClientRect(); return r.width > 1 && r.height > 1 && r.right > edge + 1 })
    over.push(`${name} scrolls sideways by ${el.scrollWidth - el.clientWidth}px${culprit ? `: <${culprit.tagName.toLowerCase()} class="${String(culprit.className).slice(0, 80)}"> ${culprit.textContent.trim().slice(0, 40)}` : ''}`)
  }
  const names = [...(nav?.querySelectorAll('.settings-item') ?? [])].map((b) => b.querySelector('span + span')?.getBoundingClientRect().width ?? 0)
  return {
    over,
    nav: shown(nav) ? nav.getBoundingClientRect().width : 0,
    column: shown(column) ? column.getBoundingClientRect().width : 0,
    widestName: Math.max(0, ...names),
    back: shown(dialog?.querySelector('[data-settings-back]')),
  }
})

/** The usage tiles: how many share a row, clipping, and words broken in the middle. */
const tiles = (page) => page.evaluate(() => {
  const grid = document.querySelector('[data-test="ai-usage"]')
  if (!grid) return { cards: 0, perRow: 0, cut: ['no usage tiles'], broken: [] }
  const cards = [...grid.children]
  const tops = new Set(cards.map((c) => Math.round(c.getBoundingClientRect().top)))
  const cut = [], broken = []
  for (const card of cards) {
    const box = card.getBoundingClientRect()
    for (const el of card.querySelectorAll('*')) {
      const cs = getComputedStyle(el)
      if (el.scrollWidth > el.clientWidth + 1 && cs.overflowX !== 'visible') cut.push(el.textContent.trim())
    }
    const walker = document.createTreeWalker(card, NodeFilter.SHOW_TEXT)
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const s = n.textContent
      if (!s.trim()) continue
      for (const r of (() => { const x = document.createRange(); x.selectNodeContents(n); return [...x.getClientRects()] })()) {
        if (r.right > box.right + 0.5 || r.left < box.left - 0.5) cut.push(`${s.trim()} (${Math.round(r.right - box.right)}px past the tile)`)
      }
      // A new line may start only after a space, a hyphen or a slash: anything else is a word broken in the middle.
      let top = null
      for (let i = 0; i < s.length; i++) {
        const x = document.createRange(); x.setStart(n, i); x.setEnd(n, i + 1)
        const r = x.getClientRects()[0]
        if (!r || r.width === 0) continue
        if (top !== null && r.top > top + 2 && !/[ \t\n\-–—/·]/.test(s[i - 1]) && !/[ \t\n]/.test(s[i])) broken.push(`${s.trim()} (broken before “${s.slice(i, i + 8)}”)`)
        top = r.top
      }
    }
  }
  return { cards: cards.length, perRow: Math.round(cards.length / tops.size), cut, broken }
})

/** The assistant's picker: the first one on the AI screen. */
const assistantPicker = (page) => page.evaluate(() => {
  const pick = document.querySelector('[role="dialog"] [role="combobox"]')
  return pick ? pick.textContent.trim() : null
})

const br = await browser()
for (const [lang, name] of RUNS) {
  const size = SIZES[name]
  const labels = LABELS[lang]
  const mode = MODE[name]
  for (const assistant of ['off', 'on']) {
    const at = `${lang} @ ${name}${assistant === 'on' ? ', assistant connected' : ''}`
    const { page, ctx, errors } = await open(br, size, { lang })
    if (assistant === 'on') await page.route('**/api/**/assistant/provider', (r) => (r.request().method() === 'GET' ? r.fulfill({ json: connected }) : r.continue()))
    await page.goto(O + '/')
    await page.locator('.pcard').first().waitFor({ timeout: 60000 })
    await page.locator('.fb-loader').first().waitFor({ state: 'detached' })
    await pressBar(page, labels.settings)
    const dialog = page.getByRole('dialog')
    await dialog.waitFor({ timeout: 20000 })
    const items = dialog.locator('nav .settings-item')
    await items.first().waitFor({ state: 'visible', timeout: 20000 })
    const count = await items.count()
    if (assistant === 'off') ok(`the list holds every section: ${at}`, count >= 10, `${count}`)

    const heights = new Set()
    const first = await measure(page)
    if (mode === 'turns') ok(`a phone shows the list alone first: ${at}`, first.nav > 0 && first.column === 0, `nav ${first.nav}, section ${first.column}`)
    if (mode === 'rail') ok(`a narrow window shows a rail of icons: ${at}`, first.nav > 0 && first.nav <= 72 && first.widestName <= 1, `nav ${first.nav}px, widest visible name ${first.widestName}px`)
    if (mode === 'names') ok(`a wider window shows icons with names in a narrow column: ${at}`, first.nav >= 190 && first.nav <= 230 && first.widestName > 40, `nav ${first.nav}px`)

    // Each section of the list in turn (only the AI one when the assistant is connected: the rest do not change).
    for (let i = 0; i < count; i++) {
      const item = items.nth(i)
      // While the mouse rests over an item the app's hint takes its title off (and keeps the name in aria-label).
      const label = (await item.getAttribute('title')) || (await item.getAttribute('aria-label')) || `#${i}`
      if (assistant === 'on' && !labels.ai.test(label)) continue
      if (mode === 'turns') await item.tap()
      else await item.click()
      await dialog.getByRole('heading', { name: label, exact: true }).waitFor()
      await dialog.locator('[data-settings-scroll]').filter({ hasText: /\S/ }).first().waitFor()
      if (labels.ai.test(label)) {
        await page.locator('[data-test="ai-usage"]').waitFor({ timeout: 20000 })
        await page.locator('[role="dialog"] [role="combobox"]').first().waitFor({ timeout: 20000 })
        await sleep(600)
        const m = await tiles(page)
        ok(`three usage tiles: ${at}`, m.cards === 3, `${m.cards}`)
        ok(`no tile title or figure is clipped: ${at}`, m.cut.length === 0, m.cut.join('; '))
        ok(`no word in the tiles is broken in the middle: ${at}`, m.broken.length === 0, m.broken.join('; '))
        const wanted = mode === 'turns' ? 1 : name === 'window-914' ? 3 : 2
        ok(`the tiles wrap to ${wanted} in a row instead of squeezing: ${at}`, m.perRow === wanted, `${m.perRow} in a row`)
        const picked = await assistantPicker(page)
        ok(`the assistant's picker is not empty: ${at}`, !!picked, JSON.stringify(picked))
        if (assistant === 'on') ok(`it names the model in use even when the list lacks it: ${at}`, /very-long-model-name/.test(picked ?? ''), picked ?? '')
        await shot(page, `settings-layout-ai-${assistant}-${lang}-${name}`)
        if (mode === 'turns') {
          const back = dialog.locator('[data-settings-back]')
          const before = await back.boundingBox()
          const offset = await dialog.locator('[data-settings-scroll]').evaluate((el) => {
            el.scrollTop = el.scrollHeight
            return el.scrollTop
          })
          const after = await back.boundingBox()
          const close = await dialog.getByRole('button', { name: 'Закрыть', exact: true }).boundingBox()
          ok(`Back and Close stay in the header when AI scrolls: ${at}`, offset > 0 && before && after && Math.abs(before.y - after.y) < 1 && close?.height >= 40 && close?.width >= 40)
        }
      } else if (name === 'window-914' && label === 'Генограмма') {
        await dialog.getByRole('button', { name: 'Новый значок' }).click()
        const form = dialog.locator('form')
        const scroller = dialog.locator('[data-settings-scroll]')
        await scroller.evaluate((el) => { el.scrollTop = 0 })
        const actions = await form.locator('[data-marker-actions]').boundingBox()
        const viewport = await scroller.boundingBox()
        ok(`marker actions are visible at the bottom of the scroll area: ${at}`, actions && viewport && actions.y >= viewport.y && Math.abs(actions.y + actions.height - viewport.y - viewport.height) < 1)
        const search = form.getByRole('searchbox')
        await search.fill('дом')
        await form.getByRole('radio', { name: 'house', exact: true }).waitFor()
        await search.press('Escape')
        ok(`Escape closes the marker editor and leaves Settings open: ${at}`, await form.count() === 0 && await dialog.isVisible())
        await shot(page, `settings-layout-${i}-${lang}-${name}`)
      } else {
        await shot(page, `settings-layout-${i}-${lang}-${name}`)
      }
      const m = await measure(page)
      if (mode !== 'turns') heights.add(Math.round((await dialog.boundingBox()).height))
      ok(`no sideways scroll in “${label}”: ${at}`, m.over.length === 0, m.over.join('; '))
      if (mode === 'turns') {
        ok(`“${label}” takes the whole dialog, with a way back: ${at}`, m.nav === 0 && m.column > 0 && m.back, `nav ${m.nav}, section ${m.column}, back ${m.back}`)
        await dialog.locator('[data-settings-back]').tap()
      } else {
        ok(`“${label}” has most of the width: ${at}`, m.column >= size.width * (mode === 'rail' ? 0.75 : 0.55), `${Math.round(m.column)}px of ${size.width}`)
      }
    }
    if (mode !== 'turns') ok(`the dialog keeps one height whichever section is open: ${at}`, heights.size === 1, [...heights].join(', '))
    if (name === 'window-914' && assistant === 'off') {
      await page.keyboard.press('Escape')
      await dialog.waitFor({ state: 'hidden' })
    }
    ok(`no script error: ${at}`, errors.length === 0, errors.join(' | '))
    await ctx.close()
  }
}
await br.close()
finish()
