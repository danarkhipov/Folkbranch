// The card's Genogram tab under strain: titles with no spaces, a 400-character note, an empty one, years written every
// way people write them, an assumed date, long and foreign names, 40 markers on one person, a dozen relationships, an
// empty card. At a phone, the 914 window and a laptop: nothing scrolls sideways, nothing cut short without a tooltip
// or a tap that opens it whole, no control on another, a finger's targets at least 40 px, the list scrolls inside the
// card with its add button in reach; and it works from the keyboard. Invented people only.
import { MARKERS } from '../../lib/genogram-catalogue.ts'
import { TIES as tieKinds } from '../../lib/genogram-ties-catalogue.ts'
import { browser, finish, ok, open, O, COOKIE, shot, sleep } from './lib.mjs'

const call = async (path, json, method = 'POST') => {
  const r = await fetch(`${O}/api/v1/${path}`, { method, headers: { cookie: COOKIE, origin: O, 'content-type': 'application/json' }, body: json ? JSON.stringify(json) : undefined })
  if (!r.ok) throw new Error(`${path} answered ${r.status}: ${await r.text()}`)
  return r.json()
}
const person = async (givenName, surname, extra = {}) => (await call('persons', { person: { givenName, surname, sex: 'F', living: false, birthDate: '1901', ...extra } })).id
const CATALOGUE = MARKERS.map(m => m.id)
const TIES = tieKinds.map(t => t.id)

// Own kinds at the longest name the archive takes (40): one word with no spaces, an accented pseudo-locale-like phrase.
const own = async (label, extra = {}) => (await call('marker-kinds', { label, description: '', category: 'own', color: 'graphite', icon: 'tag', sensitive: false, hidden: false, ...extra })).id
const NOSPACE = await own('Сверхдлинноеназваниезначкабезединогопро')
const PSEUDO = await own('[Ŀöñğ ŵöŕðš îñ ţĥé ƥšéûðö ļöçåļé ŧéšţ]')
const NOTE400 = 'Диплом инженера-механика, полученный в Ленинградском политехническом институте после войны; сохранились зачётная книжка, две фотографии выпускного вечера и письмо матери, где она пишет, что гордится им больше всего на свете, и просит приехать домой хотя бы на неделю. Бабушка рассказывала, что диплом висел в рамке над столом до самого переезда в 1974 году. '.repeat(2).slice(0, 400)

const extreme = await person('Anna', 'Stresstest')
const longName = await person('Maximiliane-Friederike-Konstantinopolitanische', 'von Hohenzollern-Sigmaringen-Wittelsbach-Oberhausen')
const others = [
  longName,
  await person('Ёлка', 'Достоевская-Шереметьева-Голицына'),
  await person('محمد', 'عبد الرحمن'),
  await person('Jürgen', 'Müller-Lüdenscheidt'),
  await person('Lee', 'Ng'),
]
for (let i = others.length; i < 12; i++) others.push(await person(`Person${i}`, `Tiestress-${'x'.repeat(i)}`))
await call(`persons/${extreme}`, { markers: [
  { id: 'm1', kind: 'first-higher-education', from: '1940', note: 'Диплом инженера' },
  { id: 'm2', kind: NOSPACE, from: '1887-04-09', to: '1945-05-09', note: NOTE400 },
  { id: 'm3', kind: PSEUDO, to: '1945' },
  { id: 'm4', kind: 'patriarch', from: '~1930', certainty: 'assumed' },
  { id: 'm5', kind: 'peacemaker' },
  { id: 'm6', kind: 'breadwinner', from: '1920', to: '1920', note: 'Ein sehr langes deutsches Wort: Donaudampfschifffahrtselektrizitätenhauptbetriebswerkbauunterbeamtengesellschaft' },
].filter((m) => CATALOGUE.includes(m.kind) || m.kind === NOSPACE || m.kind === PSEUDO) }, 'PATCH')
for (const [i, b] of others.entries()) {
  await call('ties', { aId: i % 2 ? b : extreme, bId: i % 2 ? extreme : b, kind: TIES[i % TIES.length], direction: i % 3 ? 'forward' : 'mutual', ...(i % 4 === 0 ? { from: '1930', to: '1945' } : i % 4 === 1 ? { from: '~1950' } : {}), ...(i === 1 ? { note: NOTE400 } : {}), ...(i === 6 && TIES[i % TIES.length] === 'other' ? {} : {}) }).catch((e) => console.log('tie refused:', e.message.slice(0, 120)))
}
const forty = await person('Vera', 'Fortymarkers')
await call(`persons/${forty}`, { markers: Array.from({ length: 40 }, (_, i) => ({ id: `f${i}`, kind: CATALOGUE[i % CATALOGUE.length], ...(i % 3 ? { from: String(1900 + i) } : {}), ...(i % 5 === 0 ? { note: `Note ${i}: ${'a fairly long remark about this '.repeat(3)}` } : {}) })) }, 'PATCH')
await call('ties', { aId: forty, bId: others[4], kind: 'close', direction: 'mutual' })
const one = await person('Pavel', 'Onemarker')
await call(`persons/${one}`, { markers: [{ id: 'o1', kind: 'first-higher-education', from: '1940', note: 'Диплом инженера' }] }, 'PATCH')
const empty = await person('Olga', 'Emptycard')

