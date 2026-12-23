// The corner controls of every dialog, panel, popover and sheet (close, expand, collapse, full screen) are one kind:
// the same size, radius, colour, icon and stroke at rest, the same hover change, a label that is also the tooltip, and a
// finger-sized target on a phone. Opens a number of different windows, reads each control's computed style and compares.
import { browser, pressBar, revealChartActions, finish, ok, open, O, COOKIE, shot, sleep } from './lib.mjs'

const graph = await (await fetch(`${O}/api/v1/graph`, { headers: { cookie: COOKIE, origin: O } })).json()
const pid = graph.persons.find((p) => p.givenName === 'Basil').id

/** Every visible corner control on the page, with the look it has at rest and under the pointer. */
async function looks(page, where) {
  const handles = await page.locator('[data-dlg-control]').elementHandles()
  const out = []
  for (const h of handles) {
    if (!(await h.isVisible())) continue
    const kind = await h.getAttribute('data-kind')
    const style = () => h.evaluate((el) => {
      const s = getComputedStyle(el), r = el.getBoundingClientRect(), svg = el.querySelector('svg'), v = svg && getComputedStyle(svg)
      return { w: Math.round(r.width), h: Math.round(r.height), radius: s.borderTopLeftRadius, bg: s.backgroundColor, color: s.color, border: s.borderTopWidth, icon: svg ? Math.round(svg.getBoundingClientRect().width) : 0, stroke: v ? v.strokeWidth : '', open: el.getAttribute('aria-expanded') === 'true' || el.getAttribute('data-state') === 'open', label: el.getAttribute('aria-label') || '', title: el.getAttribute('title') || '', type: el.tagName }
    })
    await page.mouse.move(1, 1)
    await sleep(160)
    const rest = await style()
    const box = await h.boundingBox()
    const covered = await h.evaluate((el) => { const r = el.getBoundingClientRect(); const at = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return !(at && (el === at || el.contains(at))) })
    let hover = null
    if (!covered && box) {
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
      await sleep(220)
      hover = await style()
      await page.mouse.move(1, 1)
    }
    out.push({ where, kind, rest, hover })
  }
  return out
}

