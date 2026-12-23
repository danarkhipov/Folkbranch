import {chromium} from 'playwright-core'
import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
// Exercise the same fractional years as playback, including the short
// wedding stop. A year-by-year still alone misses collisions in transit.
function checkScenes(){
 const pins=[...document.querySelectorAll('.traveler')]
 const labels=[...document.querySelectorAll('.atlas text')].map(e=>e.getBoundingClientRect())
 const center=e=>{
  const r=e.firstChild.getBoundingClientRect()
  return {x:r.x+r.width/2,y:r.y+r.height/2,r:r.width/2+2}
 }
 if(pins.length!==7||labels.length!==10)throw Error('Missing map artwork')
 for(let year=1910;year<=1980;year+=.125){
  paintMap(year)
  // A face may pass over a city name while travelling; at home it must not cover one.
  const faces=pins.filter(e=>!e.hidden).map(e=>({...center(e),moving:e.classList.contains('moving')}))
  for(const [i,p] of faces.entries()){
   if(faces.slice(0,i).some(q=>!p.moving&&!q.moving&&Math.hypot(q.x-p.x,q.y-p.y)<q.r+p.r))throw Error('Overlapping portraits in '+year)
   if(!p.moving&&labels.some(b=>Math.hypot(Math.max(0,b.left-p.x,p.x-b.right),Math.max(0,b.top-p.y,p.y-b.bottom))<p.r))throw Error('Hidden city in '+year)
  }
 }
 const ivan=document.querySelector('.traveler .p-ivan').parentElement
 paintMap(1935.75)
 const moving=center(ivan)
 ivan.click()
 if(center(ivan).x!==moving.x)throw Error('Selecting a traveler rewound the map')
 ivan.click()
 {
  const wedding={ru:'Иван · Вологда',en:'Ivan · Vologda',es:'Iván · Vólogda',ca:'Ivan · Vólogda'}[document.documentElement.lang]
  const previous=document.querySelector('.prevEvent'),next=document.querySelector('.nextEvent')
  paintMap(1910.25)
  if(!previous.disabled)throw Error('Previous enabled during the first year')
  paintMap(1944)
  ivan.click()
  next.click()
  if(document.querySelector('.transport output').value!=='1945'||document.querySelector('.mapCaption').textContent!==wedding)throw Error('Missing wedding in Vologda')
  next.click()
  if(document.querySelector('.transport output').value!=='1946'||!next.disabled)throw Error('Unrelated events in Ivan’s timeline')
  ivan.click()
 }
 paintMap(1910)

 const people=()=>[...document.querySelectorAll('.drawing .twig:not([hidden])')]
 drawTree(0)
 const start=people()
 const initial=start[0].firstChild.getBoundingClientRect().width
 drawTree(11700)
 const finish=people()
 if(start.length!==7||finish.length!==13)throw Error('Wrong number of relatives')
 if(finish[0].firstChild.getBoundingClientRect().width>initial*0.95)throw Error('Tree did not zoom out '+Math.round(finish[0].firstChild.getBoundingClientRect().width)+' of '+Math.round(initial))
 if(finish.some(e=>parseFloat(getComputedStyle(e.querySelector('span')).fontSize)<9))throw Error('Small names')
}

