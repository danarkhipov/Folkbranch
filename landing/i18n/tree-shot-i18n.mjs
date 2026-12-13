// Render the translated, final animation frame using the real landing scene.
import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath, pathToFileURL} from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const site = path.resolve(here, '../site')
const folkbranch = '/Users/daniel/My Projects/Personal/folkbranch'
const {findPlaywright} = await import(pathToFileURL(folkbranch + '/tools/ref-board/lib.mjs'))
const profile = fs.mkdtempSync(path.join(here, 'build', 'browser-profile-'))
const context = await findPlaywright().chromium.launchPersistentContext(profile, {
  headless:true, args:['--use-mock-keychain','--password-store=basic'],
  viewport:{width:1440,height:1050}, deviceScaleFactor:2,
})
try {
  const page = context.pages()[0]
  for (const lang of ['en', 'es']) {
    const output = path.join(here, 'build', lang)
    await page.route('**/*', route => {
      const url = new URL(route.request().url())
      let file
      if (url.pathname === '/') file = path.join(output, 'index.html')
      else if (url.pathname === '/scenes.js') file = path.join(output, 'scenes.js')
      else if (url.pathname.startsWith('/assets/')) file = path.join(site, url.pathname)
      else return route.abort()
      if (!fs.existsSync(file)) return route.abort()
      return route.fulfill({path:file})
    })
    await page.goto('https://landing.invalid/', {waitUntil:'load'})
    await page.evaluate(() => document.fonts.ready)
    await page.addStyleTag({content:`
      .canvas .agent .drawing{height:auto!important;width:675px!important;aspect-ratio:0.79!important}
      .drawing .family{inset:3% 3% 1%}
      .drawing>b,.agent .pause{display:none!important}
    `})
    const drawing = page.locator('.drawing')
    await drawing.scrollIntoViewIfNeeded()
    await page.evaluate(() => window.eval('replay(11700,true)'))
    fs.mkdirSync(path.join(output, 'art'), {recursive:true})
    await drawing.screenshot({path:path.join(output, 'art', 'legend.png')})
    await page.unrouteAll({behavior:'wait'})
  }
} finally {
  await context.close()
  fs.rmSync(profile, {recursive:true, force:true})
}
