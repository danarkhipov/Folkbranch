// The card's head is one height for everyone, so its tabs stand still from card to card: very different names, a phone, a
// tablet and a laptop, the card as it opens and expanded. The buttons are far enough apart for a finger, a long name is cut
// to two lines and opens whole without moving the tabs, and far zoomed out the chart still shows faces. Invented people.
import { cookiesFor } from './serve.mjs'
import { browser, finish, ok, O, COOKIE, shot, sleep } from './lib.mjs'

const call = async (path, json, method = 'POST') => {
  const r = await fetch(`${O}/api/v1/${path}`, { method, headers: { cookie: COOKIE, origin: O, 'content-type': 'application/json' }, body: json ? JSON.stringify(json) : undefined })
  if (!r.ok) throw new Error(`${path} answered ${r.status}: ${await r.text()}`)
  return r.json()
}
const person = async (key, extra) => ({ key, id: (await call('persons', { person: { givenName: '', surname: '', sex: 'F', living: false, ...extra } })).id })
const people = [
  await person('long', { givenName: 'Anastasia-Maria', patronymic: 'Konstantinovna', surname: 'Zadneprovskaya-Konstantinopolskaya', maidenName: 'Rozhdestvenskaya' }),
  await person('one word', { givenName: 'Li' }),
  await person('maiden', { givenName: 'Olga', surname: 'Orlova', maidenName: 'Petrova' }),
  await person('no maiden', { givenName: 'Alisa', surname: 'Sokolova' }),
  await person('short man', { givenName: 'Leo', surname: 'Orlov', sex: 'M' }),
  await person('a title', { givenName: 'Archpriest John', surname: 'Voskresensky', sex: 'M' }),
  await person('no name', { sex: 'M' }),
  await person('one unbroken', { givenName: 'Konstantinopolskopolitanskij', surname: 'Dostoprimechatelnostnyj', sex: 'M' }),
  await person('markers', { givenName: 'Basil', patronymic: 'Stepanovich', surname: 'Sokolov', sex: 'M', markers: ['patriarch', 'breadwinner', 'emigrant', 'longevity', 'orphan', 'peacemaker', 'caregiver'].map((kind, i) => ({ id: `ch-${i}`, kind })) }),
]

const br = await browser()
const SIZES = [['phone', { width: 390, height: 844 }, true], ['narrow phone', { width: 320, height: 700 }, true], ['tablet', { width: 820, height: 1180 }, true], ['tablet wide', { width: 1180, height: 820 }, true], ['laptop', { width: 1440, height: 900 }, false]]
async function open(size, touch) {
  const ctx = await br.newContext({ viewport: size, hasTouch: touch, isMobile: touch, locale: 'en-GB' })
  await ctx.addCookies(cookiesFor(O, COOKIE))
  await ctx.addInitScript(() => { try { localStorage.setItem('folkbranch-tour', '1'); localStorage.setItem('folkbranch-loader-seen', '1') } catch {} })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)))
  return { page, ctx, errors }
}
const measure = (page) => page.evaluate(() => {
  const card = document.querySelector('aside.panel'), top = card.getBoundingClientRect().top
  const box = (el) => el.getBoundingClientRect()
  const head = box(card.querySelector('.person-card-header')), name = card.querySelector('.pch-name')
  const marker = card.querySelector('.geno-strip')
  const controls = [...card.querySelectorAll('.pch-ctl > button')].map(box).sort((a, b) => a.left - b.left)
  return {
    markerGap: marker ? box(marker).top - box(name.querySelector('.pch-name-box')).bottom : null,
    maidenInHeader: !!card.querySelector('header #f-maiden') || /maiden name/i.test(card.querySelector('.person-card-header').innerText),
    header: Math.round(head.height), tabs: Math.round(box(card.querySelector('.panel-tabs')).top - top),
    nameLines: Math.round(box(name.querySelector('.pch-name-box')).height / parseFloat(getComputedStyle(name).lineHeight)),
    clipped: name.hasAttribute('data-clipped'), title: name.title,
    size: Math.min(...controls.flatMap((c) => [c.width, c.height])),
    // The distance between each two buttons, whether they stand beside or under one another.
    gap: Math.min(...controls.flatMap((a, i) => controls.slice(i + 1).map((b) => Math.max(b.left - a.right, a.left - b.right, b.top - a.bottom, a.top - b.bottom)))),
    inside: controls.every((c) => c.right <= box(card).right && c.left >= box(card).left),
  }
})

