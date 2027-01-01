// While the print window makes a file, its preview waits: the two drawings at once made the file half again as slow. A
// change made meanwhile is drawn after the file is made, cancelled or failed. The file is kept in the making as long as the
// check needs by holding the job on its way to the worker.
import { open, ok, finish, sleep, browser, shot, O } from './lib.mjs'

const br = await browser()
const { page, ctx, errors } = await open(br, { width: 1440, height: 900 })
// Every drawing, the preview's and the file's alike, is made in a worker of its own.
await ctx.addInitScript(() => {
  window.__workers = 0
  window.__hold = false
  window.__held = []
  window.Worker = class extends window.Worker {
    constructor(...args) { super(...args); window.__workers++ }
    postMessage(...args) {
      if (!window.__hold) return super.postMessage(...args)
      window.__hold = false
      window.__held.push({ worker: this, send: () => super.postMessage(...args) })
    }
  }
})

await page.goto(O)
await page.locator('.card-main').first().waitFor({ timeout: 60000 })
await page.locator('.fb-loader-screen').waitFor({ state: 'detached', timeout: 60000 }).catch(() => {})
await sleep(2000)
await page.getByRole('button', { name: 'Print or picture' }).first().click()
const dialog = page.getByRole('dialog')
const preview = dialog.locator('[data-print=preview]')
const ready = () => dialog.locator('[data-print=preview][data-preview=ready]').waitFor({ timeout: 60000 })
const workers = () => page.evaluate(() => window.__workers)
const drawing = () => dialog.locator('[data-print=drawing]').getAttribute('src', { timeout: 2000 }).catch(() => null)
const paper = async (name) => {
  await dialog.getByRole('combobox', { name: 'Paper' }).click()
  await page.getByRole('option', { name }).click()
}
const download = dialog.getByRole('button', { name: /Download PDF|Preparing/ })
await ready()

const start = async () => {
  await page.evaluate(() => { window.__hold = true; window.__held = [] })
  await download.click()
  await page.waitForFunction(() => window.__held.length === 1, null, { timeout: 30000 })
}

// A change while the file is being made, then Cancel.
let shown = await drawing(), before = await workers()
await start()
await sleep(800)
ok('while the file is being made the drawing on the screen stays, with no mark turning over it', (await drawing()) === shown && (await preview.locator('.fb-loader').count()) === 0)
await paper(/^A4/)
await sleep(2000)
ok('nothing but the file is drawn meanwhile, whatever is changed', (await workers()) === before + 1, `${(await workers()) - before} drawings begun`)
await shot(page, 'print-saving')
await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
await ready()
ok('after Cancel the preview draws what changed', (await drawing()) !== shown && (await workers()) === before + 2, `${(await workers()) - before} drawings begun`)

// The same with a file that fails.
shown = await drawing()
before = await workers()
await start()
await paper(/^A2/)
await sleep(2000)
ok('a second file holds the preview back too', (await workers()) === before + 1, `${(await workers()) - before} drawings begun`)
await page.evaluate(() => window.__held[0].worker.dispatchEvent(new ErrorEvent('error', { cancelable: true })))
await dialog.locator('[data-export=failed]').waitFor({ timeout: 30000 })
await ready()
ok('after a file that failed the preview draws what changed', (await drawing()) !== shown)

// And with one that is made to the end: once, and not again for what is already drawn.
await sleep(1500)
before = await workers()
const [file] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), download.click()])
await file.path()
await sleep(1500)
ok('a file made with nothing changed leaves the drawing as it was: the file was the only work', (await workers()) === before + 1, `${(await workers()) - before} drawings begun`)
await shot(page, 'print-saved')
ok('nothing broke on the page', errors.length === 0, errors.slice(0, 2).join(' | '))
await ctx.close()
await br.close()
finish()
