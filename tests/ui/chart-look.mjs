// Chart style, as the owner uses it: the window opens from the chart's bar (on a phone from More) and from Settings, every
// choice shows at once on the family's own people, Cancel keeps the chart as it was, Apply changes it and lasts through a
// reload, and the print, the picture and the SVG file come out in the same look. A reader sees the look and has no way to
// change it. The app's own look is checked by tests/ui/chart-lines.mjs.
import { readFile } from 'node:fs/promises'
import { browser, finish, ok, open, O, COOKIE, pressBar, shot, sleep } from './lib.mjs'
import { drawn, mode, segment } from './print-window.mjs'

const call = (path, init = {}) => fetch(`${O}/api/v1/${path}`, { ...init, headers: { cookie: COOKIE, origin: O, 'content-type': 'application/json', ...init.headers } })
const look = () => call('chart-look').then((r) => r.json())
const first = await look()
const put = (patch) => call('chart-look', { method: 'PUT', body: JSON.stringify({ ...first, ...patch }) })
const win = (page) => page.locator('[data-look=window]')
const openLook = async (page) => {
  const fold = page.locator('.view-fold').filter({ visible: true })
  const direct = page.locator('.look-btn').filter({ visible: true })
  if (!(await direct.count()) && (await fold.count())) { await fold.click(); await direct.first().click() } else await pressBar(page, 'Chart style')
  await win(page).waitFor()
  await page.locator('[data-look-preview] .pcard').first().waitFor()
}
const start = async (page) => { await page.goto(O + '/'); await page.locator('.canvas .pcard').first().waitFor({ timeout: 60000 }); await page.locator('main#chart:not([data-opening])').waitFor({ state: 'attached' }); await sleep(1500) }
// A line's colour takes a moment to turn (globals.css): what is read is where it ends.
const chart = async (page) => { await sleep(700); return page.evaluate(() => {
  const css = (sel, prop) => { const el = document.querySelector(sel); return el && getComputedStyle(el)[prop] }
  const d = [...document.querySelectorAll('.canvas .links path.line')].map((p) => p.getAttribute('d')).join('')
  return { line: css('.canvas .line', 'stroke'), width: css('.canvas .line', 'strokeWidth'), curves: /C/.test(d), corners: /Q/.test(d), radius: css('.canvas .pcard .ava', 'borderTopLeftRadius'), ground: css('.canvas', 'backgroundColor'), pattern: document.querySelector('.canvas').dataset.pattern, tile: /textures/.test(css('.canvas', 'backgroundImage')) }
}) }
const choose = (page, name) => win(page).getByRole('radio', { name, exact: true }).first().click()
const tab = (page, name) => win(page).getByRole('tab', { name }).click()

/**
 * How far anything that stays in the window moves while something is done in it, frame by frame, in px: the heading, the tabs,
 * the picture's frame, the hint's line, the buttons, and (with `inside`) every choice under the tabs.
 */
const steady = async (page, act, { inside = true, frames = 45 } = {}) => {
  await page.evaluate(({ inside, frames }) => {
    const root = document.querySelector('[data-look=window]')
    const of = () => [...root.querySelectorAll(`h2, [role=tab], [data-look=preview], [data-look=hint], [data-look-side], button[data-variant], [data-look=hint] + div button${inside ? ', [data-look=settings] section, [data-look=settings] [role=radio], [data-look=settings] label' : ''}`)].filter((el) => !el.closest('[data-look=hint]') || el.matches('[data-look=hint]'))
    // Measured on the list itself: the check scrolls it to reach a choice, as a finger does.
    const list = root.querySelector('[data-look=settings]')
    const box = (el) => { const b = el.getBoundingClientRect(); return { x: b.x, y: b.y + (list.contains(el) ? list.scrollTop : 0), width: b.width, height: b.height } }
    const first = new Map(of().filter((el) => !el.matches('[data-look=settings] h3')).map((el) => [el, box(el)]))
    let n = 0, most = 0, who = ''
    window.__steady = new Promise((done) => {
      const look = () => {
        for (const [el, was] of first) {
          if (!el.isConnected) continue
          const now = box(el), by = Math.max(Math.abs(now.x - was.x), Math.abs(now.y - was.y), Math.abs(now.width - was.width), Math.abs(now.height - was.height))
          if (by > most) { most = by; who = el.textContent.slice(0, 40) || el.dataset.look }
        }
        if (++n < frames) requestAnimationFrame(look)
        else done({ most: Math.round(most * 100) / 100, who, seen: first.size })
      }
      requestAnimationFrame(look)
    })
  }, { inside, frames })
  await act()
  return page.evaluate(() => window.__steady)
}

