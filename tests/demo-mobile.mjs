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
 const intercepted=await page.locator('.card-main').evaluateAll(cards=>cards.filter(el=>{
   const r=el.getBoundingClientRect()
   return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.matches('svg.hits .line-hit')
 }).map(el=>el.innerText))
 assert.deepEqual(intercepted,[])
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
     // A phone held sideways (max-height 500) gives the card the whole height and hides the tools while it is open (app/globals.css, 6a90d09a).
     if(width<=640&&height>500){
       const legend=page.locator('.view-tools .legend-toggle')
       assert(await legend.isVisible(), 'Legend hidden with a person open at '+width)
       assert(await page.locator('.view-tools').evaluate(el=>{
         const rail=el.getBoundingClientRect()
         return rail.bottom<=document.querySelector('aside.panel').getBoundingClientRect().top &&
           [...el.querySelectorAll('button')].filter(b=>b.offsetWidth).every(b=>{
             const r=b.getBoundingClientRect()
             return b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
           })
       }), 'Toolbar obstructed at '+width)
     }
     const strip=card.locator('.panel-tabs')
     await strip.getByRole('tab').last().tap()
     await page.waitForTimeout(350)
     assert(await strip.evaluate(el=>{const r=el.getBoundingClientRect(),t=el.querySelector('[aria-selected=true]').getBoundingClientRect();return t.left>=r.left-1&&t.right<=r.right+1}))
     await card.getByRole('button',{name:'Закрыть',exact:true}).first().tap()
     await card.waitFor({state:'hidden'})
   }
 }
 assert.deepEqual(issues,[])
 await page.setViewportSize({width:360,height:632})
 await page.getByRole('radio',{name:'Карта',exact:true}).tap()
 const track=page.locator('.map-track')
 await track.waitFor({timeout:20000})
 for (const [width,height] of [[320,568],[390,844],[844,390],[360,632]]) {
   await page.setViewportSize({width,height})
   await page.waitForTimeout(600)
   const clear=await track.evaluate(el=>{
     const r=el.getBoundingClientRect()
     return [.05,.5,.95].every(f=>el.contains(document.elementFromPoint(r.left+r.width*f,r.top+r.height/2)))
   })
   assert(clear,`Timeline obstructed at ${width}`)
   assert.equal(await page.locator('.assistant-entry').count(),0)
   await track.tap()
 }
 console.log('Map track reachable after rotation')
 await page.locator('.map-chronicle-add').tap()
 await page.getByRole('button',{name:'Включить и добавить'}).tap()
 const dialog=page.getByRole('dialog').last()
 await dialog.waitFor()
 for(const [width,height] of [[360,632],[844,390],[667,375]]){
   await page.setViewportSize({width,height})
   await page.waitForTimeout(350)
   for(const name of ['Сохранить','Отмена']){
     const button=dialog.getByRole('button',{name,exact:true})
     assert(await button.evaluate(el=>{
       const r=el.getBoundingClientRect()
       return r.bottom<=innerHeight && el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
     }),name+' inaccessible at '+width)
   }
 }
 await dialog.getByRole('button',{name:'Отмена',exact:true}).tap()
 await dialog.waitFor({state:'hidden'})
 console.log('Chronicle actions reachable after rotation')
}finally{await browser.close();if(!process.argv[2])await host.close()}