const VIEWS = { phone: { width: 390, height: 844 }, w914: { width: 914, height: 992 }, laptop: { width: 1440, height: 900 } }
const br = await browser()
const tabpanel = (page) => page.locator('aside.panel [role=tabpanel][data-state=active]')

/** Opens a card on its Genogram tab. */
async function card(page, id) {
  await page.goto(`${O}/?p=${id}`)
  await page.locator('aside.panel').waitFor({ timeout: 60000 })
  await page.locator('aside.panel [role=tab]').last().waitFor()
  const tab = page.locator('aside.panel [role=tab][id$="genogram"], aside.panel [role=tab]').filter({ hasText: /Genogram|Генограмма|Genogramm/ })
  await tab.first().click()
  await sleep(500)
}

/** What a person would see go wrong in the tab: sideways scroll, text cut without a way to read it, controls on each other, small targets. */
const audit = (page, phone) => tabpanel(page).evaluate((root, phone) => {
  const out = { side: document.documentElement.scrollWidth - innerWidth, panelSide: root.scrollWidth - root.clientWidth, cut: [], overlap: [], small: [], outside: [] }
  const rb = root.getBoundingClientRect()
  for (const el of root.querySelectorAll('*')) {
    if (!el.childNodes.length || ![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue
    const cs = getComputedStyle(el)
    if (cs.display === 'none' || cs.visibility === 'hidden') continue
    const cutX = el.scrollWidth > el.clientWidth + 1 && cs.overflowX !== 'visible'
    const cutY = el.scrollHeight > el.clientHeight + 1 && cs.overflowY !== 'visible'
    if ((cutX || cutY) && !el.closest('[title]') && !el.closest('[aria-expanded], [aria-haspopup]')) out.cut.push(el.textContent.trim().slice(0, 40))
    const b = el.getBoundingClientRect()
    if (b.right > rb.right + 1 || b.left < rb.left - 1) out.outside.push(el.textContent.trim().slice(0, 40))
  }
  const btns = [...root.querySelectorAll('button, a[href], [role=button]')].filter((b) => { const r = b.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(b).visibility !== 'hidden' })
  for (let i = 0; i < btns.length; i++) for (let j = i + 1; j < btns.length; j++) {
    if (btns[i].contains(btns[j]) || btns[j].contains(btns[i])) continue
    const a = btns[i].getBoundingClientRect(), c = btns[j].getBoundingClientRect()
    if (a.left < c.right - 0.5 && c.left < a.right - 0.5 && a.top < c.bottom - 0.5 && c.top < a.bottom - 0.5) out.overlap.push(`${btns[i].getAttribute('aria-label') || btns[i].textContent.trim().slice(0, 20)} × ${btns[j].getAttribute('aria-label') || btns[j].textContent.trim().slice(0, 20)}`)
  }
  if (phone) for (const b of btns) { const r = b.getBoundingClientRect(); if (r.width < 40 || r.height < 40) out.small.push(`${b.getAttribute('aria-label') || b.textContent.trim().slice(0, 20)} ${Math.round(r.width)}×${Math.round(r.height)}`) }
  return out
}, phone)

const SHOT = process.env.GT_PREFIX ?? 'gtab'
for (const [view, size] of Object.entries(VIEWS)) {
  const phone = size.width <= 640
  for (const lang of view === 'phone' ? ['en', 'ru', 'de'] : ['en']) {
    const { page, ctx, errors } = await open(br, size, { lang })
    const L = `${view}${lang === 'en' ? '' : ' ' + lang}`
    for (const [name, id] of Object.entries({ extreme, forty, one, empty })) {
      if (lang !== 'en' && name !== 'extreme') continue
      await card(page, id)
      const a = await audit(page, phone)
      ok(`${L} ${name}: nothing scrolls sideways, in the window or the tab`, a.side <= 1 && a.panelSide <= 1, JSON.stringify([a.side, a.panelSide]))
      ok(`${L} ${name}: nothing sticks out of the tab`, !a.outside.length, a.outside.slice(0, 4).join(' | '))
      ok(`${L} ${name}: no text is cut short without a tooltip or a tap that opens it`, !a.cut.length, a.cut.slice(0, 4).join(' | '))
      ok(`${L} ${name}: no control lies on another`, !a.overlap.length, a.overlap.slice(0, 4).join(' | '))
      if (phone) ok(`${L} ${name}: every target is at least 40 px for a finger`, !a.small.length, a.small.slice(0, 6).join(' | '))
      await shot(page, `${SHOT}-${view}${lang === 'en' ? '' : '-' + lang}-${name}`)
      if (name === 'forty' && lang === 'en') {
        const scroller = phone ? page.locator('aside.panel') : tabpanel(page)
        const s = await scroller.evaluate((el) => ({ inner: el.scrollHeight > el.clientHeight + 20, page: document.scrollingElement.scrollHeight - innerHeight }))
        ok(`${L} forty: the list scrolls inside the card, not the page`, s.inner && s.page <= 1, JSON.stringify(s))
        await scroller.evaluate((el) => { el.scrollTop = el.scrollHeight / 2 })
        await sleep(300)
        const add = page.locator('aside.panel').getByRole('button', { name: 'Add markers' })
        const vis = await add.evaluate((b, phone) => { const r = b.getBoundingClientRect(), p = b.closest(phone ? 'aside.panel' : '[role=tabpanel]').getBoundingClientRect(); return r.top >= p.top - 1 && r.bottom <= p.bottom + 1 }, phone).catch(() => false)
        ok(`${L} forty: half-way down the list, adding a marker is still in reach`, vis && await scroller.evaluate((el) => el.scrollTop > 0))
        await shot(page, `${SHOT}-${view}-forty-scrolled`)
        await scroller.evaluate((el) => { el.scrollTop = el.scrollHeight })
        await sleep(300)
        await shot(page, `${SHOT}-${view}-forty-bottom`)
      }
    }
    // Under the name, the strip does not repeat the tab in words: badges only, what they are in its tooltip. It stays on
    // every tab, so choosing a tab never moves the row of tabs.
    await card(page, one)
    const strip = page.locator('aside.panel .geno-strip')
    const tabs = async () => (await page.locator('aside.panel .panel-tabs').boundingBox())?.y
    const onGeno = await tabs()
    ok(`${L}: the strip under the name has no words, its meaning in a tooltip`, (await strip.isVisible()) && !/Genogram|Генограмма|Genogramm/.test(await strip.innerText()) && /Genogram|Генограмма|Genogramm/.test(await strip.getAttribute('title') ?? ''), await strip.innerText().catch(() => ''))
    await page.locator('aside.panel [role=tab]').first().click()
    await sleep(300)
    ok(`${L}: going to another tab does not move the row of tabs`, Math.abs((await tabs()) - onGeno) < 1)
    ok(`${L}: no script errors`, !errors.length, errors.join(' | '))
    await ctx.close()
  }
}

// The keyboard: from the tab to adding a marker, into a marker and out, to a row's remove button, which shows itself.
{
  const { page, ctx, errors } = await open(br, VIEWS.laptop)
  await card(page, extreme)
  const panel = page.locator('aside.panel')
  const del = panel.getByRole('button', { name: /^Remove: / }).first()
  const hidden = await del.evaluate((b) => getComputedStyle(b.closest('[data-card-row-actions]') ?? b).opacity)
  ok('keyboard: on a laptop a row\'s remove button waits unseen until the row is pointed at or focused', Number(hidden) < 0.1, hidden)
  // From the tab's own panel, which Radix lets a keyboard land on first.
  await tabpanel(page).focus()
  // On the way: Add markers, the filter group, the group's Remove all, then a marker and its own remove button.
  const order = []
  for (let i = 0; i < 8 && !/^Remove: /.test(order.at(-1) ?? ''); i++) { await page.keyboard.press('Tab'); order.push(await page.evaluate(() => document.activeElement?.getAttribute('aria-label') || document.activeElement?.textContent?.trim().slice(0, 30))) }
  ok('keyboard: Tab goes from the tab to Add markers, then into the rows and their remove buttons', /^Add markers/.test(order[0] ?? '') && /^Remove: /.test(order.at(-1) ?? ''), order.join(' → '))
  const focusedDel = page.locator(':focus')
  await sleep(250)
  if (/^Remove: /.test(await focusedDel.getAttribute('aria-label').catch(() => '') ?? '')) ok('keyboard: a focused remove button shows itself', Number(await focusedDel.evaluate((b) => getComputedStyle(b.closest('[data-card-row-actions]') ?? b).opacity)) > 0.9)
  await panel.getByRole('button', { name: 'Add markers' }).focus()
  await page.keyboard.press('Enter')
  const picker = page.getByRole('dialog')
  await picker.waitFor({ timeout: 5000 })
  ok('keyboard: Enter on Add markers opens the picker', await picker.isVisible())
  await page.keyboard.press('Escape')
  await picker.waitFor({ state: 'detached', timeout: 5000 }).catch(() => {})
  ok('keyboard: Escape closes it and focus comes back', (await picker.count()) === 0 && /^Add markers/.test(await page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? '')))
  await panel.locator('.geno-chip').first().focus()
  await page.keyboard.press('Enter')
  const detail = page.locator('[data-slot=popover-content]')
  await detail.waitFor({ timeout: 5000 })
  ok('keyboard: Enter on a marker opens it', await detail.isVisible())
  await page.keyboard.press('Escape')
  await detail.waitFor({ state: 'detached', timeout: 5000 }).catch(() => {})
  ok('keyboard: Escape closes it', (await detail.count()) === 0)
  await panel.getByRole('button', { name: 'Add relationship' }).focus()
  await page.keyboard.press('Enter')
  const editor = page.getByRole('dialog', { name: 'Add relationship' })
  await editor.waitFor({ timeout: 5000 })
  ok('keyboard: Enter on Add relationship opens the editor', await editor.isVisible())
  await page.keyboard.press('Escape')
  await editor.waitFor({ state: 'detached', timeout: 5000 }).catch(() => {})
  await sleep(400)
  // The full note of a marker is one tap away: its window shows all of it.
  await panel.locator('.geno-chip', { hasText: 'Сверхдлинное' }).click()
  await detail.waitFor({ timeout: 5000 }).catch(() => {})
  ok('a long note opens whole in the marker\'s window', (await detail.getByLabel('Note', { exact: true }).inputValue().catch(() => '')).length === 400)
  await shot(page, `${SHOT}-laptop-note-open`)
  await page.keyboard.press('Escape')
  ok('keyboard: no script errors', !errors.length, errors.join(' | '))
  await ctx.close()
}
await br.close()
finish()