const br = await browser()
for (const [name, size] of [['phone', { width: 390, height: 844 }], ['tablet', { width: 820, height: 1180 }], ['desktop', { width: 1440, height: 900 }]]) {
  await put({})
  const { page, ctx, errors } = await open(br, size)
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)) })
  await start(page)
  const before = await chart(page)
  await openLook(page)
  ok(`${name}: opens on the first tab, with Apply waiting for a change`, (await win(page).getByRole('tab', { name: 'Ready' }).evaluate((el) => el === document.activeElement)) && (await win(page).getByRole('button', { name: 'Apply' }).isDisabled()))
  const people = await page.evaluate(() => [...document.querySelectorAll('[data-look-preview]')].map((el) => el.querySelectorAll('.pcard').length))
  ok(`${name}: a few people close up${size.width > 640 ? ' and a part of the family from afar' : ''}`, people.length === (size.width <= 640 ? 1 : 2) && people.every((n) => n === 10), JSON.stringify(people))
  await page.evaluate(() => document.fonts.ready)
  const grandparents = await win(page).locator('[data-look-preview] .nm').evaluateAll(nodes => nodes
    .filter(n => n.offsetWidth && /^Grand(mother|father)$/.test(n.innerText))
    .map(n => {
      // Ink can extend past the line box. Count the actual text fragments instead.
      const range = document.createRange()
      range.selectNodeContents(n)
      return n.scrollWidth <= n.clientWidth + 1 && range.getClientRects().length === 1
    }))
  ok(`${name}: the grandparent labels fit on one line`, grandparents.length >= 4 && grandparents.every(Boolean), JSON.stringify(grandparents))
  await shot(page, `chart-look-${name}-ready`)
  // Three things are changed; the picture follows each at once and nothing in it jumps.
  const where = () => page.evaluate(() => { const r = document.querySelector('[data-look-preview] .pcard').getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y)].join() })
  await tab(page, 'Lines')
  const defaults = await win(page).locator('[data-kit=picture-choice]').evaluateAll((groups) => groups.map((g) => [...g.querySelectorAll('[data-default]')].map((mark) => mark.closest('[data-choice]').dataset.choice)))
  ok(`${name}: one default per line group`, JSON.stringify(defaults) === '[["straight"],["rounded"],["grey"],["single"],["same"]]', JSON.stringify(defaults))
  const stood = await where()
  await choose(page, 'Smooth curves')
  await choose(page, 'Teal')
  ok(`${name}: the lines change in the picture at once, the people stay where they are`, (await page.evaluate(() => /C/.test([...document.querySelectorAll('[data-look-preview] path.line')].map((p) => p.getAttribute('d')).join('')))) && (await where()) === stood, `${stood} ${await where()}`)
  await shot(page, `chart-look-${name}-lines`)
  await tab(page, 'Portraits')
  await choose(page, 'Square')
  await shot(page, `chart-look-${name}-portraits`)
  await tab(page, 'Background')
  await choose(page, 'Kraft paper')
  await shot(page, `chart-look-${name}-background`)
  const box = await win(page).boundingBox()
  ok(`${name}: the window is whole on the screen and nothing is cut sideways`, box.x >= 0 && box.x + box.width <= size.width && box.y >= 0 && box.y + box.height <= size.height && (await page.evaluate(() => [...document.querySelectorAll('[data-look=settings]')].every((el) => el.scrollWidth <= el.clientWidth))), JSON.stringify(box))
  if (size.width <= 640) {
    const small = await page.evaluate(() => [...document.querySelectorAll('[data-look=window] button, [data-look=window] input')].map((e) => [e.textContent, e.getBoundingClientRect()]).filter(([, r]) => r.width && (r.height < 43.5 || r.width < 43.5)).map(([t]) => t))
    ok(`${name}: every control is large enough for a finger`, !small.length, small.join(' | '))
  }
  // Seen from afar the lines and faces are there to be seen, and nothing said in the window moves anything in it.
  if (size.width <= 640) await choose(page, 'From afar')
  const afar = await page.locator('[data-look-preview]').last().evaluate((el) => { const k = new DOMMatrix(getComputedStyle(el.querySelector('.world')).transform).a; return { face: el.querySelector('.ava').getBoundingClientRect().width, line: parseFloat(getComputedStyle(el.querySelector('.line')).strokeWidth) * k } })
  ok(`${name}: from afar a face is 26 px or more and a line keeps more than a pixel (lineScale tapers 1.5 px to 1 px)`, afar.face >= 26 && afar.line >= 1.1, JSON.stringify(afar))
  const moved = {
    'a hint comes': await steady(page, () => choose(page, 'Squares')),
    'and goes': await steady(page, () => choose(page, 'No pattern')),
    'another paper': await steady(page, () => choose(page, 'Parchment')),
    'another tab': await steady(page, () => tab(page, 'Portraits'), { inside: false }),
    'a stamp': await steady(page, () => choose(page, 'Postage stamp')),
    'back': await steady(page, () => tab(page, 'Background'), { inside: false }),
  }
  ok(`${name}: nothing in the window moves by a pixel`, Object.values(moved).every((m) => m.most <= 1 && m.seen > 10), JSON.stringify(Object.fromEntries(Object.entries(moved).map(([k, m]) => [k, m.most > 1 ? `${m.most} ${m.who}` : m.most]))))
  // Before and after, then Cancel: nothing has happened.
  const ground = () => page.locator('[data-look-preview]').first().evaluate((el) => getComputedStyle(el).backgroundColor)
  const now = await ground()
  await choose(page, 'Before')
  const was = await ground()
  ok(`${name}: the chart as it was is one press away`, was === before.ground && now !== was, `${was} ${now}`)
  await choose(page, 'Now')
  await win(page).getByRole('button', { name: 'Cancel' }).click()
  await win(page).waitFor({ state: 'detached' })
  ok(`${name}: Cancel changes nothing`, JSON.stringify(await chart(page)) === JSON.stringify(before) && JSON.stringify(await look()) === JSON.stringify(first))

  await openLook(page)
  await tab(page, 'Lines'); await choose(page, 'Smooth curves'); await choose(page, 'Teal')
  await tab(page, 'Portraits'); await choose(page, 'Square')
  await tab(page, 'Background'); await choose(page, 'Kraft paper'); await choose(page, 'Squares')
  ok(`${name}: what argues is said, one thing at a time, with a way to put it right`, (await page.locator('[data-look=hint]').getAttribute('data-hint-id')) === 'curves-on-grid')
  await page.locator('[data-look=fix]').click()
  ok(`${name}: and set right it is gone`, (await page.locator('[data-look=hint]').getAttribute('data-hint-id')) !== 'curves-on-grid')
  await tab(page, 'Lines'); await choose(page, 'Smooth curves')
  await win(page).getByRole('button', { name: 'Apply' }).click()
  await win(page).waitFor({ state: 'detached' })
  const after = await chart(page)
  ok(`${name}: Apply changes the chart`, after.curves && after.line === 'rgb(79, 116, 121)' && after.radius === '3px' && after.ground === 'rgb(241, 230, 209)' && after.tile && after.pattern === 'grid', JSON.stringify(after))
  await shot(page, `chart-look-${name}-applied`)
  await start(page)
  ok(`${name}: and it lasts through a reload`, JSON.stringify(await chart(page)) === JSON.stringify(after))
  await openLook(page)
  await win(page).getByRole('button', { name: 'Reset' }).click()
  await win(page).getByRole('button', { name: 'Apply' }).click()
  await win(page).waitFor({ state: 'detached' })
  ok(`${name}: Reset brings the first look back`, JSON.stringify(await chart(page)) === JSON.stringify(before))
  // From the keyboard alone, and through Settings.
  await pressBar(page, 'Settings')
  await page.getByRole('dialog').getByRole('button', { name: 'Chart style', exact: true }).click()
  await page.getByRole('button', { name: 'Change the look' }).click()
  await win(page).waitFor()
  // The tabs, the list under them, the first choice.
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  await page.keyboard.press('ArrowDown', { delay: 80 })
  await sleep(200)
  ok(`${name}: opens from Settings, and the arrow keys choose`, (await win(page).getByRole('radio', { name: 'Straight and clear' }).getAttribute('aria-checked')) === 'true', await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 90)))
  await page.keyboard.press('Escape')
  await win(page).waitFor({ state: 'detached' })
  ok(`${name}: no script error`, !errors.length, errors.join(' | '))
  await ctx.close()
}