const root=fileURLToPath(new URL('../site',import.meta.url))
const out=fileURLToPath(new URL('build',import.meta.url))
fs.mkdirSync(out,{recursive:true})
fs.mkdirSync('.local',{recursive:true})
const profile=fs.mkdtempSync(path.resolve('.local','landing-home-'))
const b=await chromium.launchPersistentContext(profile,{headless:true,args:['--use-mock-keychain','--password-store=basic']})
const paths=['/','/es/','/ru/','/ca/']
const errors=[]
let reference
try {
for(const path of paths){
 const lang=path.split('/')[1]||'en'
 const page=await b.newPage()
 await page.setViewportSize({width:390,height:844})
 page.on('pageerror',e=>errors.push([lang,e.message]))
 await page.route('**/*',r=>{
  let u=new URL(r.request().url())
  if(u.origin!=='https://folkbranch.com')return r.abort()
  const file=root+u.pathname+(u.pathname.endsWith('/')?'index.html':'')
  if(!fs.existsSync(file)){errors.push([lang,u.pathname]);return r.abort()}
  return r.fulfill({path:file})
 })
 await page.goto('https://folkbranch.com'+path)
 await page.evaluate(async()=>{await document.fonts.ready;await Promise.all([...document.images].map(i=>{i.loading='eager';return i.decode()}))})
 const sections=await page.locator('main section').evaluateAll(es=>es.map(e=>e.id))
 reference??=sections
 assert.deepEqual(sections,reference)
 assert.equal(await page.locator('html').getAttribute('lang'),lang)
 assert.deepEqual(await page.locator('.locale a').evaluateAll(es=>es.map(e=>e.pathname)),paths)
 assert.equal(await page.locator('.locale [aria-current]').getAttribute('href'),path)
 assert.equal(await page.locator('link[rel=canonical]').getAttribute('href'),'https://folkbranch.com'+path)
 assert.equal(await page.locator('.hero .actions a').first().getAttribute('href'),'https://demo.folkbranch.com/?lang='+lang)
 const missing=await page.evaluate(()=>[...document.links].filter(e=>e.origin===location.origin&&e.pathname===location.pathname&&e.hash&&!document.getElementById(e.hash.slice(1))).map(e=>e.hash))
 assert.deepEqual(missing,[])
 console.log(lang,sections.length,'sections',await page.locator('img').count(),'images',missing)
 for(const width of [320,360,390,430,768,900,1024,1440]){
  await page.setViewportSize({width,height:844})
  const overflow=await page.evaluate(()=>[...document.querySelectorAll('body,h1,h2,h3,.hero .actions,header.n1,.guideLink,.badgeTopic article,footer')].filter(e=>e.clientWidth&&e.scrollWidth>e.clientWidth+2).map(e=>[e.className||e.tagName,e.scrollWidth-e.clientWidth,e.innerText.slice(0,20)]))
  if(overflow.length)errors.push([lang,width,overflow])
  if([390,1440].includes(width)){
   await page.screenshot({path:out+'/'+lang+width+'.jpg'})
   await page.locator('.itabs').evaluateAll(groups=>{
    for(const group of groups){
     const initial=group.querySelector('[aria-selected=true]')
     const height=group.offsetHeight
     for(const tab of group.querySelectorAll('[role=tab]')){
      tab.click()
      if(group.offsetHeight!==height)throw Error('Tab changed height: '+tab.id)
     }
     initial.click()
    }
   })
  }
 }
 await page.setViewportSize({width:390,height:844})
 await page.locator('.agent').evaluate(e=>e.scrollIntoView({block:'center'}))
 await page.waitForFunction(()=>document.querySelector('.agent.running .typing')?.innerText.trim().length>4,null,{timeout:6000})
 await page.evaluate(()=>window.eval('replay(11700,true)'))
 await page.locator('.agent').screenshot({path:out+'/'+lang+'-agent.jpg'})
 await page.locator('.journey').evaluate(e=>e.scrollIntoView({block:'center'}))
 await page.waitForSelector('.journey.running',{timeout:4000})
 await page.locator('.mapToggle').click()
 await page.locator('.journey input').press('Home')
 for(const width of [1440,390]){
  await page.setViewportSize({width,height:844})
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))))
  await page.evaluate(checkScenes)
 }
 await page.locator('.journey').screenshot({path:out+'/'+lang+'-map.jpg'})
 await page.locator('.mapToggle').click()
 await page.waitForSelector('.journey.running',{timeout:4000})
 if(lang!=='ru')assert.deepEqual(await page.locator('main').evaluate(e=>e.innerText.match(/[а-яё]+/gi)||[]),[])
 await page.locator('.notes').evaluate(e=>e.scrollIntoView({block:'center'}))
 await page.waitForFunction(()=>document.querySelector('.notes').style.getPropertyValue('--spread')==='1',null,{timeout:5000})
 await page.locator('.send').evaluate(e=>e.scrollIntoView({block:'center'}))
 await page.waitForSelector('.messageLink.copied',{timeout:12000})
 await page.locator('.printing').evaluate(e=>e.scrollIntoView({block:'center'}))
 await page.waitForSelector('.generate:visible',{timeout:5000})
 assert.equal(await page.locator('.generate').evaluate(el=>el.matches('button,a,[role=button]')),false)
 await page.waitForSelector('.printing .slide:last-child:visible')
 await page.waitForTimeout(950)
 await page.locator('.printing').screenshot({path:out+'/'+lang+'-print.jpg'})
 await page.close()
}
console.log(JSON.stringify(errors).slice(0,1400))
assert.equal(errors.length,0)
}finally{await b.close();fs.rmSync(profile,{recursive:true,force:true})}
