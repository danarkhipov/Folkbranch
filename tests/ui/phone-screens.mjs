// Small phones, upright and sideways: what a person opens stays on the screen and can be read and pressed.
import { browser, finish, ok, O, pressBar, shot, sleep } from './lib.mjs'
import { cookiesFor } from './serve.mjs'
import { api } from './geo.mjs'

const person = (await api('graph')).persons.find((p) => p.givenName === 'Basil')
const br = await browser()
async function open([width, height], query = '', locale = 'en-GB') {
  const ctx = await br.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true, locale })
  await ctx.addCookies(cookiesFor(O, process.env.FG_COOKIE))
  await ctx.addInitScript(() => { try { localStorage.setItem('folkbranch-tour', '1') } catch {} })
  const page = await ctx.newPage()
  await page.goto(`${O}/?${query}`)
  await page.locator('nav.main-bar').waitFor({ timeout: 60000 })
  await page.locator('.pcard').first().waitFor({ state: 'attached', timeout: 60000 })
  if (query.includes('p=')) await page.locator('aside.panel').waitFor({ timeout: 30000 })
  await sleep(1200)
  return { page, ctx }
}
const box = (loc) => loc.evaluate((e) => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, h: r.height, vw: innerWidth, vh: innerHeight } })
const inside = (b) => b.l >= 0 && b.t >= 0 && b.r <= b.vw + 1 && b.b <= b.vh + 1

// The card on a small phone held sideways: the name is seen and the tab has room.
{
  const { page, ctx } = await open([568, 320], `p=${person.id}`)
  const name = await page.locator('aside.panel header textarea').first().evaluate((e) => {
    const r = e.getBoundingClientRect(), h = e.closest('header').getBoundingClientRect()
    return { seen: r.top >= h.top - 1 && r.bottom <= h.bottom + 1, top: r.top, bottom: r.bottom, head: h.bottom }
  })
  ok('568x320 card: the name is in sight', name.seen, JSON.stringify(name))
  const content = await box(page.locator('aside.panel [role=tabpanel][data-state=active]'))
  ok('568x320 card: the tab has at least 56 px', content.h >= 56, `${Math.round(content.h)} px`)
  await shot(page, 'phone-568-card')
  await ctx.close()
}

// A card opened from search on a phone held sideways: the tab keeps a height that can be read and the name can be scrolled back.
for (const size of [[568, 320], [844, 390]]) {
  const { page, ctx } = await open(size)
  await page.locator('nav.main-bar').getByRole('button', { name: 'Search people', exact: true }).click()
  await page.keyboard.type('Basil'); await sleep(600)
  await page.locator('[role=dialog] [cmdk-item]').first().click()
  await page.locator('aside.panel').waitFor(); await sleep(1800)
  const content = await box(page.locator('aside.panel [role=tabpanel][data-state=active]'))
  ok(`${size.join('x')} search: the card's tab has at least 120 px`, content.h >= 120, `${Math.round(content.h)} px`)
  await shot(page, `phone-${size[0]}-search`)
  const back = await page.locator('aside.panel').evaluate((p) => { p.scrollTop = 0; return { style: getComputedStyle(p).overflowY, name: p.querySelector('header textarea').getBoundingClientRect().top - p.getBoundingClientRect().top } })
  ok(`${size.join('x')} search: the card can be scrolled back to the name`, back.style === 'auto' && back.name >= 0, JSON.stringify(back))
  await ctx.close()
}

// The photo window: on a phone held sideways the words are beside the photo, and "Close" stays while they are scrolled.
for (const size of [[320, 568], [667, 375], [568, 320]]) {
  const { page, ctx } = await open(size, `p=${person.id}`)
  await page.locator('aside.panel [role=tab]', { hasText: 'Photos' }).click()
  await page.locator('aside.panel [role=tabpanel][data-state=active] .grid button').first().click()
  const dialog = page.locator('[role=dialog]')
  await dialog.locator('img').first().waitFor(); await sleep(900)
  const seen = await dialog.evaluate((d) => {
    const words = d.querySelector('textarea[aria-label="Caption"]').closest('div.overflow-auto')
    if (!/auto|scroll/.test(getComputedStyle(words).overflowY)) throw new Error('Photo details cannot scroll')
    words.scrollTop = 9999
    const close = d.querySelector('button[aria-label="Close"]'), r = close.getBoundingClientRect()
    return { height: words.clientHeight, close: close.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)) }
  })
  ok(`${size.join('x')} photo: the words have at least 150 px`, seen.height >= 150, `${seen.height} px`)
  ok(`${size.join('x')} photo: "Close" is there after scrolling`, seen.close)
  await shot(page, `phone-${size[0]}-photo`)
  await ctx.close()
}

