// The notice never lies over an open panel: with a person's card open at 914 and 1280 px it stands in the free gap
// beside it, above the bottom bar, and a long message wraps in a narrow box (at most 26rem) instead of one long line.
import { browser, finish, ok, open, O, COOKIE, shot, sleep } from './lib.mjs'

const graph = await (await fetch(`${O}/api/v1/graph`, { headers: { cookie: COOKIE, origin: O } })).json()
const id = graph.persons[0].id
const LONG = 'The chart could not be saved because the connection to the server dropped while the change was being sent, so the edit is waiting for the connection to come back'
const br = await browser()
for (const width of [914, 1280]) {
  const { page, ctx, errors } = await open(br, { width, height: 900 }, { lang: 'en' })
  await page.goto(`${O}/?p=${id}`)
  await page.locator('aside.panel').first().waitFor({ timeout: 30000 })
  await page.waitForFunction(() => !!window.folkbranchToast)
  await sleep(800)
  await page.evaluate((text) => window.folkbranchToast.show({ text, variant: 'undo', actions: [{ label: 'Undo', run() {} }], duration: null }), LONG)
  await page.locator('[data-toast]:not([data-leaving])').first().waitFor()
  await sleep(500)
  const g = await page.evaluate(() => {
    const r = (e) => e.getBoundingClientRect()
    const t = document.querySelector('[data-toast]'), c = r(t), text = r(t.querySelector('.toast-text')), acts = r(t.querySelector('.toast-actions'))
    const panels = [...document.querySelectorAll('aside.panel, aside.side-sheet')].filter((a) => !a.hidden && r(a).width > 40).map(r)
    const hit = panels.some((p) => c.left < p.right && c.right > p.left && c.top < p.bottom && c.bottom > p.top)
    return { hit, panels: panels.length, w: c.width, l: c.left, rt: c.right, textH: text.height, actTop: acts.top, textBottom: text.bottom, role: t.getAttribute('role'), rem: parseFloat(getComputedStyle(document.documentElement).fontSize) }
  })
  ok(`${width}: a card panel is open`, g.panels >= 1)
  ok(`${width}: the notice does not overlap the panel`, !g.hit, JSON.stringify(g))
  ok(`${width}: the long text wraps in a box of at most 26rem`, g.w <= 26 * g.rem + 1 && g.textH > 40, `${g.w}px wide, text ${g.textH}px tall`)
  ok(`${width}: the buttons are on their own row`, g.actTop >= g.textBottom - 1)
  ok(`${width}: it is announced as a status`, g.role === 'status')
  await page.getByRole('button', { name: 'Undo' }).focus()
  await sleep(100)
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => !document.querySelector('[data-toast]:not([data-leaving])'), null, { timeout: 5000 }).then(() => ok(`${width}: Escape closes it`, true), () => ok(`${width}: Escape closes it`, false))
  await shot(page, `toast-placement-${width}`)
  ok(`${width}: no script errors`, errors.length === 0, errors.join(' | '))
  await ctx.close()
}
await br.close()
finish()
