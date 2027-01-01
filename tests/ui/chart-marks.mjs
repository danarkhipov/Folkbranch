// The marks that say how people are linked: an ended union is crossed out, and a child's line says adopted, foster or step.
// The legend explains each one, in each language. Invented people only.
import { openSettledChart, browser, finish, ok, open, O, COOKIE, shot, sleep } from './lib.mjs'

const call = async (path, json, method = 'POST') => {
  const r = await fetch(`${O}/api/v1/${path}`, { method, headers: { cookie: COOKIE, origin: O, 'content-type': 'application/json' }, body: json ? JSON.stringify(json) : undefined })
  if (!r.ok) throw new Error(`${path} answered ${r.status}: ${await r.text()}`)
  return r.json()
}
const person = async (givenName, sex) => (await call('persons', { person: { givenName, surname: 'Marktest', sex, living: false } })).id
const [dad, mum, a, f, s] = [await person('Dad', 'M'), await person('Mum', 'F'), await person('Adopted', 'M'), await person('Foster', 'F'), await person('Stepson', 'M')]
await call('relations', { type: 'spouse', to: dad, other: mum, endDate: '1990' })
// Three more couples: unmarried and together, separated, and widowed.
const [c1, c2, s1, s2, w1, w2] = [await person('Civil1', 'M'), await person('Civil2', 'F'), await person('Sep1', 'M'), await person('Sep2', 'F'), await person('Wid1', 'M'), await person('Wid2', 'F')]
await call('relations', { type: 'spouse', to: c1, other: c2, unionKind: 'civil' })
await call('relations', { type: 'spouse', to: s1, other: s2 })
await call('relations', { type: 'spouse', to: w1, other: w2 })
const unionOf = async (x) => (await call('graph', null, 'GET')).unions.find((u) => u.aId === x || u.bId === x).id
const divorcedId = await unionOf(dad)
await call(`relations/union/${await unionOf(s1)}`, { endKind: 'separated', endDate: '?' }, 'PATCH')
await call(`relations/union/${await unionOf(w1)}`, { endKind: 'widowed', endDate: '?' }, 'PATCH')
for (const [child, kind] of [[a, 'adopted'], [f, 'foster'], [s, 'step']]) await call('relations', { type: child === f ? 'daughter' : 'son', to: dad, other: child, otherParentId: mum, kind })