for (const [label, size, touch] of SIZES) {
  const { page, ctx, errors } = await open(size, touch)
  for (const expanded of [false, true]) {
    const found = []
    for (const p of people) {
      await page.goto(`${O}/?p=${p.id}`)
      await page.locator('aside.panel .panel-tabs').waitFor({ timeout: 60000 })
      await page.waitForFunction(() => !document.querySelector('.fb-loader-screen'), null, { timeout: 30000 })
      if (expanded) await page.locator('aside.panel .pch-ctl [data-kind=expand]').click()
      await sleep(expanded ? 900 : 400)
      found.push({ key: p.key, ...(await measure(page)) })
    }
    const tag = `${label}${expanded ? ', expanded' : ''}`
    const spread = (field) => Math.max(...found.map((f) => f[field])) - Math.min(...found.map((f) => f[field]))
    const list = (field) => found.map((f) => `${f.key} ${f[field]}`).join(', ')
    ok(`${tag}: the head is one height for every name`, spread('header') <= 1, spread('header') > 1 ? list('header') : `${found[0].header}px`)
    ok(`${tag}: the tabs stand at one height`, spread('tabs') <= 1, spread('tabs') > 1 ? list('tabs') : `${found[0].tabs}px`)
    ok(`${tag}: a name takes two lines at most`, found.every((f) => f.nameLines <= 2), list('nameLines'))
    ok(`${tag}: a cut name has the whole of it as its tooltip`, found.every((f) => !f.clipped || f.title.length > 20), found.filter((f) => f.clipped).map((f) => `${f.key}: ${f.title}`).join(', '))
    ok(`${tag}: the maiden name field belongs in Details only`, found.every((f) => !f.maidenInHeader))
    if (size.width <= 640) {
      const marked = found.find((f) => f.key === 'markers')
      ok(`${tag}: the genogram button stays below a two-line name`, marked.nameLines === 2 && marked.markerGap !== null && marked.markerGap >= 4, `${marked.nameLines} lines, gap ${marked.markerGap}`)
    }
    // On a phone the three stand in the row of the name, 40 px each.
    const [min, gap] = !touch ? [32, 8] : size.width <= 640 ? [40, 8] : [44, 8]
    ok(`${tag}: the card's buttons are ${min} px and ${gap} px apart`, found.every((f) => f.size >= min - 0.5 && f.gap >= gap - 0.5 && f.inside), `size ${found[0].size}, gap ${found[0].gap}`)
  }
  // A cut name opens whole where it is pressed, and nothing under the head moves.
  const long = people[0]
  await page.goto(`${O}/?p=${long.id}`)
  await page.locator('aside.panel .pch-name').waitFor({ timeout: 60000 })
  await page.waitForFunction(() => !document.querySelector('.fb-loader-screen'), null, { timeout: 30000 })
  await sleep(500)
  const before = await measure(page)
  if (before.clipped) {
    await page.locator('aside.panel .pch-name textarea').first().focus()
    await sleep(300)
    const whole = await page.locator('aside.panel .pch-name-box').evaluate((el) => ({ h: el.getBoundingClientRect().height, all: el.firstElementChild.getBoundingClientRect().height }))
    const after = await measure(page)
    ok(`${label}: in use, a long name is shown whole`, whole.h >= whole.all - 1 && whole.all > 42, `${Math.round(whole.h)} of ${Math.round(whole.all)}px`)
    ok(`${label}: and the tabs stay where they were`, after.tabs === before.tabs, `${before.tabs} → ${after.tabs}`)
    await shot(page, `card-head-whole-name-${label.replace(' ', '-')}`)
  }
  ok(`${label}: no script errors`, errors.length === 0, errors.join('; '))
  await ctx.close()
}

// Far zoomed out: the captions go, the faces stay.
{
  const { page, ctx, errors } = await open({ width: 390, height: 844 }, true)
  await page.goto(`${O}/`)
  await page.locator('.pcard').first().waitFor({ timeout: 60000 })
  await page.waitForFunction(() => !document.querySelector('.fb-loader-screen'), null, { timeout: 30000 })
  await sleep(800)
  await page.keyboard.press('0')
  await page.locator('.world.far').waitFor({ timeout: 20000 }).catch(() => {})
  await sleep(1500)
  const faces = await page.evaluate(() => {
    const avas = [...document.querySelectorAll('.world.far .pcard .ava')]
    return { cards: avas.length, faces: avas.filter((a) => [...a.querySelectorAll('img')].some((i) => i.complete && i.naturalWidth > 0) || (a.firstElementChild && getComputedStyle(a.firstElementChild).backgroundImage.startsWith('url('))).length, captions: [...document.querySelectorAll('.world.far .pcard .cap')].filter((c) => c.getClientRects().length).length }
  })
  ok('far zoomed out, every person still has a face and no captions', faces.cards > 0 && faces.faces === faces.cards && faces.captions === 0, JSON.stringify(faces))
  await shot(page, 'card-head-far-faces')
  ok('far zoom: no script errors', errors.length === 0, errors.join('; '))
  await ctx.close()
}
await br.close()
finish()
