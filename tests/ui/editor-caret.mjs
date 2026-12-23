// The caret in a page's text answers the keyboard after a click: End and Home go to the end and the start of the line,
// the arrows step on from there, also into the next and the previous paragraph. The app's shell once held the page's
// bounce in a way that made Chrome on a Mac swallow End and Home (app/globals.css, `html[data-app]`): a press in the middle
// of a short paragraph then left the caret there, and Enter split the line. A desktop with a mouse, at two widths.
import { browser, finish, ok, open, O, COOKIE, shot, sleep } from './lib.mjs'

const api = async (path, json, method) => {
  const r = await fetch(`${O}/api/v1/${path}`, { method: method ?? (json ? 'POST' : 'GET'), headers: { cookie: COOKIE, origin: O, 'content-type': 'application/json' }, body: json ? JSON.stringify(json) : undefined })
  if (!r.ok) throw new Error(`${path} answered ${r.status}: ${await r.text()}`)
  return r.json()
}
const t = (text) => [{ type: 'text', text, styles: {} }]
const SHORT = 'Middle paragraph.'
// Wraps over several lines in the card.
const LONG = 'The long paragraph goes on and on about the mill by the river, the orchard behind it, the winter the ice carried the bridge away and the spring in which it was built again, a little higher than before.'

const br = await browser()
for (const width of [914, 1440]) {
  const id = (await api('persons', { person: { givenName: 'Caret', surname: `Check${width}`, sex: 'M', living: false, birthDate: '1890' } })).id
  await api('pages', { personId: id, title: 'Biography', content: ['First paragraph.', SHORT, LONG].map((x) => ({ type: 'paragraph', content: t(x) })) })
  const { page, errors } = await open(br, { width, height: 900 })
  const panel = page.locator('aside.panel')
  await page.goto(`${O}/?p=${id}`)
  await panel.getByRole('tab', { name: /^Biography$/ }).click({ timeout: 60000 })
  const short = panel.locator('.bn-editor p', { hasText: SHORT })
  await short.waitFor({ timeout: 30000 })
  await sleep(1500)

  /** Where the caret is: the paragraph's first word, the offset in it, and how far down the line it stands on is. */
  const caret = () => page.evaluate(() => {
    const s = getSelection()
    const p = (s.anchorNode.nodeType === 1 ? s.anchorNode : s.anchorNode.parentElement).closest('p')
    const r = document.createRange(); r.setStart(s.anchorNode, s.anchorOffset); r.collapse(true)
    return { p: p?.textContent.split(' ')[0], at: s.anchorOffset, top: Math.round(r.getBoundingClientRect().top) }
  })
  const press = async (key) => { await page.keyboard.press(key); await sleep(150); return caret() }
  const is = (label, got, p, at) => ok(`${width}: ${label}`, got.p === p && got.at === at, `at ${got.p} ${got.at}, expected ${p} ${at}`)

  // A short line: the click lands in the middle of the words.
  await short.click()
  await sleep(600)
  const clicked = await caret()
  ok(`${width}: a click in a paragraph puts the caret inside its words`, clicked.p === 'Middle' && clicked.at > 0 && clicked.at < SHORT.length, JSON.stringify(clicked))
  is('End goes to the end of the line', await press('End'), 'Middle', SHORT.length)
  is('ArrowLeft steps back from the end', await press('ArrowLeft'), 'Middle', SHORT.length - 1)
  is('Home goes to the start of the line', await press('Home'), 'Middle', 0)
  is('ArrowRight steps on from the start', await press('ArrowRight'), 'Middle', 1)
  await press('Home')
  is('ArrowLeft at the start goes to the end of the paragraph before', await press('ArrowLeft'), 'First', 'First paragraph.'.length)
  is('ArrowRight at the end goes back to the start of the next', await press('ArrowRight'), 'Middle', 0)

  // A wrapped paragraph: End and Home stay on the line that was pressed.
  const long = panel.locator('.bn-editor p', { hasText: 'The long paragraph' })
  const box = await long.boundingBox()
  await long.click({ position: { x: 60, y: 8 } })
  await sleep(600)
  const first = await caret()
  const end = await press('End')
  ok(`${width}: in a wrapped paragraph End goes to the end of the first line`, box.height > 40 && end.p === 'The' && end.at > first.at && end.at < LONG.length && Math.abs(end.top - first.top) < 4, JSON.stringify({ first, end, height: box.height }))
  is('Home from there goes to the start of that line', await press('Home'), 'The', 0)
  // Measured from the middle of a line: at the very start of a wrapped line the browser reports the line above.
  for (let i = 0; i < 4; i++) await press('ArrowRight')
  const down = await press('ArrowDown')
  ok(`${width}: ArrowDown goes to the next line of the same paragraph`, down.p === 'The' && down.at > end.at && down.top > first.top + 10, JSON.stringify(down))
  const downEnd = await press('End')
  ok(`${width}: End on a later line stays on it`, downEnd.p === 'The' && downEnd.at > down.at && downEnd.at < LONG.length && Math.abs(downEnd.top - down.top) < 4, JSON.stringify(downEnd))
  const downHome = await press('Home')
  const stepped = await press('ArrowRight')
  ok(`${width}: Home on a later line goes to its start`, downHome.at >= end.at && downHome.at < down.at && stepped.at === downHome.at + 1 && Math.abs(stepped.top - down.top) < 4, JSON.stringify({ downHome, stepped }))

  // What the keys are for: End, then Enter, opens a new line after the paragraph and leaves its words whole.
  await short.click()
  await sleep(600)
  await press('End')
  await press('Enter')
  await page.keyboard.type('Added after.')
  await sleep(300)
  const lines = await panel.locator('.bn-editor p').allTextContents()
  ok(`${width}: End and Enter keep the paragraph whole`, lines[1] === SHORT && lines[2] === 'Added after.', JSON.stringify(lines.slice(0, 3)))
  await shot(page, `editor-caret-${width}`)
  ok(`${width}: no errors in the page`, errors.length === 0, errors.join(' | '))
  await page.context().close()
  await api(`persons/${id}`, null, 'DELETE').catch(() => {})
}
await br.close()
finish()
