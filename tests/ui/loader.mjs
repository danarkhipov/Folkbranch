// The loader on the app's opening (components/ui/loader.tsx). The first time in a browser the mark shows at once and
// makes at least one whole turn before the tree, even when the tree is ready sooner. After that a quick load shows
// nothing, and a slow one shows the mark only after 0.4 s. Whenever it shows, it stops at rest, never mid-turn.
import { browser, finish, ok, open, O, shot, sleep } from './lib.mjs'

// Watches the loader every frame from the start of the page: when it was seen and shown, when it began to go, and
// whether the mark was still turning then.
const watch = () => {
  const fb = (window.__loader = { maxOpacity: 0 })
  const look = () => {
    const now = performance.now()
    const screen = document.querySelector('.fb-loader-screen')
    if (screen) {
      fb.seenAt ??= now
      const mark = screen.querySelector('.fb-loader')
      const opacity = +getComputedStyle(mark).opacity
      fb.maxOpacity = Math.max(fb.maxOpacity, opacity)
      if (opacity > 0.5) fb.shownAt ??= now
      if (screen.hasAttribute('data-first')) fb.first = true
      fb.label ??= screen.getAttribute('aria-label')
      fb.role ??= screen.getAttribute('role')
      if (screen.classList.contains('leaving')) {
        fb.leftAt ??= now
        fb.turnAtLeave ??= getComputedStyle(mark).transform
        fb.turningAtLeave ??= mark.getAnimations().some((a) => a.animationName === 'fb-turn' && a.playState === 'running')
      }
    } else if (fb.seenAt != null) fb.goneAt ??= now
    if (document.querySelector('.pcard')) fb.treeAt ??= now
    requestAnimationFrame(look)
  }
  requestAnimationFrame(look)
}
const seen = (page) => page.evaluate(() => window.__loader)

const br = await browser()
const { page, ctx, errors } = await open(br, { width: 1440, height: 900 })
await ctx.addInitScript(watch)

// First visit: a fresh browser, nothing in its storage.
await page.goto(O + '/', { waitUntil: 'commit' })
await sleep(350)
await shot(page, 'loader-first-visit')
await page.locator('.pcard').first().waitFor({ timeout: 60000 })
await sleep(2000)
const first = await seen(page)
ok('first visit: the mark is a status called by name', first.role === 'status' && !!first.label, `${first.role} «${first.label}»`)
ok('first visit: the mark shows at once, without the 0.4 s wait', first.first === true && first.shownAt != null, JSON.stringify(first))
ok('first visit: it makes a whole turn before it goes, though the tree was ready sooner', first.leftAt - first.shownAt >= 900, `shown ${Math.round(first.shownAt)} ms, tree ${Math.round(first.treeAt)} ms, leaving ${Math.round(first.leftAt)} ms`)
ok('first visit: it stops at rest, not mid-turn', first.turnAtLeave === 'none' && first.turningAtLeave === false, `${first.turnAtLeave}, turning ${first.turningAtLeave}`)
ok('first visit: then it is gone and the tree is there', first.goneAt != null && (await page.locator('.fb-loader-screen').count()) === 0)
ok('first visit: remembered in this browser', (await page.evaluate(() => localStorage.getItem('folkbranch-loader-seen'))) === '1')
await shot(page, 'loader-first-visit-after')

// Repeat visit: the same browser.
await page.reload()
await page.locator('.pcard').first().waitFor({ timeout: 60000 })
await sleep(1500)
const again = await seen(page)
ok('repeat visit: no first-visit hold', !again.first, JSON.stringify(again))
if (again.treeAt < 350) ok('repeat visit: a quick load shows no mark at all', again.maxOpacity === 0, `tree after ${Math.round(again.treeAt)} ms, mark opacity up to ${again.maxOpacity}`)
else ok('repeat visit: a slow load shows the mark only after 0.4 s and stops it at rest', (again.shownAt ?? Infinity) >= 400 && (again.turnAtLeave ?? 'none') === 'none', JSON.stringify(again))
ok('repeat visit: nothing left over the tree', (await page.locator('.fb-loader-screen').count()) === 0)

ok('no script error', errors.length === 0, errors.join(' | '))
await ctx.close()
await br.close()
finish()
