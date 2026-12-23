// The plus and the drag handle at the left of a block are centred on the block's first line, for every kind of block: the
// body text, the three headings (their lines are taller), lists, a quote, code, a picture, a table, a page link. The pointer can
// travel from the text to the buttons without them vanishing; each button is a comfortable target.
import { browser, finish, ok, open, O, COOKIE, shot, sleep } from './lib.mjs'

const api = async (path, json, method) => {
  const r = await fetch(`${O}/api/v1/${path}`, { method: method ?? (json ? 'POST' : 'GET'), headers: { cookie: COOKIE, origin: O, 'content-type': 'application/json' }, body: json ? JSON.stringify(json) : undefined })
  if (!r.ok) throw new Error(`${path} answered ${r.status}: ${await r.text()}`)
  return r.json()
}
const id = (await api('persons', { person: { givenName: 'Aligned', surname: 'Sidemenu', sex: 'M', living: false, birthDate: '1890' } })).id
const main = await api('pages', { personId: id, title: 'Aligned' })
const kid = await api('pages', { personId: id, title: 'Kid page' })
const t = (text) => [{ type: 'text', text, styles: {} }]
const cell = (text) => ({ type: 'tableCell', content: t(text), props: {} })
const KINDS = [
  ['paragraph', { type: 'paragraph', content: t('Plain paragraph words') }],
  ['h1', { type: 'heading', props: { level: 1 }, content: t('Heading one words') }],
  ['h2', { type: 'heading', props: { level: 2 }, content: t('Heading two words') }],
  ['h3', { type: 'heading', props: { level: 3 }, content: t('Heading three words') }],
  ['bullet', { type: 'bulletListItem', content: t('Bullet item words') }],
  ['numbered', { type: 'numberedListItem', content: t('Numbered item words') }],
  ['check', { type: 'checkListItem', content: t('Check item words') }],
  ['quote', { type: 'quote', content: t('Quote words here') }],
  ['code', { type: 'codeBlock', props: { language: 'text' }, content: t('code words here') }],
  ['table', { type: 'table', content: { type: 'tableContent', rows: [{ cells: [cell('Year'), cell('Place')] }, { cells: [cell('1890'), cell('Village')] }] } }],
  ['image', { type: 'image', props: { url: '/icon.svg', name: 'dot.svg', caption: '', showPreview: true, previewWidth: 200 } }],
  ['pageLink', { type: 'pageLink', props: { pageId: kid.id } }],
]
const filler = { type: 'paragraph', content: t('Filler below') }
await api(`pages/${main.id}`, { content: [...KINDS.map(([, b]) => b), filler] }, 'PATCH')

/** The middle of the first line of text of a block, measured from the glyphs; for a picture or a page link, its own box. */
const measure = (page, index, kind) => page.evaluate(([i, k]) => {
  const outer = document.querySelectorAll('aside.panel .bn-editor .bn-block-outer')[i]
  const content = outer.querySelector('.bn-block-content')
  const text = content.querySelector('.bn-inline-content')
  let line = null
  if (text) {
    const walker = document.createTreeWalker(text, NodeFilter.SHOW_TEXT)
    const node = walker.nextNode()
    if (node) {
      const r = document.createRange(); r.selectNodeContents(node)
      const rect = r.getClientRects()[0]
      line = rect.top + rect.height / 2
    }
  }
  const box = content.getBoundingClientRect()
  return { line, top: box.top, height: box.height, kind: k }
}, [index, kind])

const br = await browser()
// Narrower than this the handle gives way to the bar over the keyboard (phone-card.mjs).
for (const [name, size] of [['914', { width: 914, height: 1000 }], ['660', { width: 660, height: 1000 }]]) {
  const { page, errors } = await open(br, size)
  const panel = page.locator('aside.panel')
  await page.goto(`${O}/?p=${id}`)
  await panel.getByRole('tab', { name: /^(Biography|Биография)$/ }).click({ timeout: 60000 })
  await sleep(1200)
  const tree = panel.getByRole('tree')
  if (await tree.count() && !(await tree.isVisible())) await panel.getByRole('button', { name: 'All pages', exact: true }).click()
  await panel.locator('[role=treeitem]', { hasText: 'Aligned' }).first().click().catch(() => {})
  await panel.locator('.bn-editor').first().waitFor({ timeout: 20000 })
  await sleep(1000)
  // Wait for the picture to have its size.
  await page.waitForFunction(() => [...document.querySelectorAll('aside.panel .bn-editor img')].every((i) => i.complete), null, { timeout: 8000 }).catch(() => {})
  for (const [i, [kind]] of KINDS.entries()) {
    const outer = panel.locator('.bn-editor .bn-block-outer').nth(i)
    await outer.scrollIntoViewIfNeeded()
    const content = outer.locator('.bn-block-content').first()
    const box = await content.boundingBox()
    await page.mouse.move(box.x + Math.min(40, box.width / 2), box.y + Math.min(box.height / 2, 14), { steps: 4 })
    await sleep(500)
    const buttons = page.locator('.bn-side-menu button')
    if (!(await buttons.count())) { ok(`${name} ${kind}: the side menu shows`, false); continue }
    const m = await measure(page, i, kind)
    const rects = await buttons.evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { cy: r.top + r.height / 2, w: r.width, h: r.height, left: r.left, right: r.right } }))
    const want = m.line ?? (m.height <= 56 ? m.top + m.height / 2 : m.top + 14)
    for (const [b, r] of rects.entries()) {
      const label = b === 0 ? 'plus' : 'handle'
      const off = m.line === null && m.height > 56 ? (r.cy - m.top >= 0 && r.cy - m.top <= 40 ? 0 : 99) : Math.abs(r.cy - want)
      ok(`${name} ${kind}: the ${label} is centred on the first line`, off <= 3, `centre ${r.cy.toFixed(1)}, wanted ${want.toFixed(1)}`)
    }
    const coarse = size.width <= 640
    ok(`${name} ${kind}: both buttons are at least ${coarse ? 44 : 24} px`, rects.length === 2 && rects.every((r) => r.w >= (coarse ? 43.5 : 23.5) && r.h >= (coarse ? 43.5 : 23.5)), JSON.stringify(rects.map((r) => [r.w, r.h])))
    if (['h1', 'paragraph', 'table', 'image'].includes(kind)) await shot(page, `editor-side-${kind}-${name}`)
    // From the text to the handle without the menu going away or jumping.
    if (!coarse && ['paragraph', 'h1', 'quote'].includes(kind)) {
      const start = { x: box.x + 30, y: m.line ?? box.y + 10 }
      const end = { x: (rects[1].left + rects[1].right) / 2, y: rects[1].cy }
      let stable = true, ys = []
      for (let s = 1; s <= 12; s++) {
        await page.mouse.move(start.x + ((end.x - start.x) * s) / 12, start.y + ((end.y - start.y) * s) / 12)
        await sleep(40)
        const now = await page.locator('.bn-side-menu button').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)))
        if (now.length !== 2) stable = false
        ys.push(now[0])
      }
      ok(`${name} ${kind}: the menu stays while the pointer travels to it`, stable && new Set(ys).size === 1, ys.join(','))
    }
  }
  ok(`${name}: no errors in the page`, errors.length === 0, errors.slice(0, 2).join(' | '))
  await page.context().close()
}
await api(`persons/${id}`, null, 'DELETE').catch(() => {})
await br.close()
finish()