const WORDS = {
  en: ['Divorce', 'Separation', 'Unmarried partners', 'Widowed', 'Adopted child', 'Foster child', 'Stepchild'],
  es: ['Divorcio', 'Separación', 'Pareja sin casar', 'Viudez', 'Hijo adoptado', 'Hijo en acogida', 'Hijastro'],
  ca: ['Divorci', 'Separació', 'Parella sense casar', 'Viduïtat', 'Fill adoptat', 'Fill en acolliment', 'Fillastre'],
}
const br = await browser()
// Edit the shared fixture only after the other languages have checked its original marks.
for (const lang of ['es', 'ca', 'en']) {
  const { page, ctx, errors } = await open(br, { width: 1440, height: 900 }, { lang })
  await page.goto(O)
  await page.locator('.pcard').first().waitFor({ timeout: 30000 })
  // The chart grows out of the loader's mark: a tap is aimed at it once it stands (components/chart-reveal.ts).
  await page.waitForFunction(() => !document.querySelector('.fb-loader-screen'), null, { timeout: 30000 })
  await sleep(300)
  const styles = await page.evaluate(() => Object.fromEntries(['adopted', 'foster', 'step'].map((k) => [k, document.querySelectorAll(`svg path.line.${k}`).length])))
  ok(`${lang}: the three kinds of link are drawn apart`, styles.adopted >= 1 && styles.foster >= 1 && styles.step >= 1, JSON.stringify(styles))
  const dashes = await page.evaluate(() => ['adopted', 'foster', 'step'].map((k) => getComputedStyle(document.querySelector(`svg path.line.${k}`)).strokeDasharray))
  ok(`${lang}: each has its own dash`, new Set(dashes).size === 3, dashes.join(' | '))
  // Two slashes for a divorce (an end date with no reason counts as one), one for a separation, none for a widowhood.
  const slashes = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('path.union-end[data-union-end]')].map((el) => [el.dataset.end, (el.getAttribute('d').match(/M/g) ?? []).length])))
  ok(`${lang}: a divorce has two slashes, a separation one, a widowhood none`, slashes.divorced === 2 && slashes.separated === 1 && !slashes.widowed && Object.keys(slashes).length === 2, JSON.stringify(slashes))
  const civil = await page.evaluate(() => ({ lines: document.querySelectorAll('svg path.union.civil').length, dash: getComputedStyle(document.querySelector('svg path.union.civil')).strokeDasharray, plain: getComputedStyle([...document.querySelectorAll('svg path.union')].find((el) => !el.classList.contains('civil'))).strokeDasharray }))
  ok(`${lang}: unmarried partners have a dashed line, a marriage a solid one`, civil.lines === 1 && civil.dash !== 'none' && civil.plain === 'none', JSON.stringify(civil))
  // The one legend, on the right rail: its "Lines & symbols" tab explains the marks.
  await page.locator('.view-tools .legend-toggle').click()
  await sleep(400)
  await page.locator('#legend-tab-chart-symbols').click()
  await sleep(300)
  const text = await page.locator('section.chart-legend').innerText().catch(() => '')
  for (const w of WORDS[lang]) ok(`${lang}: the legend says "${w}"`, text.includes(w), text.includes(w) ? "" : text.slice(0, 80))
  if (lang === 'en') {
    await shot(page, 'chart-marks-legend')
    await page.keyboard.press('Escape')
    await page.locator('section.chart-legend').waitFor({ state: 'hidden', timeout: 3000 }).catch(() => {})
    const mark = page.locator(`path[data-union-end="${divorcedId}"]`)
    const union = page.locator(`path[data-union-hit="${divorcedId}"]`)
    const bar = page.locator('.linkbar')
    const kind = bar.getByRole('combobox', { name: 'Relationship' })
    const status = bar.getByRole('combobox', { name: 'Union status' })
    // The closer slash lies inside the enlarged add-child target on a touch screen.
    // Keep the desktop viewport so that the whole test family is still in view.
    const cdp = await ctx.newCDPSession(page)
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true })
    ok('the touch-sized dot target is active', await page.evaluate(() => matchMedia('(pointer: coarse)').matches))
    const at = await mark.evaluate((el) => {
      const p = el.getPointAtLength(el.getTotalLength() * 0.75)
      const { x, y } = p.matrixTransform(el.getScreenCTM())
      return { x, y }
    })
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at] })
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: false })
    await status.waitFor()
    ok('clicking the divorce slash opens the union editor, not Add child', (await status.innerText()).trim() === 'divorced')
    await kind.click()
    await page.getByRole('option', { name: 'civil union', exact: true }).click()
    await kind.getByText('civil union', { exact: true }).waitFor()
    await kind.click()
    await page.getByRole('option', { name: 'marriage', exact: true }).click()
    await kind.getByText('marriage', { exact: true }).waitFor()
    await status.click()
    await page.getByRole('option', { name: 'No end', exact: true }).click()
    await mark.waitFor({ state: 'detached' })
    // The chart updates optimistically. Check the stored union after the queued write.
    const readUnion = async () => (await call('graph', null, 'GET')).unions.find((u) => u.id === divorcedId)
    let saved = await readUnion()
    for (let i = 0; i < 30 && (saved.kind !== 'marriage' || saved.endKind || saved.endDate); i++) {
      await sleep(100)
      saved = await readUnion()
    }
    ok('the union is married again without slashes and both end fields are cleared', saved.kind === 'marriage' && saved.endKind === '' && saved.endDate === '', JSON.stringify(saved))
    await page.keyboard.press('Escape')
    await union.focus()
    await page.keyboard.press('Enter')
    await kind.waitFor()
    await page.waitForFunction(() => document.activeElement?.matches('.linkbar [role=combobox]'))
    ok('Enter on the focusable union moves focus into the relationship editor', await kind.evaluate((el) => el === document.activeElement))
    await page.keyboard.press('Escape')
    ok('Escape closes the editor and restores focus to the union', !await bar.count() && await union.evaluate((el) => el === document.activeElement))
  }
  ok(`${lang}: no script errors`, errors.length === 0, errors.join(' | '))
  await ctx.close()
}

