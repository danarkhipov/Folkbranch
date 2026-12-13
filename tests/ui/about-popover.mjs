// The logo in the main bar opens the About card, and the card is minimal: the name and version, a "Check for updates"
// button that asks the website only when pressed (answers mocked here: latest, newer, failed, offline), and four links to
// pages of the website that open in a new tab safely. Escape and a tap outside close it and give the focus back to the logo;
// it stays inside the window from a phone at 320 px to a laptop. On a phone the logo is one of the bar's equal items.
import { readFileSync } from 'node:fs'
import { browser, finish, ok, open, shot, SIZES, sleep } from './lib.mjs'

const pkg = JSON.parse(readFileSync('package.json', 'utf8'))
const home = pkg.homepage.replace(/\/$/, '')
const br = await browser()
const VERSION_URL = 'https://folkbranch.com/version.json'

const widths = { 'phone-320': { width: 320, height: 640 }, 'phone-390': SIZES['phone-390'], 'tablet-914': { width: 914, height: 992 }, 'desktop-1440': SIZES['desktop-1440'] }
for (const [name, size] of Object.entries(widths)) {
  const { page, ctx } = await open(br, size)
  const asked = []
  let reply = { status: 200, body: JSON.stringify({ version: pkg.version, released: '2026-12-01', notes: `${home}/changelog/` }) }
  await page.route(VERSION_URL, (route) => {
    asked.push({ method: route.request().method(), headers: route.request().headers() })
    if (reply.abort) return route.abort('failed')
    return route.fulfill({ status: reply.status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: reply.body })
  })
  await page.goto(process.env.FG_URL + '/')
  await page.locator('.pcard').first().waitFor({ timeout: 60000 })
  await sleep(800)
  ok(`${name}: nothing was asked of the website before the button was pressed`, asked.length === 0)
  const logo = page.locator('nav.main-bar').getByRole('button', { name: 'About Folkbranch' })
  ok(`${name}: the logo is a button with a name`, (await logo.count()) === 1 && (await logo.getAttribute('aria-expanded')) === 'false')
  if (size.width <= 640) {
    // A phone can report the full bar width after rotating. Labels must still stay hidden.
    const labels = await page.locator('nav.main-bar').evaluate(nav => {
      const mode = nav.className
      nav.classList.remove('compact', 'no-name')
      const items = [...nav.querySelectorAll('.nav-label')]
      const hidden = items.length > 0 && items.every(item => item.getClientRects().length === 0)
      nav.className = mode
      return hidden
    })
    ok(`${name}: phones keep icon-only navigation even in full mode`, labels)
    // One row of equal items: the logo is the same size as its neighbours, and nothing is stretched.
    const boxes = await page.locator('nav.main-bar').evaluate((nav) => [...nav.querySelectorAll(':scope button:not(.show-bars), :scope .bar-rest button')].filter((b) => b.getBoundingClientRect().width > 0 && getComputedStyle(b).display !== 'none').map((b) => { const r = b.getBoundingClientRect(); return { l: b.getAttribute('aria-label'), x: r.x, w: r.width, h: r.height } }))
    const widthsSet = boxes.map((b) => Math.round(b.w))
    ok(`${name}: the bar's items are equal in width and 44 px tall, the logo first`, boxes.length >= 3 && boxes[0].l === 'About Folkbranch' && Math.max(...widthsSet) - Math.min(...widthsSet) <= 1 && boxes.every((b) => b.h >= 43 && b.h <= 45), JSON.stringify(boxes))
    // The save status is a slot of the row too (not a button): the items, status included, have equal widths and no gaps.
    const slots = await page.locator('nav.main-bar').evaluate((nav) => [...nav.querySelectorAll(':scope button:not(.show-bars), :scope .bar-rest button, :scope .sync-slot:has(.sync-ind)')].filter((b) => b.getBoundingClientRect().width > 0 && getComputedStyle(b).display !== 'none').map((b) => { const r = b.getBoundingClientRect(); return { x: r.x, w: r.width } }).sort((a, b) => a.x - b.x))
    const gaps = slots.slice(1).map((b, i) => Math.round(b.x - (slots[i].x + slots[i].w)))
    ok(`${name}: with even spacing`, Math.max(...gaps) - Math.min(...gaps) <= 1 && Math.max(...slots.map((b) => Math.round(b.w))) - Math.min(...slots.map((b) => Math.round(b.w))) <= 1, JSON.stringify({ gaps, widths: slots.map((b) => Math.round(b.w)) }))
  }
  await shot(page, `about-bar-${name}`)
  await logo.click()
  const card = page.locator('.about-popover')
  await card.waitFor({ timeout: 10000 })
  await sleep(300)
  ok(`${name}: it is expanded now`, (await logo.getAttribute('aria-expanded')) === 'true')
  ok(`${name}: the version is the one in package.json`, (await card.locator('[data-about-version]').innerText()).includes(pkg.version), await card.locator('[data-about-version]').innerText())
  const links = await card.locator('a').evaluateAll((as) => as.map((a) => ({ href: a.href, text: a.textContent.trim(), target: a.target, rel: a.rel })))
  ok(`${name}: four links to the website, each in a new tab with rel noopener noreferrer`,
    links.length === 4 && links.every((l) => l.target === '_blank' && /noopener/.test(l.rel) && /noreferrer/.test(l.rel))
    && links[0].href === `${home}/changelog/` && links[1].href === `${home}/install/` && links[2].href === `${home}/privacy/` && links[3].href === `${home}/`, JSON.stringify(links))
  const text = await card.innerText()
  ok(`${name}: nothing else: no licence, no commit, no repository, no copy button, no changelog list`, !/MIT|AGPL|License|GitHub|Copy version|Build|Browser|See everything|Unreleased/i.test(text) && (await card.locator('li').count()) === 0, text.replace(/\n/g, ' | '))
  const b = await card.boundingBox()
  ok(`${name}: the card is inside the window`, b.x >= 0 && b.y >= 0 && b.x + b.width <= size.width && b.y + b.height <= size.height, JSON.stringify(b))
  const status = card.locator('[data-about-update]')
  const button = card.getByRole('button', { name: 'Check for updates' })
  ok(`${name}: the "Check for updates" button is there, with no result yet`, (await button.count()) === 1 && (await status.innerText()) === '')

  // The same version on the site: the latest.
  await button.click()
  await status.getByText('You have the latest version').waitFor({ timeout: 10000 })
  ok(`${name}: the site has the same version: "You have the latest version"`, true)
  ok(`${name}: the request was a plain GET with no cookie and no referrer`, asked.length === 1 && asked[0].method === 'GET' && !asked[0].headers.cookie && !asked[0].headers.referer, JSON.stringify(asked[0]))
  if (name === 'desktop-1440' || name === 'phone-390') await shot(page, `about-popover-${name}`)

  // A newer one: the version and a link to what is new on that version.
  reply = { status: 200, body: JSON.stringify({ version: '99.10.0', released: '2099-01-01' }) }
  await button.click()
  await status.getByText('Version 99.10.0 is available').waitFor({ timeout: 10000 })
  const newer = status.getByRole('link', { name: "See what's new" })
  ok(`${name}: a newer version is named, with a link to its notes in a new tab`, (await newer.getAttribute('href')) === `${home}/changelog/#v99-10-0` && (await newer.getAttribute('target')) === '_blank' && /noopener/.test(await newer.getAttribute('rel')))
  // An older one on the site (this build is ahead): still up to date.
  reply = { status: 200, body: JSON.stringify({ version: '0.0.1' }) }
  await button.click()
  await status.getByText('You have the latest version').waitFor({ timeout: 10000 })
  // Failures: an error status, a page that is not a version, a refused connection.
  for (const [what, r] of [['an error status', { status: 500, body: '{}' }], ['a malformed version', { status: 200, body: '{"version":"soon"}' }], ['a refused connection', { abort: true }]]) {
    reply = r
    await button.click()
    await status.getByText("Couldn't check: try again later").waitFor({ timeout: 10000 })
    ok(`${name}: ${what}: a calm line, no error screen`, (await status.getByRole('link').count()) === 0)
  }
  // Offline: the browser says so, and the website is not asked at all.
  reply = { status: 200, body: JSON.stringify({ version: pkg.version }) }
  const before = asked.length
  await ctx.setOffline(true)
  await page.evaluate(() => window.dispatchEvent(new Event('offline')))
  await button.click()
  await status.getByText('Offline').waitFor({ timeout: 10000 })
  ok(`${name}: offline: "Offline" and no request`, asked.length === before)
  await ctx.setOffline(false)

  await page.keyboard.press('Escape')
  await sleep(300)
  ok(`${name}: Escape closes it and the logo has the focus`, (await card.count()) === 0 && (await page.evaluate(() => document.activeElement?.getAttribute('aria-label'))) === 'About Folkbranch')
  await logo.click()
  await card.waitFor()
  ok(`${name}: opened again, the last result is gone`, (await card.locator('[data-about-update]').innerText()) === '')
  const cb = await card.boundingBox()
  await page.mouse.click(size.width / 2, cb.y > 120 ? 40 : size.height - 20)
  await sleep(300)
  ok(`${name}: a tap outside closes it`, (await card.count()) === 0)
  await ctx.close()
}

// Where the check is switched off (an air-gapped install, the demo) the button is not there at all: the page's meta says so.
{
  const { page, ctx } = await open(br, SIZES['desktop-1440'])
  await page.route(process.env.FG_URL + '/', async (route) => {
    const res = await route.fetch()
    await route.fulfill({ response: res, body: (await res.text()).replace(/(<meta name="folkbranch-update-url" content=")[^"]*(")/, '$1$2') })
  })
  await page.goto(process.env.FG_URL + '/')
  await page.locator('.pcard').first().waitFor({ timeout: 60000 })
  await page.locator('nav.main-bar').getByRole('button', { name: 'About Folkbranch' }).click()
  await page.locator('.about-popover').waitFor()
  ok('with no update address the button is not shown, the links still are', (await page.getByRole('button', { name: 'Check for updates' }).count()) === 0 && (await page.locator('.about-popover a').count()) === 4)
  await ctx.close()
}
await br.close()
finish()
