// The one list for choosing a person (components/person-picker.tsx), in the print window: by keyboard and by finger, with a
// search that finds by name and year, says when there is nobody, scrolls inside a window, and names itself for a reader.
import { browser, finish, ok, open, O, sleep } from './lib.mjs'
import { NEW_PRINT } from '../../lib/release-flags.ts'
import { choose, dialog, segment } from './print-window.mjs'

const br = await browser()
for (const [name, size] of [['1440', { width: 1440, height: 900 }], ['390', { width: 390, height: 844 }]]) {
  const phone = size.width < 640
  const { page, ctx, errors } = await open(br, size, { lang: 'en' })
  await page.goto(O); await page.locator('.pcard').first().waitFor({ timeout: 60000 }); await sleep(1200)
  const launch = page.getByRole('button', { name: 'Print or picture' }).first()
  if (!(await launch.isVisible())) await page.getByRole('button', { name: 'More', exact: true }).click()
  await launch.click()
  await dialog(page).waitFor()
  if (NEW_PRINT) await segment(page, 'What to include', "A person's branch")
  else await choose(page, 'What to include', "A person's ancestors")
  await dialog(page).getByRole('combobox', { name: 'Whose branch', exact: true }).waitFor()
  // While the list is open the window behind it is hidden from readers of the page, so the button is found in the page itself.
  const window_ = page.locator('[data-print=dialog]')
  const picker = window_.locator(NEW_PRINT ? '[data-person-picker]' : '[aria-label="Whose branch"][role=combobox]')
  const search = page.getByPlaceholder(NEW_PRINT ? 'Search by name…' : 'Search', { exact: true })
  const options = page.getByRole('listbox').getByRole('option')
  ok(`${name}: the picker is a closed combobox with a name and years`, await picker.getAttribute('aria-expanded') === 'false' && await picker.locator('.portrait').count() === (NEW_PRINT ? 1 : 0) && /\d{4}/.test(await picker.innerText()), await picker.innerText())

  if (phone) await picker.tap()
  else { await picker.focus(); await page.keyboard.press('Enter') }
  await search.waitFor()
  ok(`${name}: it opens its list, with a dated person on the first line`, await picker.getAttribute('aria-expanded') === 'true' && await options.count() > 20 && (NEW_PRINT ? await options.first().locator('.portrait').count() === 1 : /\d{4}/.test(await options.first().innerText())))
  const typing = await search.evaluate((el) => el === document.activeElement)
  ok(`${name}: ${phone ? 'under a finger the keyboard does not jump up over the list' : 'by keyboard the search box has the focus'}`, typing === !phone)

  // The list takes the wheel although it stands over a modal window.
  const list = page.locator('[cmdk-list]')
  if (!phone) {
    const box = await list.boundingBox()
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.wheel(0, 600); await sleep(300)
    ok(`${name}: the list scrolls`, await list.evaluate((el) => el.scrollTop > 0))
  }

  await search.fill('no such person 1234')
  await sleep(200)
  ok(`${name}: nobody is said, and no line is offered`, await options.count() === 0 && await page.getByText(NEW_PRINT ? 'Nobody found' : 'Nothing found', { exact: false }).isVisible())

  const first = (await (async () => { await search.fill(''); await sleep(200); return options.nth(3).innerText() })()).split(NEW_PRINT ? '\n' : ',')[0].trim()
  const [given, surname] = first.split(' ')
  await search.fill(`${surname} ${given}`)
  await sleep(200)
  ok(`${name}: words in any order find the person`, (await options.first().innerText()).includes(first), first)
  if (phone) await options.first().tap()
  else await page.keyboard.press('Enter')
  await sleep(500)
  const cards = await window_.locator('[data-print=chart] rect').count()
  ok(`${name}: the choice is on the button, the list is gone and the branch count matches the preview`, (await picker.innerText()).includes(first) && await picker.getAttribute('aria-expanded') === 'false' && (NEW_PRINT ? (await window_.locator('[data-print=included]').innerText()).includes(first) : cards > 0 && await window_.getByText(`${cards} people`, { exact: true }).isVisible()))
  if (!phone) {
    ok(`${name}: the focus is back on the button`, await picker.evaluate((el) => el === document.activeElement))
    await page.keyboard.press('Enter'); await search.waitFor()
    await page.keyboard.press('Escape'); await sleep(300)
    ok(`${name}: Escape closes the list and leaves the window`, await picker.getAttribute('aria-expanded') === 'false' && await window_.isVisible())
  }
  ok(`${name}: no page errors`, errors.length === 0, errors.join(' | '))
  await ctx.close()
}
await br.close()
finish()
