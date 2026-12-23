// The one transient notice (components/ui/toast.tsx): the real undo flow after removing a relationship, a ✕ that only
// dismisses, the message centred against its actions on one row, the notice above the bottom bar group at three widths
// and in three languages, auto-dismiss with a pause on hover, the queue, the roles, long messages and the keyboard.
// Invented people only.
import { browser, finish, ok, open, O, COOKIE, shot, sleep } from './lib.mjs'

const call = async (path, json, method = 'POST') => {
  const r = await fetch(`${O}/api/v1/${path}`, { method, headers: { cookie: COOKIE, origin: O, 'content-type': 'application/json' }, body: json ? JSON.stringify(json) : undefined })
  if (!r.ok) throw new Error(`${path} answered ${r.status}: ${await r.text()}`)
  return r.json()
}
const person = async (givenName, surname, extra = {}) => (await call('persons', { person: { givenName, surname, sex: 'F', living: false, ...extra } })).id
const tiesOf = async (id) => (await call('graph', null, 'GET')).ties.filter((t) => t.aId === id || t.bId === id)
// The notice comes with the change, before the server has it (the outbox sends it a moment later): wait for the server to agree.
const tiesBecome = async (id, n) => { let got = await tiesOf(id); for (let i = 0; i < 40 && got.length !== n; i++) { await sleep(150); got = await tiesOf(id) } return got.length === n }
const br = await browser()

const show = (page, input) => page.evaluate((i) => window.folkbranchToast.show({ ...i, actions: i.actions?.map((a) => ({ label: a.label, run: () => { window.__ran = (window.__ran || 0) + 1 } })) }), input)
const hideAll = (page) => page.evaluate(() => window.folkbranchToast.hide())
const toasts = (page) => page.locator('[data-toast]:not([data-leaving])')
const ready = async (page) => { await page.goto(O); await page.locator('.pcard').first().waitFor({ timeout: 30000 }); await page.waitForFunction(() => !!window.folkbranchToast) }

// 1. The real flow: remove a relationship, the notice offers Undo; ✕ only dismisses.
{
  const { page, ctx, errors } = await open(br, { width: 1440, height: 900 }, { lang: 'en' })
  const [a, b, c, d] = [await person('Xenia', 'Toasttest-A', { birthDate: '1931-03-02' }), await person('Yuri', 'Toasttest-B', { sex: 'M', birthDate: '1929-01-05' }), await person('Vera', 'Toasttest-C', { birthDate: '1933-03-02' }), await person('Boris', 'Toasttest-D', { sex: 'M', birthDate: '1930-01-05' })]
  const t1 = await call('ties', { aId: a, bId: b, kind: 'emotional-support', direction: 'forward' })
  const t2 = await call('ties', { aId: c, bId: d, kind: 'emotional-support', direction: 'forward' })
  const removeTie = async (who, tie) => {
    await page.goto(`${O}/?p=${who}`)
    await page.locator(`.pcard[data-person="${who}"]`).waitFor({ timeout: 30000 })
    await page.locator('.panel header').getByRole('button', { name: /^Close/ }).first().click().catch(() => {})
    await sleep(900)
    const hit = page.locator(`path[data-tie-hit="${tie.id}"]`)
    await hit.waitFor({ state: 'attached' })
    const at = await hit.evaluate((el) => { const p = el.getPointAtLength(el.getTotalLength() / 2).matrixTransform(el.getScreenCTM()); return { x: p.x, y: p.y } })
    await page.mouse.click(at.x, at.y); await sleep(400)
    await page.locator('.linkbar-del').click()
    await toasts(page).first().waitFor({ timeout: 10000 })
  }
  await removeTie(a, t1)
  const n = toasts(page).first()
  ok('flow: removing a relationship shows one notice that says so', await toasts(page).count() === 1 && /Relationship removed/.test(await n.innerText()))
  ok('flow: it is an undo notice, announced politely', (await n.getAttribute('data-variant')) === 'undo' && (await n.getAttribute('role')) === 'status')
  ok('flow: the relationship is gone', await tiesBecome(a, 0))
  await shot(page, 'toast-undo-en-1440')
  await page.getByRole('button', { name: 'Undo', exact: true }).hover(); await sleep(250)
  await shot(page, 'toast-undo-en-1440-hover-action')
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await page.waitForFunction(() => !document.querySelector('[data-toast]:not([data-leaving])'))
  await sleep(500)
  ok('flow: Undo brings the relationship back and closes the notice', await tiesBecome(a, 1))
  await removeTie(c, t2)
  ok('flow: the ✕ says Dismiss in its tooltip and name', await page.getByRole('button', { name: 'Dismiss' }).evaluate((e) => e.getAttribute('aria-label') === 'Dismiss' && (e.title === 'Dismiss' || e.title === '')))
  await page.getByRole('button', { name: 'Dismiss' }).hover(); await sleep(600)
  await shot(page, 'toast-undo-en-1440-hover-dismiss')
  await page.getByRole('button', { name: 'Dismiss' }).click()
  await page.waitForFunction(() => !document.querySelector('[data-toast]:not([data-leaving])'))
  await sleep(500)
  ok('flow: the ✕ only closes the notice, the relationship stays removed', await tiesBecome(c, 0))
  ok('flow: no script errors', errors.length === 0, errors.join(' | '))
  await ctx.close()
}

