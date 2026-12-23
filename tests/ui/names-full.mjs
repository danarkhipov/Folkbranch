// A person's name is never cut short with an ellipsis where it sits in a button or a row: a 28-character name at a
// phone's width is wholly visible (nothing wider or taller than its box) in the relationship editor's picker button
// and in the person list of the card. Invented people only.
import { browser, finish, ok, open, O, COOKIE, shot, sleep } from './lib.mjs'

const call = async (path, json, method = 'POST') => {
  const r = await fetch(`${O}/api/v1/${path}`, { method, headers: { cookie: COOKIE, origin: O, 'content-type': 'application/json' }, body: json ? JSON.stringify(json) : undefined })
  if (!r.ok) throw new Error(`${path} answered ${r.status}: ${await r.text()}`)
  return r.json()
}
const person = async (givenName, surname) => (await call('persons', { person: { givenName, surname, sex: 'F', living: false, birthDate: '1950' } })).id
const GIVEN = 'Maximiliana', SURNAME = 'Wolkenstein-Orts'
const NAME = `${GIVEN} ${SURNAME}`
ok('the test name has 28 characters', NAME.length === 28, String(NAME.length))
const a = await person('Anna', 'Namefulltest')
await person(GIVEN, SURNAME)

/** Every element that holds the name inside `root` must show all of it: not wider, not taller than its box, no ellipsis. */
const whole = (loc) => loc.evaluate((root, name) => {
  const hits = [...root.querySelectorAll('*')].filter((e) => !e.children.length && (e.textContent || '').includes(name))
  return hits.map((e) => {
    const css = getComputedStyle(e)
    return { tag: e.tagName, cls: String(e.className).slice(0, 60), wide: e.scrollWidth > e.clientWidth + 1, tall: e.scrollHeight > e.clientHeight + 1, ellipsis: css.textOverflow === 'ellipsis' }
  })
}, NAME)

const br = await browser()
{
  const { page, ctx, errors } = await open(br, { width: 390, height: 844 }, { lang: 'en' })
  await page.goto(`${O}/?p=${a}`)
  await page.locator('.panel').getByRole('tab', { name: 'Genogram' }).click()
  await page.locator('.panel').getByRole('button', { name: 'Add relationship' }).click()
  const editor = page.getByRole('dialog', { name: 'Add relationship' })
  await editor.getByRole('button', { name: 'Choose a person' }).click()
  await page.getByPlaceholder('Search by name…').fill('Wolkenstein')
  await page.getByRole('option', { name: new RegExp(GIVEN) }).first().click()
  await sleep(300)
  const inEditor = await whole(editor)
  ok('editor: the chosen person is shown in its button and the name is whole', inEditor.length > 0 && inEditor.every((h) => !h.wide && !h.tall && !h.ellipsis), JSON.stringify(inEditor))
  await shot(page, 'names-full-editor')
  await editor.getByRole('button', { name: /^Emotional support/ }).click()
  await editor.getByRole('radio').first().waitFor()
  await editor.getByRole('button', { name: 'Add', exact: true }).click()
  await page.locator('.panel .tie-list').waitFor({ timeout: 10000 })
  await sleep(500)
  const inList = await whole(page.locator('.panel .tie-list'))
  ok('card: the relationship list shows the name whole', inList.length > 0 && inList.every((h) => !h.wide && !h.tall && !h.ellipsis), JSON.stringify(inList))
  ok('names: no script errors', errors.length === 0, errors.join(' | '))
  await ctx.close()
}
await br.close()
finish()