// One look everywhere: three ready looks on the screen, in the print's preview, in the picture and in the SVG file.
const LOOKS = {
  straight: { lines: 'square', lineColor: 'ink', dot: 'small', shape: 'rounded', frame: 'thin', paper: 'white', pattern: 'grid' },
  album: { lineColor: 'olive', dot: 'small', frameColor: 'gold', paper: 'parchment', pattern: 'none' },
  press: { lines: 'square', lineColor: 'ink', dot: 'small', marriage: 'double', shape: 'square', frame: 'thin', frameColor: 'ink', edge: 'stamp', paper: 'cardboard', pattern: 'none' },
}
const INK = { straight: '#4a3d31', album: '#6c7451', press: '#4a3d31' }, PAPER = { straight: '#fcfaf5', album: '#f2e8d0', press: '#ede7db' }
for (const [id, patch] of [['classic', {}], ...Object.entries(LOOKS)]) {
  await put(patch)
  const { page, ctx, errors } = await open(br, { width: 1440, height: 900 })
  await start(page)
  await sleep(2500)
  await shot(page, `chart-look-${id}-1-screen`)
  await pressBar(page, 'Print or picture')
  await drawn(page)
  await shot(page, `chart-look-${id}-2-print`)
  await segment(page, 'File type', 'SVG')
  const save = async (button) => { const [file] = await Promise.all([page.waitForEvent('download', { timeout: 120_000 }), page.getByRole('button', { name: button }).click()]); const to = `${process.env.UI_SHOTS ?? 'ui-shots'}/chart-look-${id}-${file.suggestedFilename().endsWith('svg') ? '4-file.svg' : '3-picture.png'}`; await file.saveAs(to); return to }
  const svg = await readFile(await save('Download SVG'), 'utf8')
  // The sheet itself in the look's paper (the key's box may be of the same colour).
  const ground = (file) => new RegExp(`<rect width="[\\d.]+" height="[\\d.]+" fill="${PAPER[id]}"`).test(file)
  const line = id === 'classic' ? '#736b5c' : INK[id]
  ok(`${id}: the SVG file has the look's lines`, svg.includes(`stroke="${line}"`) && (id === 'classic' || !svg.includes('#736b5c')))
  ok(`${id}: and its portraits`, id === 'classic' ? svg.includes('r="33"') && !svg.includes('<g transform="translate(0') : !svg.includes('r="33"') && (id !== 'press' || /A[\d.]+ [\d.]+ 0 0 0/.test(svg)))
  if (id !== 'classic') {
    ok(`${id}: white paper unless asked`, !ground(svg))
    await page.getByRole('checkbox', { name: 'Print the chart\'s paper and pattern too' }).click()
    const full = await readFile(await save('Download SVG'), 'utf8')
    ok(`${id}: the paper too, when asked, with its grain in the file once`, ground(full) && full.split('data:image/webp').length === 2 && full.length - svg.length < 120_000 + (id === 'straight' ? 60_000 : 0), `${Math.round((full.length - svg.length) / 1024)} KB more`)
    await page.getByRole('checkbox', { name: 'Print the chart\'s paper and pattern too' }).click()
  } else ok('classic: nothing new to ask', !(await page.getByRole('checkbox', { name: 'Print the chart\'s paper and pattern too' }).count()))
  await mode(page, 'Picture')
  await drawn(page)
  await save('Download the picture')
  ok(`${id}: no script error`, !errors.length, errors.join(' | '))
  await ctx.close()
}