// 2. Layout: the buttons on their own row, at most 26rem wide, above the bottom bar group, at three widths in three languages.
const a_below = (g) => g.aTop >= g.tBottom - 1
const MSG = { en: ['Relationship removed', 'Undo'], ru: ['Связь удалена', 'Отменить'], de: ['Beziehung entfernt', 'Rückgängig'] }
const LONG = { en: 'The chart could not be saved because the connection to the server dropped while the change was being sent, so the edit is waiting', ru: 'Не удалось сохранить схему: соединение с сервером оборвалось, пока отправлялась правка, поэтому она ждёт связи', de: 'Das Diagramm konnte nicht gespeichert werden, weil die Verbindung zum Server während des Sendens abbrach; die Änderung wartet' }
for (const lang of ['en', 'ru', 'de']) for (const [size, vp] of Object.entries({ phone: { width: 390, height: 844 }, tablet: { width: 914, height: 992 }, laptop: { width: 1440, height: 900 }, small: { width: 360, height: 740 } })) {
  const { page, ctx, errors } = await open(br, vp, { lang })
  await ready(page)
  const [text, action] = MSG[lang]
  for (const [kind, msg] of [['short', text], ['long', LONG[lang]]]) {
    await hideAll(page); await sleep(250)
    await show(page, { text: msg, variant: 'undo', actions: [{ label: action }], duration: null })
    await toasts(page).first().waitFor(); await sleep(300)
    const g = await page.evaluate(() => {
      const card = document.querySelector('[data-toast]'), r = (e) => e.getBoundingClientRect()
      const text = card.querySelector('.toast-text'), acts = card.querySelector('.toast-actions'), btn = card.querySelector('.toast-action')
      const row = document.querySelector(innerWidth <= 640 ? 'nav.main-bar' : '.bottom-row')
      const c = r(card), t = r(text), a = r(acts), b = r(btn), br = row && r(row)
      return { aTop: a.top, tBottom: t.bottom, card: [c.left, c.top, c.right, c.bottom], h: c.height, tc: (t.top + t.bottom) / 2, ac: (a.top + a.bottom) / 2, btnIn: b.left >= c.left && b.right <= c.right && b.top >= c.top && b.bottom <= c.bottom, btnClip: btn.scrollWidth <= btn.clientWidth + 1, bar: br && [br.left, br.top, br.right, br.bottom], w: innerWidth, hh: innerHeight, sw: document.documentElement.scrollWidth, textLines: Math.round((text.scrollHeight - 12) / 20) }
    })
    const tag = `${lang}/${size}/${kind}`
    ok(`layout ${tag}: at least 48 px tall, inside the window, the page does not scroll sideways`, g.h >= 47.5 && g.card[0] >= 0 && g.card[2] <= g.w && g.card[3] <= g.hh && g.sw <= g.w, JSON.stringify(g))
    ok(`layout ${tag}: the buttons sit on their own row under the message and the box is at most 26rem wide`, g.ac >= g.tc && a_below(g) && g.card[2] - g.card[0] <= 416.5, JSON.stringify(g))
    ok(`layout ${tag}: the action fits inside the card with its word whole`, g.btnIn && g.btnClip)
    ok(`layout ${tag}: the notice stands above the bottom bar group and does not touch it`, g.bar && (g.card[3] <= g.bar[1] - 4 || g.card[2] < g.bar[0] || g.card[0] > g.bar[2]), JSON.stringify([g.card, g.bar]))
    if (lang !== 'de' || kind === 'long' || size === 'laptop') await shot(page, `toast-${lang}-${size}-${kind}`)
  }
  ok(`layout ${lang}/${size}: no script errors`, errors.length === 0, errors.join(' | '))
  await ctx.close()
}

