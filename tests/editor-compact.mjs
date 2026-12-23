// Run with node tests/editor-compact.mjs <local static demo origin> [screenshot directory].
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'

const [origin, output, stage = 'after'] = process.argv.slice(2)
const browser = await chromium.launch({ headless: true, args: ['--use-mock-keychain', '--password-store=basic'] })
try {
  await Promise.all([[1440,900], [1100,850], [820,1180], [390,844], [360,800]].map(async ([width,height]) => {
    const touch = width <= 820
    const page = await browser.newPage({ viewport: { width, height }, hasTouch: touch, isMobile: touch, locale: 'ru' })
    page.setDefaultTimeout(9500)
    const shot = async name => {
      await page.waitForTimeout(320)
      if (output) await page.screenshot({ path: output + '/' + stage + '-' + width + '-' + name + '.png' })
    }
    await page.addInitScript(() => localStorage.setItem('folkbranch-tour','1'))
    if (touch) await page.addInitScript(() => {
      const vv = visualViewport
      window.keyboard = height => {
        Object.defineProperty(vv, 'height', {get: () => innerHeight - height, configurable: true})
        vv.dispatchEvent(new Event('resize'))
      }
    })
    await page.goto(origin + '/browser-demo/?lang=ru')
    await page.waitForFunction(() => document.querySelector(".pcard") && !document.querySelector(".fb-loader-screen"))
    await page.locator('.card-main').filter({ hasText: 'Анна Соколова' }).dispatchEvent('click')
    await page.getByRole('tab', { name: 'Биография' }).click()
    const title = page.locator('textarea[data-page-title]')
    if (width === 1100) {
      const edge = page.locator('aside.panel [role=separator][aria-orientation=vertical]').first()
      for (let i = 0; i < 8; i++) await edge.press('ArrowRight')
    }
    await title.focus()
    await shot('focus')
    const head = await page.locator('[data-page-head]').evaluate(el => {
      const t = el.querySelector('textarea')
      const center = t.getBoundingClientRect().top + parseFloat(getComputedStyle(t).lineHeight)/2
      return [...el.querySelectorAll(':scope > button svg')].map(svg => {
        const r = svg.getBoundingClientRect()
        const box = svg.getBBox()
        const c = new DOMPoint(box.x+box.width/2,box.y+box.height/2).matrixTransform(svg.getScreenCTM())
        return [r.y+r.height/2-center,c.y-center]
      })
    })
    console.log('header',width,head)
    assert.ok(head.length >= 2 && head.flat().every(n => Math.abs(n) <= 1))
    const offsets = await page.locator('.panel-tabs').evaluate(track => {
      const tab = track.querySelector('[aria-selected=true]')
      const range = document.createRange()
      range.selectNodeContents(tab)
      const mid = r => r.top + r.height / 2
      const center = mid(track.getBoundingClientRect())
      return [tab.getBoundingClientRect(),range.getBoundingClientRect(),track.parentElement.querySelector('[data-way=after] svg')?.getBoundingClientRect()].map(r => r?.width ? mid(r)-center : null)
    })
    console.log('tabs',width,offsets)
    assert.ok(offsets.every(o => o === null || Math.abs(o) <= .25))
    assert.equal(await title.evaluate(el => getComputedStyle(el).outlineStyle),'none')
    const line = page.locator('.bn-inline-content').filter({ hasText: 'Учительский труд' }).first()
    await line.click()
    await line.evaluate(el => {
      const range = document.createRange()
      range.selectNodeContents(el)
      getSelection().removeAllRanges()
      getSelection().addRange(range)
    })
    const bar = page.locator('.bn-formatting-toolbar')
    await bar.waitFor()
    await shot('toolbar')
    const fit = await bar.evaluate(el => {
      const r = el.getBoundingClientRect()
      const panel = document.querySelector('aside.panel')?.getBoundingClientRect()
      const buttons = [...el.querySelectorAll('button')].map(b => b.getBoundingClientRect()).filter(b => b.width)
      return [r.x,r.right,r.height,panel?.left,panel?.right,buttons.length,buttons.every(b => b.left >= r.left && b.right <= r.right && Math.abs(b.y+b.height/2-r.y-r.height/2)<3)]
    })
    console.log(width,fit)
    assert.ok(fit[0] >= Math.max(0,fit[3]) && fit[1] <= Math.min(width,fit[4]) && fit[5] >= 4 && fit[6])
    await bar.locator('[data-editor-more]').click()
    await shot('more')
    const menu = await page.locator('.editor-more').boundingBox()
    assert.ok(menu.x >= 0 && menu.y >= 0 && menu.x + menu.width <= width && menu.y + menu.height <= height)
    await page.keyboard.press('Escape')
    await page.locator('.editor-more').waitFor({state:'hidden'})
    if (touch) {
      await line.click()
      await page.evaluate(() => window.keyboard(310))
      const keyboardBar = page.locator('.bn-mobile-formatting-toolbar .bn-formatting-toolbar')
      await keyboardBar.waitFor()
      await shot('keyboard')
      const geometry = await keyboardBar.evaluate(el => [el.scrollWidth,el.clientWidth,el.getBoundingClientRect().bottom])
      console.log('keyboard',width,geometry)
      assert.ok(geometry[0] <= geometry[1] && geometry[2] <= height-309)
      await page.evaluate(() => window.keyboard(0))
    }
    await line.click()
    if (!touch) {
      await line.hover()
      await page.locator('.bn-side-menu [draggable=true]').first().click()
      await shot('menu')
      await page.locator('[data-block-action=turn-into]').click()
      await shot('types')
      await page.locator('[data-turn-into-kind=paragraph]').click()
      await page.locator('[data-content-type=paragraph]').filter({hasText:'Учительский труд'}).waitFor()
      await line.click()
      await page.keyboard.press('ControlOrMeta+z')
      await page.locator('[data-content-type=heading][data-level="2"]').filter({hasText:'Учительский труд'}).waitFor()
      await title.click()
    }
    await page.locator('[data-subpage]').first().click()
    await page.locator('.bn-editor').getByText(/1942, Вологда/).first().waitFor()
    await shot('nested')
    if (!touch) {
      await page.getByRole('button',{name:'Содержание',exact:true}).click()
      await page.locator('[data-open-page-list]').waitFor()
      await shot('contents')
      await page.keyboard.press('Escape')
    }
    assert.equal(await page.locator('[data-subpages], [data-add-subpage]').count(),0)
  }))
} finally { await browser.close() }
