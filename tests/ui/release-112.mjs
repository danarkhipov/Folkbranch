// 1.12 keeps the published formats and scope picker. Check the files, not only the buttons.
import assert from 'node:assert/strict'
import { stat } from 'node:fs/promises'
import path from 'node:path'
import { browser, COOKIE, O, open, shot, SHOTS } from './lib.mjs'

const response = await fetch(O + '/api/v1/graph', { headers: { cookie: COOKIE } })
const person = (await response.json()).persons.find(p => p.birthDate && p.birthPlace && !p.hidden)
assert.ok(person)
const br = await browser()
try {
  for (const width of [390, 820]) {
    const { page, ctx, errors } = await open(br, { width, height: width === 390 ? 844 : 1024 })
    await page.goto(O + '/?p=' + person.id)
    await page.getByRole('tab', { name: 'Details' }).click()
    const row = page.locator('[data-vital=birthDate]')
    await row.waitFor()
    assert.ok((await row.innerText()).includes(person.birthPlace))
    assert.equal(await page.locator('#f-birth-date').count(), 0)
    assert.equal(await page.locator('.look-btn').count(), 0)
    assert.ok(await row.evaluate(el => el.scrollWidth <= el.clientWidth))
    await page.locator('.fb-loader-screen.cover').first().waitFor({ state: 'hidden' })
    await shot(page, 'details-' + width)
    const edit = page.locator('[data-test=edit-basics]')
    await edit.click()
    await page.locator('#f-birth-date').waitFor()
    await edit.click()
    await row.waitFor()
    assert.deepEqual(errors, [])
    console.log('Details', width, await row.innerText())
    await ctx.close()
  }
  for (const [mode, fileType, ext] of [['one', 'pdf', 'pdf'], ['sheets', 'pdf', 'pdf'], ['one', 'svg', 'svg'], ['image', 'pdf', 'png']]) {
    const { page, ctx, errors } = await open(br, { width: 1440, height: 900 })
    await page.addInitScript(settings => localStorage.setItem('folkbranch.print.settings', JSON.stringify(settings)), { mode, fileType, imageType: 'jpeg', background: 'color', dpi: 150 })
    await page.goto(O)
    if ((mode === 'one' && ext === 'pdf') || mode === 'image') {
      await page.waitForFunction(async () => !!(await caches.match('/atlas/labels.json')), null, { timeout: 60000 })
      await page.waitForTimeout(7000)
      await ctx.setOffline(true)
    }
    await page.getByRole('button', { name: 'Print or picture' }).first().click()
    await page.getByRole('img', { name: 'How the chart fits on paper' }).waitFor()
    assert.equal(await page.locator('.look-btn').count(), 0)
    await page.locator('.fb-loader-screen.cover').first().waitFor({ state: 'hidden' })
    await shot(page, 'print-' + mode + '-' + ext)
    const [download] = await Promise.all([
      page.waitForEvent('download', { timeout: 60000 }),
      page.getByRole('button', { name: ext === 'png' ? 'Download the picture' : 'Download ' + ext.toUpperCase() }).click(),
    ])
    assert.ok(download.suggestedFilename().endsWith('.' + ext))
    const file = path.join(SHOTS, mode + '.' + ext)
    await download.saveAs(file)
    const bytes = (await stat(file)).size
    assert.ok(bytes > 1000)
    assert.deepEqual(errors, [])
    console.log(mode, ext, bytes)
    await ctx.close()
  }
} finally {
  await br.close()
}
