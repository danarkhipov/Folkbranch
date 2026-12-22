// Check the expanded marker catalogue and Railway card on the published static homes.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { createStaticPreviewServer } from '../../tests/static-preview-server.mjs'

const host = createStaticPreviewServer('landing/site')
const origin = await host.listen()
const browser = await chromium.launch({ headless:true, args:['--use-mock-keychain','--password-store=basic'] })
try {
  for (const path of ['/', '/ru/', '/es/', '/ca/']) for (const viewport of [{width:390,height:844},{width:820,height:1180},{width:1180,height:820}]) {
    const context = await browser.newContext({ viewport, hasTouch:true })
    const page = await context.newPage()
    await page.route('**/*',route=>route.request().url().startsWith(origin)?route.continue():route.abort())
    await page.goto(origin + path)
    await page.evaluate(()=>document.fonts.ready)
    const cards = await page.locator('#badges .badgeTopic:visible').evaluateAll(els=>els.map(el=>el.getBoundingClientRect().toJSON()))
    assert.equal(cards.length,5)
    for (const [i,a] of cards.entries()) for (const b of cards.slice(i+1))
      assert(a.right<=b.left || b.right<=a.left || a.bottom<=b.top || b.bottom<=a.top, `${path} ${viewport.width}: examples overlap`)
    const toggle = page.locator('.badgePanel button.catalog')
    await toggle.click()
    const result = await page.locator('#badges').evaluate(el => {
      const root=el.getBoundingClientRect()
      const cards=[...el.querySelectorAll('.badgeTopic')].map(x=>{const r=x.getBoundingClientRect();return {x:Math.round(r.x),top:r.top,bottom:r.bottom,left:r.left,right:r.right}})
      const columns=[...new Set(cards.map(x=>x.x))].map(x=>cards.filter(y=>y.x===x).sort((a,b)=>a.top-b.top))
      return { expanded:el.classList.contains('expanded'),root:{left:root.left,right:root.right},cards, gaps:columns.flatMap(col=>col.slice(1).map((card,i)=>card.top-col[i].bottom)),columns:columns.length }
    })
    assert(result.expanded && result.cards.length > 1, `${path} ${viewport.width}: not expanded`)
    assert(result.cards.every(c=>c.left>=result.root.left-1 && c.right<=result.root.right+1), `${path} ${viewport.width}: card outside catalogue`)
    assert(result.gaps.every(g=>g>=-1 && g<=20), `${path} ${viewport.width}: vertical gaps ${result.gaps}`)
    const railway = await page.locator('.railway-install a').evaluate(el=>{const t=el.querySelector('strong'),r=t.getBoundingClientRect();return {width:r.width,scroll:t.scrollWidth,lines:r.height/parseFloat(getComputedStyle(t).lineHeight),arrow:!!el.querySelector(':scope > .fb-ext:last-child')}})
    assert(railway.width >= railway.scroll-1 && railway.lines < 1.5 && railway.arrow, `${path} ${viewport.width}: ${JSON.stringify(railway)}`)
    console.log(path, viewport.width, `columns=${result.columns}`)
    await context.close()
  }
} finally { await browser.close(); await host.close() }