// 3. Behaviour on one page: roles, timing, pause, queue, long text, keyboard.
{
  const { page, ctx, errors } = await open(br, { width: 1440, height: 900 }, { lang: 'en' })
  await ready(page)
  for (const [variant, role] of [['info', 'status'], ['success', 'status'], ['undo', 'status'], ['warning', 'status'], ['progress', 'status'], ['error', 'alert']]) {
    await hideAll(page); await sleep(250)
    await show(page, { text: `A ${variant} notice`, variant })
    ok(`role: ${variant} is ${role}`, (await toasts(page).first().getAttribute('role')) === role)
  }
  await hideAll(page); await sleep(250)

  // Timing: info leaves after about 4 s, a hover pauses it, an error stays, the hairline carries the time.
  await show(page, { text: 'Four seconds', variant: 'info' })
  const clock = await page.locator('.toast-clock').evaluate((e) => getComputedStyle(e).animationDuration)
  ok('timing: the hairline runs for the notice\'s time (info 4 s)', clock === '4s', clock)
  await sleep(3000)
  ok('timing: still there after 3 s', await toasts(page).count() === 1)
  await sleep(1700)
  ok('timing: gone after 4 s', await toasts(page).count() === 0)
  await show(page, { text: 'Hold this one', variant: 'info' })
  await sleep(1500)
  const box = await toasts(page).first().boundingBox()
  await page.mouse.move(box.x + 20, box.y + box.height / 2)
  await sleep(5000)
  ok('timing: a hover pauses it (still there after 6.5 s)', await toasts(page).count() === 1)
  await page.mouse.move(10, 10)
  await sleep(1500)
  ok('timing: it resumes with what was left (2.5 s) and is still there 1.5 s after leaving', await toasts(page).count() === 1)
  await sleep(1700)
  ok('timing: and leaves after the rest', await toasts(page).count() === 0)
  await show(page, { text: 'Undo takes eight', variant: 'undo', actions: [{ label: 'Undo' }] })
  ok('timing: an undo notice runs 8 s', (await page.locator('.toast-clock').evaluate((e) => getComputedStyle(e).animationDuration)) === '8s')
  await hideAll(page); await sleep(250)
  await show(page, { text: 'A failure', variant: 'error' })
  ok('timing: an error has no clock', await page.locator('.toast-clock').count() === 0)
  await sleep(4600)
  ok('timing: and stays after 4.6 s', await toasts(page).count() === 1)
  await hideAll(page); await sleep(250)

  // Queue: at most 3, the newest nearest the bottom, the same text does not repeat.
  for (const n of ['one', 'two', 'three', 'four']) await show(page, { text: `Queue ${n}`, variant: 'error' })
  await show(page, { text: 'Queue four', variant: 'error' })
  await sleep(400)
  const q = await page.evaluate(() => [...document.querySelectorAll('[data-toast]:not([data-leaving])')].map((e) => ({ t: e.querySelector('.toast-text').textContent, y: e.getBoundingClientRect().top })))
  ok('queue: three at most, the oldest dropped, the same text not repeated', q.length === 3 && q.map((x) => x.t).join() === 'Queue two,Queue three,Queue four', JSON.stringify(q))
  ok('queue: the newest is nearest the bottom', q[0].y < q[1].y && q[1].y < q[2].y)
  await shot(page, 'toast-queue-en-1440')
  await hideAll(page); await sleep(250)

  // Long messages: three lines, then an ellipsis; the whole text in a tooltip and on a click.
  const w200 = 'This is a very long message that goes on and on to see what a notice does with two hundred characters of text: it must stop after three lines, show the whole text in a tooltip and open fully when it is pressed.'
  await show(page, { text: w200, variant: 'info', duration: null })
  await sleep(300)
  const p = page.locator('.toast-text')
  const lh = 20, closed = (await p.boundingBox()).height
  ok('long: 200 characters stop after three lines', closed <= lh * 3 + 12 + 1 && (await p.getAttribute('data-clamped')) !== null, String(closed))
  ok('long: the whole text is in the tooltip', (await p.getAttribute('title')) === w200)
  await shot(page, 'toast-long-en-1440-clamped')
  await p.click(); await sleep(200)
  ok('long: a click opens the whole text', (await p.boundingBox()).height > closed && (await p.getAttribute('data-open')) !== null)
  await shot(page, 'toast-long-en-1440-open')
  await hideAll(page); await sleep(250)
  await show(page, { text: 'Ninety characters of text: a message that is long enough to take two lines on a narrow window.', variant: 'info', duration: null })
  await sleep(300)
  ok('long: 90 characters are not cut', (await toasts(page).first().locator('.toast-text').getAttribute('data-clamped')) === null)
  await hideAll(page); await sleep(250)

  // Keyboard: the page's last tab stops are the notice's ✕ and its action; Enter acts, Esc dismisses.
  await show(page, { text: 'Keyboard', variant: 'undo', actions: [{ label: 'Undo' }], duration: null })
  await page.evaluate(() => { window.__ran = 0 })
  const act = page.getByRole('button', { name: 'Undo', exact: true })
  await act.focus()
  await page.keyboard.press('Tab')
  ok('keyboard: the action is a tab stop and the ✕ follows it', await page.evaluate(() => document.activeElement?.getAttribute('aria-label') === 'Dismiss'))
  await page.keyboard.press('Shift+Tab')
  ok('keyboard: and Shift+Tab comes back to the action', (await page.evaluate(() => document.activeElement?.textContent?.trim())) === 'Undo')
  await page.keyboard.press('Enter'); await sleep(300)
  ok('keyboard: Enter runs the action and closes the notice', (await page.evaluate(() => window.__ran)) === 1 && await toasts(page).count() === 0)
  await show(page, { text: 'Escape', variant: 'undo', actions: [{ label: 'Undo' }], duration: null })
  await page.getByRole('button', { name: 'Undo', exact: true }).focus()
  await page.keyboard.press('Escape'); await sleep(300)
  ok('keyboard: Esc inside the notice dismisses it without acting', (await page.evaluate(() => window.__ran)) === 1 && await toasts(page).count() === 0)
  ok('behaviour: no script errors', errors.length === 0, errors.join(' | '))
  await ctx.close()
}
await br.close()
finish()
