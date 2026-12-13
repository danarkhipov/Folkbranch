import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {createStaticPreviewServer} from './static-preview-server.mjs'
const host=createStaticPreviewServer('.local/browser-demo-website')
const origin=process.argv[2]||await host.listen()
const browser=await chromium.launch({headless:true,args:['--use-mock-keychain','--password-store=basic']})
try {
 const page=await browser.newPage({viewport:{width:360,height:632},hasTouch:true,isMobile:true})
 page.setDefaultTimeout(8000)
 await page.goto(origin+'/?lang=ru')
 await page.locator('.pcard').first().waitFor({timeout:30000})
 await page.waitForTimeout(1600)
 const card=page.locator('aside.panel')
 const issues=[]
 for (const [width,height] of [[360,632],[320,568],[390,844],[640,360],[844,390],[1280,800]]) {
   await page.setViewportSize({width,height})
   await page.waitForTimeout(350)
   if(!await card.isVisible()) {
    const point=await page.locator('.pcard').evaluateAll(els=>els.map(el=>{const r=el.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;return el.contains(document.elementFromPoint(x,y))?[x,y]:null}).find(Boolean))
    assert(point,'No selectable people')
    await page.touchscreen.tap(...point)
   }
   await card.waitFor()
   await page.waitForTimeout(300)
   const data=await card.evaluate(el=>{
     const tabs=[...el.querySelectorAll('.panel-tabs [role=tab]')]
     const r=el.getBoundingClientRect()
     return {top:r.top,warning:document.querySelector('#demo-warning').getBoundingClientRect().bottom,rows:new Set(tabs.map(t=>t.offsetTop)).size,ai:!!document.querySelector('.assistant-entry'),overflow:document.documentElement.scrollWidth>innerWidth}
   })
   console.log(width,data)
   if(data.top<data.warning||data.rows!==1||data.ai||data.overflow)issues.push(width)
   if(!issues.length){
     const strip=card.locator('.panel-tabs')
     await strip.getByRole('tab').last().tap()
     await page.waitForTimeout(350)
     assert(await strip.evaluate(el=>{const r=el.getBoundingClientRect(),t=el.querySelector('[aria-selected=true]').getBoundingClientRect();return t.left>=r.left-1&&t.right<=r.right+1}))
     await card.getByRole('button',{name:'Закрыть',exact:true}).first().tap()
     await card.waitFor({state:'hidden'})
   }
 }
 assert.deepEqual(issues,[])
}finally{await browser.close();if(!process.argv[2])await host.close()}