// The chart's menus behind "More" on a phone held sideways stay on the screen.
for (const size of [[568, 320], [667, 375]]) {
  for (const name of ['Who to show', 'Groups']) {
    const { page, ctx } = await open(size)
    const more = page.locator('nav.main-bar').getByRole('button', { name: 'More', exact: true })
    if (!(await more.isVisible())) { await ctx.close(); continue }
    // On a phone Who to show is a place of the bar; Groups is a row of More. A phone held sideways but wider than 640 px keeps both in More.
    if (name === 'Who to show' && size[0] <= 640) await page.locator('nav.main-bar').getByRole('button', { name, exact: true }).click()
    else { await more.click(); await sleep(500); await page.locator('[data-slot=popover-content]').getByRole('button', { name, exact: true }).click() }
    await sleep(900)
    const b = await box(page.locator('[data-slot=popover-content]').last())
    ok(`${size.join('x')} ${name}: the menu is wholly on the screen`, inside(b), JSON.stringify(b))
    await shot(page, `phone-${size[0]}-${name.replaceAll(' ', '-')}`)
    await ctx.close()
  }
}
// A settings section on the narrowest phone: its title is not broken inside a word, and the way back keeps its name.
{
  const { page, ctx } = await open([320, 568])
  for (const section of ['Users and access', 'Features and tips', 'Genogram']) {
    await page.goto(`${O}/`)
    await page.locator('.pcard').first().waitFor({ state: 'attached', timeout: 60000 })
    await pressBar(page, 'Settings')
    const dialog = page.locator('[role=dialog]')
    await dialog.getByText(section, { exact: true }).first().click(); await sleep(900)
    const broken = await dialog.locator('header h2').evaluate((el) => {
      const node = el.firstChild, out = []
      for (const m of node.textContent.matchAll(/\S+/g)) {
        const range = new Range()
        range.setStart(node, m.index); range.setEnd(node, m.index + m[0].length)
        if (new Set([...range.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.top))).size > 1) out.push(m[0])
      }
      return out
    })
    ok(`320 settings "${section}": no word of the title is broken`, broken.length === 0, broken.join(', '))
    ok(`320 settings "${section}": the way back is still named`, await dialog.getByRole('button', { name: 'Settings', exact: true }).isVisible())
    await shot(page, `phone-320-settings-${section.split(' ')[0]}`)
  }
  await ctx.close()
}
// Long labels in other languages: no settings section is wider than the window on a 320 px phone.
for (const [locale, settings, sections] of [['fr-FR', 'Réglages', ['Mon compte', 'Utilisateurs et accès', 'Données et sauvegardes']], ['de-DE', 'Einstellungen', ['Benutzer und Zugriff', 'Daten und Sicherungen']]]) {
  const { page, ctx } = await open([320, 568], '', locale)
  for (const [i, section] of sections.entries()) {
    await page.goto(`${O}/`)
    await page.locator('.pcard').first().waitFor({ state: 'attached', timeout: 60000 })
    await pressBar(page, settings)
    const dialog = page.locator('[role=dialog]')
    await dialog.getByText(section, { exact: true }).first().click(); await sleep(900)
    const wide = await dialog.evaluate((d) => [...d.querySelectorAll('[data-kit=button]:not([data-variant=bare], [data-variant=link])')].filter((b) => b.getBoundingClientRect().right > d.getBoundingClientRect().right + 1).map((b) => b.textContent))
    ok(`320 ${locale} "${section}": every button is inside the window`, wide.length === 0, wide.join(' | '))
    await shot(page, `phone-320-${locale.slice(0, 2)}-settings-${i}`)
  }
  await ctx.close()
}
await br.close()
finish()
