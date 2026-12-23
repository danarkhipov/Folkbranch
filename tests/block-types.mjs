// node tests/block-types.mjs <origin> [screenshot directory] [chromium|webkit]
// Chromium uses isolated static demos. WebKit uses a disposable Russian dev:local seed (shared, so run serially).
import { chromium, webkit } from 'playwright-core'
import assert from 'node:assert/strict'

const [origin, output, stage = 'chromium'] = process.argv.slice(2)
const browser = stage === 'webkit' ? await webkit.launch() : await chromium.launch({ headless: true, args: ['--use-mock-keychain', '--password-store=basic'] })
try {
  const sizes = [[1440,900], [1100,850], [820,1180], [390,844], [360,800]]
  for (const [width,height] of sizes) {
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
    await page.goto(origin + (stage === 'webkit' ? '/' : '/browser-demo/?lang=ru'))
    await page.waitForFunction(() => document.querySelector(".pcard") && !document.querySelector(".fb-loader-screen"),null,{timeout:45000})
    await page.locator('.card-main').filter({ hasText: 'Анна Соколова' }).dispatchEvent('click')
    await page.getByRole('tab', { name: 'Биография' }).click()
    if (width === 1100) {
      const edge = page.locator('aside.panel [role=separator][aria-orientation=vertical]').first()
      for (let i = 0; i < 8; i++) await edge.press('ArrowRight')
    }
    const icon = await page.locator('[data-page-head] .page-icon').evaluate(el => {
      const b = el.closest('button')
      return [el.getBoundingClientRect().width / parseFloat(getComputedStyle(b.parentElement).fontSize), b.offsetWidth, b.offsetHeight, b.title]
    })
    assert.ok(Math.abs(icon[0] - .75) < .02 && icon[1] >= 44 && icon[2] >= 44 && !icon[3], JSON.stringify(icon))
    const child = await page.locator('[data-subpage] .page-icon').first().getAttribute('data-icon')
    assert.equal(child,'notebook')
    if (!touch) {
      await page.locator('[data-page-contents]').click()
      await page.locator('[data-open-page-list]').waitFor()
      assert.equal(await page.locator('[role=dialog] button').filter({hasText:'Записная книжка Анны'}).locator('.page-icon').first().getAttribute('data-icon'),child)
      await page.keyboard.press('Escape')
    }
    const line = page.locator('.bn-inline-content').filter({hasText: 'Учительский труд'}).first()
    const menu = page.locator('[data-block-types]')
    let kinds
    async function check(name, insert = false) {
      await menu.waitFor()
      await shot(name)
      const data = await menu.evaluate(el => {
        const list = el.querySelector('[role=listbox]')
        const r = el.getBoundingClientRect()
        const rows = [...list.querySelectorAll('[data-turn-into-kind]')]
        return {
          title:el.querySelector('strong').textContent,
          fits:r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= visualViewport.height + 1,
          overflow:list.getBoundingClientRect().bottom > r.bottom || [el,list,...rows].some(e=>e.scrollWidth > e.clientWidth + 1),
          count: list.clientHeight / rows[0].offsetHeight,
          checked:list.querySelector('.lucide-check')?.parentElement.dataset.turnIntoKind,
          items:rows.map(b=>[b.dataset.turnIntoKind,b.querySelector('svg').getAttribute('class'),b.textContent]),
        }
      })
      console.log(width,name, data.title, data.count, data.checked, data.fits, data.overflow)
      assert.ok(data.fits && !data.overflow && Number.isInteger(data.count))
      assert.equal(data.title,insert ? 'Добавить блок' : 'Преобразовать в')
      assert.equal(data.checked,insert ? undefined : 'heading_2')
      assert.equal(data.items.length,10)
      if (!kinds) kinds = data.items
      assert.deepEqual(data.items,kinds)
      const rows = menu.locator('[data-turn-into-kind]')
      const active = menu.locator('[aria-selected=true]')
      assert.equal(await active.count(),1)
      await rows.nth(1).hover()
      assert.equal(await active.getAttribute('data-turn-into-kind'),'heading')
      await page.keyboard.press('ArrowDown')
      assert.equal(await active.getAttribute('data-turn-into-kind'),'heading_2')
      assert.equal(await rows.evaluateAll(rs=>rs.filter(r=>getComputedStyle(r).backgroundColor !== 'rgba(0, 0, 0, 0)').length),1)
      if (name === 'toolbar') {
        await menu.locator('input').fill('цит')
        assert.equal(await active.getAttribute('data-turn-into-kind'),'quote')
      }
      if (name === 'plus') {
        await page.keyboard.insertText('цит')
        await menu.locator('[data-turn-into-kind=quote][aria-selected=true]').waitFor()
        assert.equal(await menu.locator('strong').textContent(),'Добавить блок')
        await page.keyboard.press('Backspace')
        await page.keyboard.press('Backspace')
        await page.keyboard.press('Backspace')
      }
      await page.keyboard.press('Escape')
      await menu.waitFor({state:'hidden'})
    }
    await line.click()
    if (touch) await page.evaluate(()=>window.keyboard(300))
    else await line.evaluate(el => {
      const r = document.createRange()
      r.selectNodeContents(el)
      getSelection().removeAllRanges()
      getSelection().addRange(r)
    })
    await page.locator('.bn-type-compact').click()
    await check('toolbar')
    await line.click()
    if (touch) await page.locator('[data-editor-more]').click()
    else {
      await line.hover()
      await page.locator('.bn-side-menu [draggable=true]').first().click()
    }
    await page.locator('[data-block-action=turn-into]').click()
    await check('handle')
    await line.click()
    await line.evaluate(el => getSelection().collapse(el, el.childNodes.length))
    await page.keyboard.type('/')
    await check('slash')
    await page.keyboard.press('Backspace')
    if (!touch) await line.hover()
    await page.locator(touch ? '.bn-mobile-formatting-toolbar [data-test=dragHandleAdd]' : '.bn-side-menu [data-test=dragHandleAdd]').click()
    await check('plus',true)
    await page.close()
  }
} finally { await browser.close() }
