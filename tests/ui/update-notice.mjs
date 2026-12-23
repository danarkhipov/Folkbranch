// The owner sees a new release in the normal app, including after a reload.
import { browser, finish, ok, open, O, sleep } from './lib.mjs'

const br = await browser()
const { page, ctx, errors } = await open(br, { width: 1440, height: 900 }, { lang: 'en' })
await page.goto(O)
await page.locator('.pcard').first().waitFor({ timeout: 30000 })
const settings = page.getByRole('button', { name: 'Settings. A new version is out' })
await settings.first().waitFor({ timeout: 30000 })
ok('Settings announces the new release', await settings.count() > 0)
await settings.first().click()
await page.getByText('Version released: 9999.0.0', { exact: false }).waitFor({ timeout: 30000 })
ok('the notice shows the release version', await page.getByText('Version released: 9999.0.0', { exact: false }).isVisible())
ok('the release notes link points to the announced release', await page.getByRole('link', { name: "What's new in this version" }).getAttribute('href') === 'https://example.org/releases/v9999.0.0')
await page.reload()
await settings.first().waitFor({ timeout: 30000 })
ok('the notice is available after a reload', await settings.count() > 0)
await sleep(100)
// The button, on a stand-in server: the installer brings a build newer than the one announced. That is success, not "did not work".
let running = '1.0.0'
await page.route('**/api/v1/update', (route) => route.fulfill({ json: route.request().method() === 'POST'
  ? { started: true, version: '9999.0.0', backup: 'backups/before-update/x/family.db' }
  : { current: running, latest: '9999.0.0', newer: true, updating: false, how: { kind: 'local', button: true, back: { text: 'The way back.', command: 'cd "x" && ./folkbranch start' } } } }))
await page.reload()
await settings.first().click()
await page.getByText('If the new version does not start').click()
ok('the way back is there before updating', await page.getByText('cd "x" && ./folkbranch start').isVisible())
await page.getByRole('button', { name: 'Update now' }).click()
await page.getByRole('button', { name: 'Update', exact: true }).click()
const reloaded = page.waitForEvent('load', { timeout: 30000 }).then(() => true, () => false)
running = '9999.0.1'
ok('the page reloads by itself on a newer build than announced', await reloaded)
ok('and never says the update did not work', !(await page.getByText('The update did not work', { exact: false }).count()))
ok('no page errors', errors.length === 0, errors.join(' | '))
await ctx.close()
await br.close()
finish()
