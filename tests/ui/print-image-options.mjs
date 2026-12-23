// Image formats, background, texture, persistence and a real download on a fictitious family.
import { browser, finish, ok, open, O, SHOTS, sleep } from './lib.mjs'
import { crowd } from './geo.mjs'
import { drawn, mode, pixel, segment, state } from './print-window.mjs'
import path from 'node:path'
import { mkdirSync, readFileSync } from 'node:fs'
import sharp from 'sharp'

await crowd()
const br = await browser()
// Downloads go with the screenshots: a run of the checks must not rewrite files the repository holds.
const out = path.join(SHOTS, 'print-export')
mkdirSync(out, { recursive: true })
for (const size of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  const { page, ctx, errors } = await open(br, size, { lang: 'en' })
  await page.goto(O); await page.locator('.pcard').first().waitFor({ timeout: 60000 }); await sleep(1000)
  const launch = page.getByRole('button', { name: 'Print or picture' }).first()
  if (!(await launch.isVisible())) await page.getByRole('button', { name: 'More', exact: true }).click()
  await launch.click()
  const d = page.getByRole('dialog'); await d.waitFor()
  await mode(page, 'Picture')
  await segment(page, 'Background', 'Custom color')
  await d.locator('input[type="color"]').evaluate((el) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, '#d9ead3'); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })) })
  await segment(page, 'Texture', 'Linen')
  await drawn(page)
  // Off the linen's threads (its tile is 16 pixels: threads at x 2 and y 5).
  const bg = await pixel(page, 9, 9)
  ok(`${size.width}px: custom background appears in preview`, (await state(page)).background === '#d9ead3' && Math.abs(bg[0] - 217) <= 2 && Math.abs(bg[1] - 234) <= 2 && Math.abs(bg[2] - 211) <= 2, bg.join(','))
  ok(`${size.width}px: controls and preview fit without horizontal overflow`, await d.evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
  await page.screenshot({ path: path.join(SHOTS, `print-options-${size.width}.png`) })
  if (size.width === 1440) {
    for (const [format, signature] of [['PNG', '89504e470d0a1a0a'], ['JPEG', 'ffd8ff'], ['WebP', 'WEBP']]) {
      await segment(page, 'Image format', format)
      if (format !== 'PNG') {
        await segment(page, 'Image quality', '80%')
        if (format === 'WebP') { await segment(page, 'Background', 'Custom color'); await page.screenshot({ path: path.join(SHOTS, 'print-options-1440-webp-quality.png') }) }
      }
      if (format === 'JPEG') {
        await segment(page, 'Background', 'Transparent')
        await drawn(page)
        const white = await pixel(page, 9, 9)
        ok('JPEG transparency selection previews as opaque white', white[3] === 255 && white.slice(0, 3).every((v) => v >= 235), white.join(','))
      }
      const downloadWait = page.waitForEvent('download')
      await d.getByRole('button', { name: 'Download the picture' }).click()
      const download = await downloadWait
      const name = download.suggestedFilename()
      const saved = path.join(out, name)
      await download.saveAs(saved)
      const bytes = readFileSync(saved)
      const actual = bytes.subarray(format === 'WebP' ? 8 : 0, format === 'WebP' ? 12 : signature.length / 2).toString(format === 'WebP' ? 'ascii' : 'hex')
      const okContent = format === 'WebP' ? actual === 'WEBP' : actual === signature
      const ext = format === 'PNG' ? '.png' : format === 'JPEG' ? '.jpg' : '.webp'
      ok(`real ${format} export has matching bytes and extension`, okContent && name.endsWith(ext), `${name} · ${actual}`)
      if (format === 'PNG') {
        const sample = await sharp(bytes).extract({ left: 0, top: 0, width: 8, height: 1 }).removeAlpha().raw().toBuffer()
        ok('real PNG contains the selected repeating texture', sample[0] !== sample[2 * 3])
      }
    }
    await segment(page, 'Background', 'Custom color')
    // The image settings are device-local and should survive closing and reopening the dialog.
    await d.getByRole('button', { name: 'Close' }).click().catch(() => page.keyboard.press('Escape'))
    await sleep(300)
    await page.getByRole('button', { name: 'Print or picture' }).first().click()
    await d.waitFor()
    const on = (group, name) => d.getByRole('radiogroup', { name: group, exact: true }).getByRole('radio', { name, exact: true }).isChecked()
    ok('format choice is restored after reopening', await on('Image format', 'WebP'))
    ok('color, texture and quality are restored after reopening', await d.locator('input[type="color"]').inputValue() === '#d9ead3' && await on('Texture', 'Linen') && await on('Image quality', '80%'))
  }
  ok(`${size.width}px: no browser errors`, errors.length === 0, errors.join(' | '))
  await ctx.close()
}
await br.close()
finish()