// A viewer by link sees the look and cannot change it.
await put(LOOKS.album)
const share = await call('shares', { method: 'POST', body: JSON.stringify({ name: 'Look' }) }).then((r) => r.json()).catch(() => ({}))
const url = share.url ?? (share.token && `${O}/share/${share.token}`)
ok('a view link was made', !!url, JSON.stringify(Object.keys(share)))
if (url) {
  const ctx = await br.newContext({ viewport: { width: 1280, height: 800 } })
  const page = await ctx.newPage()
  await page.goto(new URL(new URL(url, O).pathname, O).href)
  // The button works once the page has come alive.
  await page.waitForLoadState('networkidle')
  await page.locator('main button').first().click()
  await page.locator('.canvas .pcard').first().waitFor({ timeout: 60000 })
  const seen = await chart(page)
  ok('a reader sees the chosen look', seen.ground === 'rgb(242, 232, 208)' && seen.line === 'rgb(108, 116, 81)' && seen.tile, JSON.stringify(seen))
  ok('and has no button for it', !(await page.locator('.look-btn').count()))
  const refused = await page.evaluate(() => fetch('/api/v1/chart-look', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: '{}' }).then((r) => r.status))
  ok('nor a way round', refused === 401 || refused === 403, String(refused))
  await ctx.close()
}
await put({})
await br.close()
finish()
