import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { createStaticPreviewServer } from './static-preview-server.mjs'

// Build a browser demo first; an alternate isolated output can be passed as the first argument.
const host = createStaticPreviewServer(process.argv[2] ?? '.local/browser-demo-website')
const origin = await host.listen()
const browser = await chromium.launch({ headless: true, args: ['--use-mock-keychain', '--password-store=basic'] })
try {
  const context = await browser.newContext({ viewport: { width: 1024, height: 768 }, hasTouch: true, isMobile: true })
  await context.addInitScript(() => { window.print = () => { window.__printCalled = true } })
  const page = await context.newPage()
  await page.goto(`${origin}/browser-demo/?lang=ru`)
  await page.locator('.card-main').first().waitFor({ timeout: 30000 })
  await page.waitForTimeout(1200)
  // Demo starts with AI off. Insert its real CSS classes to measure the same toolbar layout without enabling a provider.
  const aiAlignment = await page.evaluate(() => {
    const row = document.querySelector('.bottom-row'), bar = row?.querySelector('.view-bar')
    if (!row || !bar) return null
    const ai = document.createElement('button')
    ai.className = 'bar-btn float assistant-entry'
    ai.textContent = 'AI'
    row.prepend(ai)
    const a=ai.getBoundingClientRect(), b=bar.getBoundingClientRect()
    const out={top:Math.abs(a.top-b.top), bottom:Math.abs(a.bottom-b.bottom), aiHeight:a.height, barHeight:b.height}
    ai.remove()
    return out
  })
  assert(aiAlignment && aiAlignment.top <= 1 && aiAlignment.bottom <= 1, JSON.stringify(aiAlignment))
  const point = await page.locator('.card-main .ava').evaluateAll(els => els.map(el => {
    const r=el.getBoundingClientRect(), x=r.left+r.width/2, y=r.top+r.height/2
    return x>0 && x<innerWidth && y>80 && y<innerHeight-80 && el.contains(document.elementFromPoint(x,y)) ? [x,y] : null
  }).find(Boolean))
  assert(point, 'a portrait must be visible and unobstructed')
  await page.touchscreen.tap(...point)
  const panel = page.locator('aside.panel')
  await panel.waitFor({ timeout: 8000 })
  const gaps = await page.locator('.pcard.focus').evaluate(el => {
    const a=el.querySelector('.ava').getBoundingClientRect()
    return [...el.querySelectorAll('.tool.top,.tool.left,.tool.right')].map(tool => {
      const r=tool.getBoundingClientRect()
      return tool.classList.contains('top') ? a.top-r.bottom : tool.classList.contains('left') ? a.left-r.right : r.left-a.right
    })
  })
  assert(gaps.length === 3 && gaps.every(gap => gap >= 0), `portrait tools overlap: ${gaps}`)
  const givenName = panel.locator('header textarea').first()
  await givenName.fill('Александр Константинович Длинноимённый')
  await givenName.press('Tab')
  await page.waitForTimeout(500)
  await panel.getByRole('button', { name: 'Развернуть' }).tap()
  await page.waitForTimeout(500)
  const geometry = await panel.evaluate(el => {
    const rect = s => { const r = el.querySelector(s).getBoundingClientRect(); return { top:r.top,bottom:r.bottom,left:r.left,right:r.right } }
    return { header:rect('.person-card-header'), name:rect('.person-card-header > div:nth-child(2)'), controls:rect('.person-card-header > div:last-child'), tabs:rect('.panel-tabs'), title:rect('[data-page-title]') }
  })
  assert(geometry.tabs.top >= geometry.header.top && geometry.tabs.bottom <= geometry.header.bottom + 1, JSON.stringify(geometry))
  assert(geometry.title.top >= geometry.header.bottom - 1, JSON.stringify(geometry))
  assert(geometry.name.right <= geometry.tabs.left + 1 && geometry.tabs.right <= geometry.controls.left + 1, JSON.stringify(geometry))
  const history = panel.getByRole('tab', { name: 'История изменений' })
  await history.tap()
  assert.equal(await history.getAttribute('data-state'), 'active')
  await page.setViewportSize({ width:820, height:1180 })
  await page.waitForTimeout(500)
  const selectedVisible = await history.evaluate(el => {
    const tab=el.getBoundingClientRect(), strip=el.parentElement.getBoundingClientRect()
    return tab.left >= strip.left - 1 && tab.right <= strip.right + 1
  })
  assert(selectedVisible, 'selected card tab stays visible after resizing')
  await page.setViewportSize({ width:1024, height:768 })
  await page.waitForTimeout(500)
  await panel.locator('header').getByRole('button', { name:'Ещё' }).tap()
  const pop = page.waitForEvent('popup')
  await page.getByRole('menuitem', { name:'Распечатать или сохранить в PDF' }).click()
  const printable = await pop
  await printable.locator('button.print-action').waitFor({ timeout: 10000 })
  assert((await printable.locator('h1').innerText()).length > 0)
  await printable.waitForFunction(() => window.__printCalled, { timeout: 8000 })
  await printable.close()
  await panel.getByRole('button', { name:'Закрыть', exact:true }).tap()
  await page.getByRole('button', { name:'Проверка', exact:true }).tap()
  await page.locator('.side-sheet').waitFor()
  const reviewRows = await page.locator('.side-sheet [role=radio]').evaluateAll(els => [...new Set(els.map(el => Math.round(el.getBoundingClientRect().top)))])
  assert.deepEqual(reviewRows.length, 1, `review choices wrap into ${reviewRows.length} rows`)
  const clearance = await page.evaluate(() => {
    const bar = document.querySelector('.main-bar').getBoundingClientRect()
    const sheet = document.querySelector('.side-sheet').getBoundingClientRect()
    return { barBottom:bar.bottom, sheetTop:sheet.top }
  })
  assert(clearance.sheetTop >= clearance.barBottom + 7, JSON.stringify(clearance))
  const searchButton = page.getByRole('button', { name:'Поиск людей' })
  await searchButton.focus()
  await searchButton.tap()
  await page.locator('.side-sheet').waitFor({ state:'hidden' })
  await page.getByRole('dialog').waitFor({ state:'visible' })
  assert(await page.getByRole('dialog').isVisible(), 'search opens after review closes')
  await page.keyboard.press('Escape')
  await page.getByRole('dialog').waitFor({ state:'hidden' })
  assert.equal(await searchButton.evaluate(el => document.activeElement === el), true, 'focus returns to the search button')
  await page.getByRole('button', { name:'История', exact:true }).tap()
  await page.locator('.side-sheet').waitFor({ state:'visible' })
  await page.getByRole('button', { name:'Настройки', exact:true }).tap()
  await page.locator('.side-sheet').waitFor({ state:'hidden' })
  await page.getByRole('dialog').waitFor({ state:'visible' })
  await page.keyboard.press('Escape')
  await page.getByRole('dialog').waitFor({ state:'hidden' })
  await page.getByRole('button', { name:'Скрыть панели' }).tap()
  await page.waitForTimeout(1000)
  const folded = await page.locator('.main-bar').evaluate(el => {
    const bar=el.getBoundingClientRect(), arrow=el.querySelector('.bar-open').getBoundingClientRect(), logo=el.querySelector('.bar-logo-btn').getBoundingClientRect()
    return {bar:{left:bar.left,right:bar.right},arrow:{left:arrow.left,right:arrow.right},logo:{left:logo.left,right:logo.right}}
  })
  assert(folded.arrow.left >= folded.logo.right && folded.arrow.right <= folded.bar.right, JSON.stringify(folded))
  await page.getByRole('button', { name:'Показать панели' }).tap()
  await page.getByRole('button', { name:'Печать и картинка' }).tap()
  const printDialog = page.getByRole('dialog')
  await printDialog.waitFor({state:'visible'})
  await printDialog.evaluate(el => { el.scrollTop = el.scrollHeight })
  const printClose = await printDialog.getByRole('button', { name:'Закрыть', exact:true }).boundingBox()
  assert(printClose && printClose.y >= 0 && printClose.y + printClose.height <= 768, JSON.stringify(printClose))
  console.log(JSON.stringify({ geometry, clearance, history:'active', printView:'opened', printButton:'present', printRequested:true }))
  await context.close()
  for (const viewport of [{ width:390, height:844 }, { width:844, height:390 }]) {
    const touch = await browser.newContext({ viewport, hasTouch:true, isMobile:true })
    const p = await touch.newPage()
    await p.goto(`${origin}/browser-demo/?lang=ru`)
    await p.locator('.card-main').first().waitFor({ timeout:30000 })
    await p.waitForTimeout(1200)
    const point = await p.locator('.card-main .ava').evaluateAll(els => els.map(el => {
      const r=el.getBoundingClientRect(), x=r.left+r.width/2, y=r.top+r.height/2
      return x>0 && x<innerWidth && y>60 && y<innerHeight-65 && el.contains(document.elementFromPoint(x,y)) ? [x,y] : null
    }).find(Boolean))
    assert(point, `no unobstructed portrait at ${viewport.width}x${viewport.height}`)
    await p.touchscreen.tap(...point)
    await p.locator('aside.panel').waitFor({ timeout:8000 })
    console.log(`Single touch opened a card at ${viewport.width}x${viewport.height}`)
    await touch.close()
  }
  const tablet = await browser.newContext({ viewport:{ width:820, height:1180 }, hasTouch:true, isMobile:true })
  const p = await tablet.newPage()
  await p.goto(`${origin}/browser-demo/?lang=ru`)
  await p.locator('.card-main').first().waitFor({ timeout:30000 })
  await p.waitForTimeout(1200)
  const target = await p.locator('.card-main .ava').evaluateAll(els => els.map(el => {
    const r=el.getBoundingClientRect(), x=r.left+r.width/2, y=r.top+r.height/2
    return x>0 && x<innerWidth && y>80 && y<innerHeight-80 && el.contains(document.elementFromPoint(x,y)) ? [x,y] : null
  }).find(Boolean))
  assert(target, 'no visible tablet portrait')
  await p.touchscreen.tap(...target)
  await p.locator('aside.panel').waitFor()
  await p.waitForTimeout(800)
  const barAndCard = await p.evaluate(() => {
    const bar=document.querySelector('.main-bar').getBoundingClientRect(), card=document.querySelector('aside.panel').getBoundingClientRect()
    return {barRight:bar.right, barBottom:bar.bottom, cardLeft:card.left, cardTop:card.top}
  })
  assert(barAndCard.barRight <= barAndCard.cardLeft || barAndCard.barBottom <= barAndCard.cardTop, JSON.stringify(barAndCard))
  await p.getByRole('button', { name:'История', exact:true }).tap()
  await p.locator('aside.side-sheet').waitFor({state:'visible'})
  await p.locator('aside.panel').waitFor({state:'hidden'})
  await p.getByRole('button', { name:'Поиск людей' }).tap()
  await p.getByRole('dialog').waitFor({state:'visible'})
  const close = await p.locator('[data-slot=dialog-close]').boundingBox()
  const input = await p.getByRole('dialog').getByRole('combobox').boundingBox()
  assert(close && input && close.y >= input.y - 1 && close.y + close.height <= input.y + input.height + 1, JSON.stringify({close,input}))
  await tablet.close()
} finally { await browser.close(); await host.close() }
