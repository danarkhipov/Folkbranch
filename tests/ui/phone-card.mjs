// The card and its pages on a phone, in Safari's engine: the head leaves the screen to the text and goes up with it, no word of a title
// is broken in two, everything pressed is big enough for a finger, and while typing the line, the menus and the bar are all in sight.
// The keyboard is emulated (visualViewport made shorter, as a phone does it). Invented people.
import { webkit } from 'playwright-core'
import { COOKIE, finish, O, ok, shot, sleep } from './lib.mjs'
import { cookiesFor } from './serve.mjs'

const api = async (path, json, method) => {
  const r = await fetch(`${O}/api/v1/${path}`, { method: method ?? (json ? 'POST' : 'GET'), headers: { cookie: COOKIE, origin: O, 'content-type': 'application/json' }, body: json ? JSON.stringify(json) : undefined })
  if (!r.ok) throw new Error(`${path} answered ${r.status}: ${await r.text()}`)
  return r.json()
}
const p = (text) => ({ type: 'paragraph', content: [{ type: 'text', text, styles: {} }] })
const LONG = 'Достопримечательности сельскохозяйственной выставки'
const br = await webkit.launch({ headless: true })
for (const [width, height] of [[360, 688], [390, 844], [412, 915], [430, 932], [844, 390]]) {
  const size = `${width}x${height}`, flat = height < 500, keyboard = flat ? 190 : 300
  const id = (await api('persons', { person: { givenName: 'Игорь', patronymic: 'Аркадьевич', surname: 'Морозов', sex: 'M', living: false, birthDate: '1941' }, notDuplicate: true })).id
  const main = await api('pages', { personId: id, title: 'Биография' })
  await api(`pages/${main.id}`, { content: Array.from({ length: 14 }, (_, i) => p(`Paragraph ${i + 1}: he learnt to mend heavy machines and went to the Far East on a contract.`)) }, 'PATCH')
  const kid = await api('pages', { personId: id, title: LONG, parentPageId: main.id })
  const ctx = await br.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true, deviceScaleFactor: 2, locale: 'en-GB' })
  await ctx.addCookies(cookiesFor(O, COOKIE))
  await ctx.addInitScript(() => {
    try { localStorage.setItem('folkbranch-tour', '1') } catch {}
    Object.defineProperty(Navigator.prototype, 'maxTouchPoints', { get: () => 5, configurable: true })
    let cover = 0
    const fake = new EventTarget()
    Object.defineProperties(fake, { width: { get: () => innerWidth }, height: { get: () => innerHeight - cover }, offsetTop: { get: () => 0 }, offsetLeft: { get: () => 0 }, pageTop: { get: () => scrollY }, pageLeft: { get: () => scrollX }, scale: { get: () => 1 } })
    Object.defineProperty(window, 'visualViewport', { get: () => fake, configurable: true })
    window.__keyboard = (h) => { cover = h; fake.dispatchEvent(new Event('resize')) }
  })
  const page = await ctx.newPage(), panel = page.locator('aside.panel'), errors = []
  page.on('pageerror', (e) => { if (!/ResizeObserver/.test(e.message)) errors.push(e.message.slice(0, 200)) })
  const title = panel.locator('[data-page-title]')
  /** The words of the title that stand on two lines: a text box has no ranges, so its text is laid out again beside it. */
  const broken = () => title.evaluate((el) => {
    const css = getComputedStyle(el), copy = document.createElement('div'), out = []
    copy.style.cssText = `position:absolute;visibility:hidden;white-space:pre-wrap;width:${el.clientWidth}px;font:${css.font};letter-spacing:${css.letterSpacing};overflow-wrap:${css.overflowWrap}`
    copy.textContent = el.value
    document.body.append(copy)
    for (const m of el.value.matchAll(/\S+/g)) {
      const range = new Range()
      range.setStart(copy.firstChild, m.index); range.setEnd(copy.firstChild, m.index + m[0].length)
      if (new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size > 1) out.push(m[0])
    }
    copy.remove()
    return out
  })
  await page.goto(`${O}/?p=${id}`)
  await panel.getByRole('tab', { name: 'Biography' }).tap({ timeout: 60000 })
  await panel.locator('.bn-inline-content').first().waitFor({ timeout: 30000 })
  await panel.getByRole('button', { name: 'Expand', exact: true }).tap()
  await sleep(1200)

  const look = await panel.evaluate((card) => {
    const box = (q) => card.querySelector(q)?.getBoundingClientRect(), px = (q) => parseFloat(getComputedStyle(card.querySelector(q)).fontSize)
    return {
      top: Math.max(box('.person-card-header').bottom, box('.panel-tabstrip').bottom) - card.getBoundingClientRect().top,
      first: box('.bn-inline-content').top, title: px('[data-page-title]'), text: px('.bn-inline-content'),
      line: parseFloat(getComputedStyle(card.querySelector('.bn-inline-content')).lineHeight),
      wide: card.scrollWidth - card.clientWidth, page: document.documentElement.scrollWidth - innerWidth,
      small: [...card.querySelectorAll('button, [role=tab]')].map((b) => [b.ariaLabel || b.innerText, b.getBoundingClientRect()]).filter(([, r]) => r.width && (r.width < 39.5 || r.height < 39.5)).map(([name, r]) => `${name} ${Math.round(r.width)}x${Math.round(r.height)}`),
    }
  })
  ok(`${size}: a name that fits its two lines is shown whole, patronymic and all`, flat || await panel.locator('.pch-name').evaluate((el) => !el.hasAttribute('data-clipped')))
  ok(`${size}: the head and the tabs take at most 28 % of the screen`, look.top <= height * .28, `${Math.round(look.top)} of ${height}`)
  ok(`${size}: the text begins in the upper ${flat ? 45 : 36} %`, look.first <= height * (flat ? .45 : .36), `${Math.round(look.first)} of ${height}`)
  ok(`${size}: the letters: a title of 18 to 28 px, a text of 16 or 17`, look.title >= 18 && look.title <= 28 && look.text >= 16 && look.text <= 17 && look.line / look.text >= 1.4, `${look.title}, ${look.text}/${look.line}`)
  ok(`${size}: nothing scrolls sideways`, look.wide <= 0 && look.page <= 0, `${look.wide}, ${look.page}`)
  ok(`${size}: everything pressed is at least 40 px`, look.small.length === 0, look.small.join(', '))
  ok(`${size}: "Биография" is one line`, (await broken()).length === 0)
  await shot(page, `phone-card-${size}-1`)

  // Reading on: the head goes, the tabs and a way to close stay.
  await panel.evaluate((card) => { card.scrollTop = 400 }); await sleep(400)
  const away = await panel.evaluate((card) => ({ head: card.querySelector('.person-card-header').getBoundingClientRect().bottom, tabs: card.querySelector('.panel-tabs').getBoundingClientRect().top }))
  ok(`${size}: scrolled, the tabs stay at the top`, away.tabs >= 0 && away.tabs < 12 && (flat || away.head <= 0), JSON.stringify(away))
  ok(`${size}: scrolled, the card can be closed`, await panel.getByRole('button', { name: 'Close' }).last().evaluate((b) => { const r = b.getBoundingClientRect(); return b.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)) }))

  // Typing: the keyboard comes, the line, the menu of "/" and the way to put the keyboard away are in sight, and the tabs let go.
  const line = panel.locator('.bn-inline-content').nth(5)
  await line.tap(); await page.evaluate((h) => window.__keyboard(h), keyboard); await sleep(900)
  const limit = height - keyboard
  const caret = () => page.evaluate(() => { const at = getSelection().getRangeAt(0), r = at.getClientRects()[0] ?? at.startContainer.parentElement.getBoundingClientRect(); const bar = document.querySelector('.bn-mobile-formatting-toolbar .bn-toolbar')?.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, bar: bar?.top, card: document.querySelector('aside.panel').getBoundingClientRect().top } })
  let at = await caret()
  ok(`${size}: typing, the line is between the top and the bar`, at.top >= 0 && at.bottom <= at.bar && at.bar < limit, JSON.stringify(at))
  ok(`${size}: typing, the card has the whole screen`, at.card === 0)
  const hide = await page.locator('[data-action=hide-keyboard]').boundingBox()
  ok(`${size}: the button that puts the keyboard away is in sight`, hide && hide.x >= 0 && hide.x + hide.width <= width, JSON.stringify(hide))
  const before = await panel.locator('.bn-block-content').count()
  await page.locator('[data-editor-more]').tap(); await page.locator('.editor-more [data-block-action=duplicate]').tap(); await sleep(300)
  ok(`${size}: a block's actions are in the bar`, await panel.locator('.bn-block-content').count() === before + 1)
  await page.locator('[data-editor-more]').tap(); await page.locator('.editor-more [data-block-action=delete]').tap()
  await panel.locator('.bn-inline-content').nth(5).tap(); await sleep(500)
  await page.evaluate(() => getSelection().modify('move', 'forward', 'paragraphboundary')); await page.keyboard.press('Enter'); await page.keyboard.type('/'); await sleep(900)
  const menu = await page.locator('.bn-suggestion-menu').boundingBox(); at = await caret()
  ok(`${size}: the menu of "/" is over the keyboard, and beside the line`, menu && menu.y >= 0 && menu.y + menu.height <= limit && (menu.y >= at.bottom - 2 || menu.y + menu.height <= at.top + 2), JSON.stringify({ menu, at }))
  await shot(page, `phone-card-${size}-2-slash`)
  await page.keyboard.press('Escape'); await page.keyboard.press('Backspace')
  await page.evaluate(() => { document.activeElement.blur(); window.__keyboard(0) }); await sleep(700)

  // The pages: one line under the title, the list as a sheet, and a name given there stays.
  await panel.evaluate((card) => { card.scrollTop = 0 })
  ok(`${size}: the ways to other pages are one line`, (await panel.locator('[data-page-line]').boundingBox()).height <= 44)
  await panel.locator('[data-all-pages]').tap()
  const sheet = page.locator('[data-pages-sheet]'); await sheet.waitFor(); await sleep(400)
  const list = await sheet.boundingBox()
  ok(`${size}: the list is a sheet that leaves the page in sight`, list.height <= height * .76 && Math.abs(list.y + list.height - height) <= 1, JSON.stringify(list))
  await sheet.locator(`[data-tree-row="${main.id}"] [data-page-menu]`).tap()
  await page.locator('[data-page-menu-content]').getByText('Rename', { exact: true }).tap()
  await page.keyboard.press('ControlOrMeta+a'); await page.keyboard.type('His life'); await page.keyboard.press('Enter'); await sleep(2500)
  await sheet.locator(`[data-tree-row="${kid.id}"]`).tap(); await sleep(1200)
  ok(`${size}: no word of a long title is broken`, (await broken()).length === 0 && await title.inputValue() === LONG, (await broken()).join(', '))
  await shot(page, `phone-card-${size}-3-long`)
  await panel.locator(`[data-crumb="${main.id}"]`).tap(); await sleep(1500)
  ok(`${size}: the open page, renamed in the list, keeps its new name`, await title.inputValue() === 'His life' && (await api(`pages/${main.id}`)).title === 'His life', await title.inputValue())
  ok(`${size}: no script errors`, errors.length === 0, errors.join('; '))
  await ctx.close()
}
await br.close()
finish()
