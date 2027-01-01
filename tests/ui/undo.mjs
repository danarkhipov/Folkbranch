// "I undid what I did on the chart and nothing happened." The ways of taking a change back, with the hands a person uses: the keys
// (Ctrl+Z, Ctrl+Shift+Z), the notice's button, the History panel's Undo, on seven kinds of change: a field of a card, a name, a new
// relative, a deleted person, a genogram marker, a removed link, a card moved by hand, and a turned-over chart. Each must put the
// archive back exactly, say so once (no second notice that says "changed later"), and bring it back with Redo. Invented people only.
import { browser, finish, ok, open, O, COOKIE, shot, sleep } from './lib.mjs'

const call = async (path, json, method) => {
  const r = await fetch(`${O}/api/v1/${path}`, { method: method ?? (json ? 'POST' : 'GET'), headers: { cookie: COOKIE, origin: O, 'content-type': 'application/json' }, body: json ? JSON.stringify(json) : undefined })
  if (!r.ok) throw new Error(`${path} answered ${r.status}: ${await r.text()}`)
  return r.json()
}
const until = async (fn, ms = 12000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await fn()) return true; await sleep(150) } return false }
let n = 0
const make = async (tag) => {
  const k = `${tag}${++n}${Date.now() % 1000}`
  const person = async (givenName, extra = {}) => (await call('persons', { person: { givenName, surname: 'Отмена', sex: 'M', living: false, birthDate: '1950', ...extra } })).id
  const P = await person(k), F = await person(`Отец${k}`, { birthDate: '1920' })
  await call('relations', { type: 'father', to: P, other: F })
  return { P, F, k }
}
const me = async (id) => (await call('graph')).persons.find((p) => p.id === id)
const links = async (id) => (await call('graph')).parentChild.filter((l) => l.parentId === id || l.childId === id).length
const history = () => call('history?limit=8')

const br = await browser()
const toasts = (page) => page.locator('[data-toast]:not([data-leaving])')
const notices = async (page) => (await toasts(page).allInnerTexts()).map((t) => t.replace(/\s+/g, ' '))
const blur = (page) => page.evaluate(() => document.activeElement?.blur())
const ready = async (page, id) => {
  await page.goto(`${O}/?p=${id}`)
  await page.locator(`.pcard[data-person="${id}"]`).waitFor({ timeout: 40000 })
  await page.waitForFunction(() => !document.querySelector('.fb-loader'), null, { timeout: 60000 })
  await sleep(500)
}
const tab = async (page, name) => { await page.getByRole('tab', { name, exact: true }).click(); await sleep(600) }
const KEY = { undo: 'Control+z', redo: 'Control+Shift+z' }
/** After a key: the archive is as asked, and the person was told once, with no error beside it. */
async function pressed(page, name, key, want) {
  await blur(page)
  await toasts(page).first().waitFor({ state: 'detached', timeout: 12000 }).catch(() => {})
  await page.keyboard.press(KEY[key])
  const done = await until(want)
  ok(`${name}: ${key === 'undo' ? 'Ctrl+Z' : 'Ctrl+Shift+Z'} ${key === 'undo' ? 'puts it back' : 'brings it back'}`, done)
  await toasts(page).first().waitFor({ timeout: 8000 }).catch(() => {})
  const said = await notices(page)
  ok(`${name}: said once, with no "changed later" beside it`, said.length === 1 && !/изменили позже|Не удалось/.test(said.join()), JSON.stringify(said))
  const hist = await history()
  ok(`${name}: one entry in the history for it, not two steps`, hist.filter((h) => h.undoOf).length >= 1 && hist[0].undoOf && !hist[1]?.undoOf || key === 'redo' || hist[1]?.undoneAt, JSON.stringify(hist.slice(0, 3).map((h) => [h.summary.slice(0, 24), !!h.undoOf, !!h.undoneAt])))
}
const both = async (page, name, act, applied, back) => {
  await act()
  ok(`${name}: the change is made`, await until(applied))
  await pressed(page, name, 'undo', back)
  await pressed(page, name, 'redo', applied)
}