// Add from the card, then use the separate relationship curve (not the couple's line) to edit, remove and undo.
{
  const { page, ctx, errors } = await open(br, { width: 1440, height: 900 }, { lang: 'en' })
  await page.goto(`${O}/?p=${dad}`)
  // The chart grows out of the loader's mark: its lines are measured once it stands (components/chart-reveal.ts).
  await page.waitForFunction(() => document.querySelector('.pcard') && !document.querySelector('.fb-loader-screen'), null, { timeout: 30000 })
  const panel = page.locator('.panel')
  await panel.getByRole('tab', { name: 'Genogram' }).click()
  await panel.getByRole('button', { name: 'Add relationship' }).click()
  const editor = page.getByRole('dialog', { name: 'Add relationship' })
  await editor.getByRole('button', { name: 'Choose a person' }).click()
  await page.getByPlaceholder('Search by name…').fill('Mum Marktest')
  await page.getByRole('option', { name: /Mum Marktest/ }).click()
  await editor.getByRole('option', { name: /^Close bond/ }).click()
  await editor.getByRole('button', { name: 'Add', exact: true }).click()
  await panel.locator('.tie-list li', { hasText: 'Close bond' }).waitFor()
  const findTie = async () => (await call('graph', null, 'GET')).ties.find((x) => x.kind === 'close' && (x.aId === dad && x.bId === mum || x.aId === mum && x.bId === dad))
  for (let i = 0; i < 40 && !(await findTie()); i++) await new Promise((r) => setTimeout(r, 250))
  const tie = (await call('graph', null, 'GET')).ties.find((x) => x.kind === 'close' && (x.aId === dad && x.bId === mum || x.aId === mum && x.bId === dad))
  if (!tie) throw new Error('Relationship was not saved')
  await panel.locator('header').getByRole('button', { name: 'Close', exact: true }).click()
  const line = page.locator(`[data-tie-line="${tie.id}"]`)
  const hit = page.locator(`path[data-tie-hit="${tie.id}"]`)
  await line.waitFor()
  ok('relationship line: Close bond uses two rails', await line.locator('.tie-stroke').count() === 2)
  const at = await hit.evaluate((el) => { const p = el.getPointAtLength(el.getTotalLength() / 2).matrixTransform(el.getScreenCTM()); return { x: p.x, y: p.y } })
  await page.mouse.move(at.x, at.y)
  await page.getByRole('tooltip').filter({ hasText: /Marktest.*↔\uFE0E?.*Marktest.*Close bond/ }).waitFor()
  await page.mouse.click(at.x, at.y)
  // On the page at one size, whatever the zoom: beside the line, clear of both portraits and names.
  const bar = page.locator('.tie-bar')
  await bar.waitFor()
  // Hovering anyone else must not move the bar or the line it belongs to.
  {
    const lineBox = () => hit.evaluate((el) => { const r = el.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)] })
    await sleep(1500)
    const dbg = () => page.evaluate(() => { const w = document.querySelector('.world, [data-world]') ?? document.querySelector('.pcard')?.closest('div[style*=transform]'); const b = document.querySelector('.tie-bar'); return `${w?.className}|${w ? getComputedStyle(w).transform : ''}|left:${b?.style.left}|mid:${b?.dataset.mid}|app:${document.getElementById('app-shell')?.getBoundingClientRect().left}` })
    const still0 = { bar: await bar.boundingBox(), line: await lineBox(), d: await dbg() }
    const others = page.locator('.pcard .card-main')
    const n = await others.count()
    const moved = []
    for (let i = 0; i < n && i < 40; i++) {
      await others.nth(i).hover({ timeout: 2000 }).catch(() => {})
      await sleep(450)
      const now = { bar: await bar.boundingBox(), line: await lineBox() }
      if (JSON.stringify(now.line) !== JSON.stringify(still0.line)) moved.push(`line @${i} ${still0.line} -> ${now.line}`)
      if (!now.bar || Math.abs(now.bar.x - still0.bar.x) > 1 || Math.abs(now.bar.y - still0.bar.y) > 1) moved.push(`bar @${i} ${still0.bar.x},${still0.bar.y} w${still0.bar.width} -> ${now.bar?.x},${now.bar?.y} w${now.bar?.width} ${still0.d} => ${await dbg()}`)
    }
    ok('relationship line: hovering other people leaves its bar and the line where they were', moved.length === 0, moved.slice(0, 4).join(' | '))
  }
  const zoomed = async () => {
    const b = await bar.boundingBox()
    const cards = await page.evaluate((ids) => ids.map((id) => document.querySelector(`.pcard[data-person="${id}"] .card-main`)?.getBoundingClientRect()).filter(Boolean).map((r) => ({ x: r.x, y: r.y, width: r.width, height: r.height })), [dad, mum])
    const clear = cards.every((c) => b.x >= c.x + c.width || b.x + b.width <= c.x || b.y >= c.y + c.height || b.y + b.height <= c.y)
    return { b, clear }
  }
  const near = await zoomed()
  ok('relationship line: its bar is readable and clear of both people', near.b.height >= 28 && near.clear, JSON.stringify(near))
  await page.mouse.move(at.x + 120, at.y + 90)
  await page.mouse.wheel(0, 500)
  await sleep(700)
  const far = await zoomed()
  ok('relationship line: zoomed out, the bar keeps its size and stays clear', Math.abs(far.b.height - near.b.height) < 1 && far.clear, JSON.stringify(far))
  const sep = await bar.evaluate((el) => !!el.querySelector('.tie-bar-sep + .linkbar-del'))
  const hitAt = () => hit.evaluate((el) => { const p = el.getPointAtLength(el.getTotalLength() / 2).matrixTransform(el.getScreenCTM()); return { x: p.x, y: p.y } })
  // The bar belongs to the chart: a press anywhere else puts it away, and so does opening a person.
  await page.mouse.click(5, 300)
  await bar.waitFor({ state: 'detached' })
  ok('relationship line: a press away from its bar puts the bar away', await bar.count() === 0)
  { const p = await hitAt(); await page.mouse.click(p.x, p.y) }
  await bar.waitFor()
  await page.locator('.pcard .card-main').first().click()
  await page.locator('aside.panel').waitFor()
  await bar.waitFor({ state: 'detached' })
  ok('relationship line: opening a person puts the bar away', await bar.count() === 0)
  await page.keyboard.press('Escape')
  await page.locator('aside.panel').waitFor({ state: 'detached' })
  await page.locator('.world.animate').waitFor({ state: 'detached' })
  { const p = await hitAt(); await page.mouse.click(p.x, p.y) }
  await bar.waitFor()
  ok('relationship line: delete stands apart from kind and details', sep)
  const kind = bar.getByRole('combobox', { name: 'Kind of relationship' })
  await kind.click()
  await page.locator('.tie-kind-list').waitFor()
  const unframed = await bar.locator('.tie-kind').evaluate((el) => {
    const style = getComputedStyle(el)
    return style.boxShadow === 'none' && style.outlineWidth === '0px'
  })
  ok('opening with a pointer leaves no ring on the kind', unframed)
  const heads = await page.locator('.tie-kind-list .picker-heading').allInnerTexts()
  ok('relationship line: the kinds come under their category headings', heads.length >= 3, heads.join(' | '))
  const search = page.locator('.tie-kind-list input')
  await search.fill('no-such-kind')
  await page.locator('.tie-kind-list [role=status]').waitFor()
  await search.press('Escape')
  await kind.press('Enter')
  await search.waitFor()
  ok('opening with the keyboard still marks the kind', await bar.locator('.tie-kind').evaluate((el) => getComputedStyle(el).boxShadow !== 'none'))
  await search.fill('SuPpOrT')
  const choice = page.getByRole('option', { name: 'Emotional support', exact: true })
  await choice.waitFor()
  await search.press('ArrowDown')
  await search.press('ArrowDown')
  ok('relationship search: arrows move through the matching group', await choice.getAttribute('aria-selected') === 'true')
  await search.press('Enter')
  await line.locator('.tie-stroke[stroke-dasharray="7 4"]').waitFor()
  await page.locator('.tie-kind-list').waitFor({ state: 'detached' })
  await page.keyboard.press('Escape')
  await bar.waitFor({ state: 'detached' })
  await hit.focus()
  await page.keyboard.press('Enter')
  await page.waitForFunction(() => document.activeElement?.matches('.tie-bar [role=combobox]'))
  await page.keyboard.press('Escape')
  ok('relationship line: Escape restores focus to the curve', await hit.evaluate((el) => el === document.activeElement))
  await page.keyboard.press('Enter')
  await bar.getByRole('button', { name: 'Remove the relationship' }).click()
  await line.waitFor({ state: 'detached' })
  await page.getByRole('button', { name: 'Undo', exact: true }).last().click()
  await line.locator('.tie-stroke[stroke-dasharray="7 4"]').waitFor()
  await call(`ties/${tie.id}`, null, 'DELETE')
  ok('relationship line: no script errors', errors.length === 0, errors.join(' | '))
  await ctx.close()
}