const br = await browser()
for (const size of [{ width: 914, height: 992 }, { width: 390, height: 844 }]) {
  const L = `${size.width}`
  const phone = size.width <= 640
  const { page, ctx, errors } = await open(br, size)
  page.setDefaultTimeout(15000)
  const all = []
  const take = async (where, shotName) => {
    await sleep(500)
    const found = await looks(page, where)
    ok(`${L} ${where}: has a shared control`, found.length > 0)
    all.push(...found)
    if (shotName) await shot(page, `dialog-controls-${shotName}-${L}`)
  }
  const esc = async () => { await page.keyboard.press('Escape'); await sleep(350) }

  await page.goto(`${O}/?p=${pid}`)
  await page.locator('aside.panel').waitFor({ timeout: 60000 })
  await take('person card', 'card')
  const exp = page.locator('aside.panel [data-kind=expand]')
  ok(`${L} the card's expand control is there`, (await exp.count()) === 1)
  await exp.click(); await sleep(500)
  ok(`${L} expanded, it turns into collapse and says so`, (await page.locator('aside.panel [data-kind=collapse][aria-expanded=true]').count()) === 1)
  await take('person card, expanded')
  await page.locator('aside.panel [data-kind=collapse]').click(); await sleep(400)
  await page.locator('aside.panel [data-kind=close]').click(); await sleep(500)
  ok(`${L} the card's close control closes it`, (await page.locator('aside.panel').count()) === 0)

  await page.goto(O + '/')
  await page.locator('.pcard').first().waitFor({ timeout: 60000 })
  await sleep(1000)
  // Side panels: History, Review, the assistant.
  for (const [name, re] of [['History panel', /^History/], ['Review panel', /^Review/], ['AI assistant panel', /^AI assistant/]]) {
    if (name !== 'AI assistant panel' && !(await page.getByRole('button', { name: re }).first().isVisible())) await revealChartActions(page)
    const b = page.getByRole('button', { name: re }).first()
    if (!(await b.count())) { ok(`${L} ${name}: opener exists`, name === 'Review panel'); continue }
    await b.click(); await sleep(900)
    await take(name, name.split(' ')[0].toLowerCase().replace(/\W/g, ''))
    await page.locator('[data-dlg-control][data-kind=close]:visible').last().click({ timeout: 8000 }).catch(() => {})
    await sleep(500)
  }
  // Settings dialog, search-free dialogs: Print, Overview (the view bar hides on a phone under the main bar, so by its button).
  await pressBar(page, /^Settings/); await sleep(900)
  await take('settings dialog', 'settings')
  await esc()
  for (const [name, label] of [['print dialog', 'Print or picture'], ['overview dialog', 'Family overview']]) {
    await revealChartActions(page)
    const b = page.getByRole('button', { name: label }).first()
    if (!(await b.count()) || !(await b.isVisible())) { ok(`${L} ${name}: opener shown`, false); continue }
    await b.click(); await sleep(900)
    await take(name, name.split(' ')[0])
    await esc()
  }
  // A popover with its own close control: the map's layers.
  await page.goto(`${O}/?view=map`)
  await page.locator('.map-face').first().waitFor({ state: 'attached', timeout: 60000 })
  await sleep(1200)
  await page.getByRole('button', { name: /^Map layers/ }).first().click(); await sleep(700)
  await take('map layers popover', 'maplayers')
  await esc()

  // The verdicts: one look, however many windows.
  const kinds = new Set(all.map((c) => c.kind))
  ok(`${L} close, expand and collapse were all seen`, ['close', 'expand', 'collapse'].every((k) => kinds.has(k)), [...kinds].join(','))
  ok(`${L} enough windows were looked at`, new Set(all.map((c) => c.where)).size >= 7, [...new Set(all.map((c) => c.where))].join(' | '))
  // A control that is open (the expanded card's collapse) wears the pressed look, the same on every one; the rest sit quiet.
  const pressed = all.filter((c) => c.rest.open)
  ok(`${L} an open control looks pressed, the same everywhere`, pressed.length > 0 && pressed.every((c) => c.rest.bg === pressed[0].rest.bg && c.rest.bg !== 'rgba(0, 0, 0, 0)'), [...new Set(pressed.map((c) => c.rest.bg))].join(' '))
  const quiet = all.filter((c) => !c.rest.open)
  const first = quiet[0]
  const same = (key, get = (c) => c.rest[key]) => quiet.every((c) => get(c) === get(first))
  ok(`${L} every control is a button`, all.every((c) => c.rest.type === 'BUTTON'))
  ok(`${L} same size`, same('w') && same('h'), [...new Set(all.map((c) => `${c.rest.w}x${c.rest.h}`))].join(' '))
  ok(`${L} at least ${phone ? 44 : 32} px a side`, all.every((c) => c.rest.w >= (phone ? 44 : 32) && c.rest.h >= (phone ? 44 : 32)), `${first.rest.w}x${first.rest.h}`)
  ok(`${L} same radius`, same('radius'), [...new Set(all.map((c) => c.rest.radius))].join(' '))
  ok(`${L} same colour at rest`, same('color'), [...new Set(all.map((c) => c.rest.color))].join(' '))
  ok(`${L} same background at rest (none)`, same('bg') && first.rest.bg === 'rgba(0, 0, 0, 0)', [...new Set(all.map((c) => c.rest.bg))].join(' '))
  ok(`${L} same border`, same('border'), [...new Set(all.map((c) => c.rest.border))].join(' '))
  ok(`${L} same icon size`, same('icon'), [...new Set(all.map((c) => c.rest.icon))].join(' '))
  ok(`${L} same icon stroke`, same('stroke'), [...new Set(all.map((c) => c.rest.stroke))].join(' '))
  ok(`${L} each has a name that is also its tooltip`, all.every((c) => c.rest.label && c.rest.label === c.rest.title), all.filter((c) => !c.rest.label || c.rest.label !== c.rest.title).map((c) => c.where).join(', '))
  const hovered = quiet.filter((c) => c.hover)
  if (!phone) {
    ok(`${L} hovering changes the background, the same way, on every control`, hovered.length >= 5 && hovered.every((c) => c.hover.bg !== c.rest.bg && c.hover.bg === hovered[0].hover.bg && c.hover.color === hovered[0].hover.color), [...new Set(hovered.map((c) => `${c.rest.bg}→${c.hover.bg}`))].join(' | '))
  }
  ok(`${L} no script error`, errors.length === 0, errors.join(' | '))
  await ctx.close()
}
await br.close()
finish()
