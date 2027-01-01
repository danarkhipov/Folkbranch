// Pages made by an older client carry an emoji as their icon. Opened now, the page tree, the path, the title row and the picker
// show Lucide icons (SVG) and no emoji at all anywhere in the card; the icon picker finds icons by word and stores the new form.
import { showPageList, browser, finish, ok, open, O, COOKIE, shot, sleep } from './lib.mjs'

const api = async (path, json, method) => {
  const r = await fetch(`${O}/api/v1/${path}`, { method: method ?? (json ? 'POST' : 'GET'), headers: { cookie: COOKIE, origin: O, 'content-type': 'application/json' }, body: json ? JSON.stringify(json) : undefined })
  if (!r.ok) throw new Error(`${path} answered ${r.status}: ${await r.text()}`)
  return r.json()
}
const EMOJI = /\p{Extended_Pictographic}/u
const id = (await api('persons', { person: { givenName: 'Iconcheck', surname: 'Oldpages', sex: 'M', living: false, birthDate: '1890' } })).id
// Exactly what the clients of 1.8 sent.
const bio = await api('pages', { personId: id, title: 'Biography', icon: '🧵', markdown: 'Born in a village by the river.' })
const medals = await api('pages', { personId: id, title: 'Medals and orders', icon: '🎖️', markdown: 'Awarded in 1944.' })
await api('pages', { personId: id, title: 'Awards in the field', parentPageId: medals.id, icon: '🦄' })
await api('pages', { personId: id, title: 'Letters', icon: '✉️' })
await api('pages', { personId: id, title: 'Family', icon: '👨‍👩‍👧' })
await api('pages', { personId: id, title: 'No icon at all' })
ok('the API answers with Lucide icons, never an emoji', (await api(`persons/${id}/pages`)).every((p) => p.icon === '' || /^lucide:[a-z0-9-]+$/.test(p.icon)))

const br = await browser()
const { page, errors } = await open(br, { width: 914, height: 900 })
const panel = page.locator('aside.panel')
await page.goto(`${O}/?p=${id}`)
await panel.getByRole('tab', { name: /^(Biography|Биография)$/ }).click({ timeout: 60000 })
await sleep(1200)
const tree = panel.getByRole('tree', { name: 'Pages' })
await panel.locator('[data-page-contents], [data-all-pages]').or(tree).first().waitFor({ timeout: 20000 })
if (!(await tree.isVisible())) { await showPageList(page); await sleep(600) }
await tree.waitFor({ timeout: 20000 })
const rows = tree.locator('[role=treeitem]')
ok('the tree lists six pages', (await rows.count()) === 6, String(await rows.count()))
ok('every row has an SVG icon', await rows.evaluateAll((els) => els.every((el) => el.querySelector('svg[data-icon]'))))
const names = await rows.evaluateAll((els) => els.map((el) => el.querySelector('[data-icon]')?.getAttribute('data-icon')))
ok('each page has the icon its emoji stood for', JSON.stringify(names) === JSON.stringify(['spool', 'medal', 'file-text', 'mail', 'users', 'file-text']), names.join(','))
ok('the tree shows no emoji text', !EMOJI.test(await tree.innerText()))
ok('the whole card shows no emoji text', !EMOJI.test(await panel.innerText()))
await shot(page, 'page-icons-tree-914')

// The picker.
await rows.first().locator('button[aria-label="Page icon"]').click()
const grid = page.getByRole('radiogroup', { name: 'Icon' })
await grid.waitFor({ timeout: 5000 })
const count = await grid.getByRole('radio').count()
ok('the picker offers 150 to 250 icons, all drawn as SVG', count >= 150 && count <= 250 && (await grid.locator('svg').count()) >= count, String(count))
ok('the picker holds no emoji', !EMOJI.test(await grid.innerText()))
ok('the current icon is marked', (await grid.locator('[aria-checked=true]').getAttribute('aria-label')) === 'spool')
await sleep(500)
await shot(page, 'page-icons-picker-914')
await page.getByRole('searchbox', { name: 'Find an icon' }).fill('medal')
await sleep(500)
ok('a search narrows the grid and finds the medal', (await grid.getByRole('radio', { name: 'medal' }).count()) === 1 && (await grid.getByRole('radio').count()) < count)
await page.getByRole('searchbox', { name: 'Find an icon' }).fill('медал')
await sleep(500)
ok('a Russian word finds it too', (await grid.getByRole('radio', { name: 'medal' }).count()) === 1)
await grid.getByRole('radio', { name: 'medal' }).click()
await sleep(1200)
const after = (await api(`persons/${id}/pages`)).find((p) => p.id === bio.id)
ok('the choice is saved in the new form', after.icon === 'lucide:medal', after.icon)
ok('and the row shows it', (await rows.first().locator('[data-icon]').first().getAttribute('data-icon')) === 'medal')

await rows.first().locator('button[aria-label="Page icon"]').click()
await page.getByRole('button', { name: 'Reset · Icon' }).click()
await sleep(1200)
const cleared = (await api(`persons/${id}/pages`)).find((p) => p.id === bio.id)
ok('reset removes the custom icon from the saved page and its row', cleared.icon === '' && await rows.first().locator('[data-icon="medal"]').count() === 0)

// An open page: the path and the title row.
await rows.first().click()
await sleep(1500)
ok('the open page shows no emoji', !EMOJI.test(await panel.innerText()))
const crumbs = panel.getByRole('navigation', { name: 'Where this page is' })
if (await crumbs.count()) ok('the path has no emoji', !EMOJI.test(await crumbs.innerText()))
await shot(page, 'page-icons-page-914')

ok('no errors in the page', errors.length === 0, errors.join(' | '))
await api(`persons/${id}`, null, 'DELETE').catch(() => {})
await br.close()
finish()