// A marker badge sits on a card beside these marks: pointed at, it opens a list beside the card, which the mouse can
// enter and which goes when the mouse leaves. (tests/ui/marker-list.mjs looks at it closely.)
{
  await call(`persons/${dad}`, { markers: ['patriarch', 'breadwinner', 'peacemaker', 'kinkeeper', 'refugee'].map((kind, i) => ({ id: `cm-${i}`, kind })) }, 'PATCH')
  const { page, ctx, errors } = await open(br, { width: 1440, height: 900 }, { lang: 'en' })
  await openSettledChart(page)
  const pill = page.locator(`[data-person="${dad}"] .geno-mark`)
  await pill.waitFor({ timeout: 30000 })
  ok('marker badge: three icons and a count of five', (await pill.locator('.geno-dot').count()) === 3 && (await pill.locator('.geno-count').innerText()) === '5')
  const pb = await pill.boundingBox()
  await page.mouse.move(pb.x + pb.width / 2, pb.y + pb.height / 2)
  const list = page.locator('.geno-list')
  await list.waitFor({ timeout: 3000 })
  await sleep(300)
  const lb = await list.boundingBox()
  ok('marker badge: its list clears the badge', lb.x >= pb.x + pb.width + 8 || lb.x + lb.width <= pb.x - 8, JSON.stringify({ lb, pb }))
  ok('marker badge: one row per marker', (await list.locator('[data-card-row-main]').count()) === 5)
  await page.mouse.move(lb.x + lb.width / 2, lb.y + lb.height - 6, { steps: 8 })
  await sleep(400)
  ok('marker badge: the mouse moves into the list and it stays', (await list.count()) === 1)
  await page.mouse.move(4, 450, { steps: 3 })
  await list.waitFor({ state: 'detached', timeout: 2000 }).catch(() => {})
  ok('marker badge: the mouse leaves and the list goes', (await list.count()) === 0)
  ok('marker badge: no script errors', errors.length === 0, errors.join(' | '))
  await ctx.close()
}
await br.close()
finish()