{
  const { page, ctx, errors } = await open(br, { width: 1440, height: 900 }, { lang: 'ru' })

  // 1. A field of a card, typed and left.
  { const { P } = await make('поле'); await ready(page, P); await tab(page, 'Сведения')
    await both(page, 'field', async () => { const el = page.locator('#f-birth-place'); await el.click(); await el.pressSequentially('Тестоград', { delay: 25 }); await page.keyboard.press('Tab') }, async () => (await me(P)).birthPlace === 'Тестоград', async () => !(await me(P)).birthPlace) }

  // 2. A name, and Ctrl+Z at once, before the save has gone out (the newest change is the one taken back).
  { const { P, k } = await make('имя'); await ready(page, P); await tab(page, 'Сведения')
    const el = page.getByRole('textbox', { name: 'Имя', exact: true }); await el.click(); await el.pressSequentially('Ы', { delay: 20 }); await page.locator('.panel header').first().click()
    await blur(page); await page.keyboard.press(KEY.undo)
    // The undo itself is waited for: the name is as before from the start, and the next scenario's person was taken back in its place.
    ok('name: Ctrl+Z straight after typing takes back that change, not an older one', await until(async () => !!(await history())[0].undoOf && (await me(P)).givenName === k && (await links(P)) === 1), (await me(P)).givenName) }

  // 3. A new relative.
  { const { P } = await make('родня'); await ready(page, P); await tab(page, 'Семья')
    const count = async () => (await call('graph')).persons.length
    const before = await count()
    await both(page, 'add', async () => { await page.locator('.panel').getByRole('button', { name: 'Добавить ребёнка' }).first().click(); await sleep(500); await page.locator('[role=dialog]').getByRole('textbox', { name: 'Имя и фамилия' }).fill('Новичок Отмена'); await page.locator('[role=dialog]').getByRole('button', { name: 'Добавить', exact: true }).click() }, async () => (await count()) === before + 1, async () => (await count()) === before) }

  // 4. A deleted person with the links they had.
  { const { P } = await make('удалён'); await ready(page, P)
    await both(page, 'delete', async () => { await page.locator('.panel header').getByRole('button', { name: 'Действия с карточкой', exact: true }).click(); await sleep(300); await page.getByRole('menuitem', { name: 'Удалить человека' }).click(); await sleep(500); await page.locator('[role=dialog], [role=alertdialog]').getByRole('button', { name: /Удалить/ }).last().click() }, async () => !(await me(P)), async () => !!(await me(P)) && (await links(P)) === 1) }

  // 5. A genogram marker, taken back from the History panel's Undo button.
  { const { P } = await make('значок'); await ready(page, P); await tab(page, 'Генограмма')
    await page.locator('.panel').getByRole('button', { name: 'Добавить значки' }).first().click(); await sleep(600)
    await page.locator('[role=dialog]').getByText('Патриарх', { exact: true }).first().click(); await page.locator('[role=dialog]').getByRole('button', { name: /^Добавить: 1/ }).click(); await sleep(500)
    ok('marker: the marker is on the card', await until(async () => ((await me(P)).markers ?? []).length === 1))
    await page.getByRole('button', { name: 'История', exact: true }).first().click(); await sleep(1000)
    await page.getByRole('button', { name: 'Отменить', exact: true }).first().click()
    ok('marker: the History panel\'s Undo takes it back', await until(async () => ((await me(P)).markers ?? []).length === 0))
    ok('marker: the panel\'s Redo brings it back', await (async () => { await page.getByRole('button', { name: 'Повторить', exact: true }).first().click(); return until(async () => ((await me(P)).markers ?? []).length === 1) })())
    await page.getByRole('button', { name: 'Закрыть', exact: true }).first().click().catch(() => {}) }

  // 6. A removed link: the notice's Restore, then Ctrl+Z on a second removal.
  { const { P } = await make('связь'); await ready(page, P); await tab(page, 'Семья')
    await page.getByRole('button', { name: /^Удалить связь: Отец/ }).first().click()
    ok('link: removed', await until(async () => (await links(P)) === 0))
    await page.locator('[data-toast] button', { hasText: /^Вернуть$/ }).first().click()
    ok('link: the notice\'s button gives it back', await until(async () => (await links(P)) === 1))
    ok('link: said once', (await notices(page)).length <= 1, JSON.stringify(await notices(page)))
    // The notice's button takes back its own change, not whichever change is newest by then.
    await page.getByRole('button', { name: /^Удалить связь: Отец/ }).first().click()
    await until(async () => (await links(P)) === 0)
    const other = await me(P); void other
    await call(`persons/${P}`, { birthPlace: 'Позже' }, 'PATCH')
    await page.locator('[data-toast] button', { hasText: /^Вернуть$/ }).first().click()
    ok('link: with a later edit made meanwhile, the notice still gives back the link and leaves the edit', await until(async () => (await links(P)) === 1 && (await me(P)).birthPlace === 'Позже')) }

  // 6b. Ctrl+Z pressed while the removal is still on its way (a slow connection): it waits for it, then takes back that removal.
  { const { P } = await make('медленно'); await ready(page, P); await tab(page, 'Семья')
    await page.route('**/api/v1/relations/**', async (r) => { if (r.request().method() === 'DELETE') await sleep(1500); await r.continue().catch(() => {}) })
    await page.getByRole('button', { name: /^Удалить связь: Отец/ }).first().click()
    await blur(page); await page.keyboard.press(KEY.undo)
    ok('slow: Ctrl+Z pressed before the answer waits for the removal and gives the link back', await until(async () => (await links(P)) === 1, 15000) && (await history()).some((h) => h.undoOf && h.undoneAt === null))
    await sleep(1800); await page.unroute('**/api/v1/relations/**') }

  // 7. A card moved by hand on the chart: Ctrl+Z puts it back, Ctrl+Shift+Z moves it again.
  { const { P } = await make('сдвиг'); await ready(page, P)
    await page.keyboard.press('Escape'); await sleep(500)
    const pins = async () => ((await call('views')).find((v) => v.id === 'main')?.pins ?? {})
    const cap = page.locator(`.pcard[data-person="${P}"] .cap`)
    const box = await cap.boundingBox()
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.mouse.down()
    await page.mouse.move(box.x + box.width / 2 + 90, box.y + box.height / 2, { steps: 8 }); await page.mouse.up()
    ok('move: the card is pinned where it was put', await until(async () => P in (await pins())))
    ok('move: the History lists the move', (await history()).some((h) => /карточк|card/i.test(h.summary)))
    await pressed(page, 'move', 'undo', async () => !(P in (await pins())))
    await pressed(page, 'move', 'redo', async () => P in (await pins())) }

  // 8. The chart turned over: Ctrl+Z turns it back and does not touch the archive; after an edit the key goes to the edit.
  { const { P } = await make('поворот'); await ready(page, P); await page.keyboard.press('Escape'); await sleep(400)
    const dir = async () => ((await page.evaluate(() => localStorage.getItem('chart-direction'))) === 'down' ? 'down' : 'up')
    const before = await dir()
    const entries = (await history()).length
    await page.getByRole('button', { name: 'Перевернуть схему', exact: true }).click()
    await until(async () => (await dir()) !== before)
    ok('turn: the chart is turned over', (await dir()) !== before)
    await blur(page); await page.keyboard.press(KEY.undo); await sleep(500)
    ok('turn: Ctrl+Z turns it back', (await dir()) === before)
    ok('turn: and takes nothing back from the archive', (await history()).length === entries && !(await history())[0]?.undoOf)
    await page.keyboard.press(KEY.redo); await sleep(400)
    ok('turn: Ctrl+Shift+Z turns it over again', (await dir()) !== before)
    // Then a real edit in the card: the key goes to that edit, and the chart stays as it was turned.
    await page.locator(`.pcard[data-person="${P}"]`).click(); await page.getByRole('tab', { name: 'Сведения', exact: true }).click(); await sleep(500)
    const el = page.locator('#f-birth-place'); await el.click(); await el.pressSequentially('Потом', { delay: 25 }); await page.keyboard.press('Tab')
    await until(async () => (await me(P)).birthPlace === 'Потом')
    await blur(page); await page.keyboard.press(KEY.undo)
    ok('turn: after an edit the key takes the edit back, not the turn', await until(async () => !(await me(P)).birthPlace) && (await dir()) !== before) }

  // 9. A stack: three changes in a row, each Ctrl+Z takes back one (never two), Ctrl+Shift+Z brings them back in the other order.
  { const { P } = await make('стопка'); await ready(page, P); await tab(page, 'Сведения')
    const type = async (sel, text) => { const el = page.locator(sel); await el.click(); await el.pressSequentially(text, { delay: 20 }); await page.keyboard.press('Tab') }
    await type('#f-birth-place', 'Один'); await until(async () => (await me(P)).birthPlace === 'Один')
    await type('#f-death-place', 'Два'); await until(async () => (await me(P)).deathPlace === 'Два')
    await type('#f-death-date', '1999'); await until(async () => (await me(P)).deathDate === '1999')
    const state = async () => { const p = await me(P); return [p.birthPlace ? 1 : 0, p.deathPlace ? 1 : 0, p.deathDate ? 1 : 0].join('') }
    ok('stack: three changes are in', (await state()) === '111', await state())
    for (const want of ['110', '100', '000']) { await blur(page); await page.keyboard.press(KEY.undo); ok(`stack: Ctrl+Z takes back one change, leaving ${want}`, await until(async () => (await state()) === want), await state()); await sleep(300) }
    for (const want of ['100', '110']) { await blur(page); await page.keyboard.press(KEY.redo); ok(`stack: Ctrl+Shift+Z brings back one, leaving ${want}`, await until(async () => (await state()) === want), await state()); await sleep(300) } }

  // 10. The key in a field: one only stepped into leaves the key to the app; one typed in keeps it for the browser's own undo of the typing.
  { const { P } = await make('поле-ключ'); await ready(page, P); await tab(page, 'Сведения')
    const el = page.locator('#f-birth-place'); await el.click(); await el.pressSequentially('Сначала', { delay: 20 }); await page.keyboard.press('Tab')
    ok('field key: the first edit is saved', await until(async () => (await me(P)).birthPlace === 'Сначала'))
    await page.locator('#f-death-place').click(); await sleep(200)
    await page.keyboard.press(KEY.undo)
    ok('field key: Ctrl+Z in a field nothing was typed in takes back the last change of the archive', await until(async () => !(await me(P)).birthPlace))
    const other = page.locator('#f-death-place'); await other.click(); await other.pressSequentially('Потом', { delay: 20 })
    const undos = async () => (await history()).filter((h) => h.undoOf).length
    const had = await undos()
    await page.keyboard.press(KEY.undo); await sleep(600)
    ok('field key: Ctrl+Z in a field that was typed in is the browser\'s own: the archive is not undone under the typing', !!(await me(P)) && (await undos()) === had) }

  ok('no page errors', errors.length === 0, errors.join(' | '))
  await shot(page, 'undo-final')
  await ctx.close()
}
await br.close()
finish()
