import {chromium} from 'playwright-core'
import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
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
  if([390,1440].includes(width))await page.screenshot({path:out+'/'+lang+width+'.jpg'})
 }
 for(const width of [390,1440]){
  await page.setViewportSize({width,height:844})
  const mismatches=await page.locator('.fcw').evaluate(table=>{
   const failures=[]
   const options=[...table.querySelectorAll('input[name=rival]')]
   if(options.length!==5||table.querySelectorAll('tbody tr').length<13)failures.push('missing comparison rows or options')
   for(const option of options){
    if(innerWidth>=1150&&!option.checked)continue
    option.checked=true
    for(const row of table.querySelectorAll('tbody tr')){
     const cells=[...row.cells].slice(1).filter(cell=>cell.clientWidth)
     if(cells.length!==(innerWidth>=1150?6:2))failures.push(row.innerText)
     for(const cell of cells){
      const wins=cell.dataset.wins?.split(' ').filter(Boolean)||[]
      const winner=cell.dataset.result==='other'||(innerWidth>=1150?wins.length>0:wins.includes(option.value))
      const marked=getComputedStyle(cell,'::before').content.includes('✓')
      const green=getComputedStyle(cell).backgroundColor==='rgb(220, 233, 218)'
      if(marked!==winner||green!==winner)failures.push(cell.innerText)
     }
    }
   }
   options[0].checked=true
   return failures
  })
  assert.deepEqual(mismatches,[],lang+' '+width)
 }
 await page.setViewportSize({width:390,height:844})
 assert(await page.locator('header .demo-direct').isVisible())
 assert(await page.locator('.agent .request').isVisible())
 assert((await page.locator('.agent .request').innerText()).includes('11'))
 assert(await page.locator('.shareDialog').evaluate(el=>getComputedStyle(el).opacity==='1'))
 assert(await page.locator('.printing .slide:first-child img').evaluate(el=>el.naturalWidth>0 && getComputedStyle(el.closest('.slide')).opacity==='1'))
 await page.locator('.agent').evaluate(e=>e.scrollIntoView({block:'center'}))
 await page.waitForSelector('.agent.running .request',{timeout:6000})
 await page.evaluate(()=>window.eval('replay(11700,true)'))
 await page.locator('.agent').screenshot({path:out+'/'+lang+'-agent.jpg'})
 await page.locator('.journey').evaluate(e=>e.scrollIntoView({block:'center'}))
 await page.waitForSelector('.journey.running',{timeout:4000})
 await page.locator('.mapToggle').click()
 await page.locator('.journey input').press('Home')
 await page.locator('.journey').screenshot({path:out+'/'+lang+'-map.jpg'})
 await page.locator('.mapToggle').click()
 await page.waitForSelector('.journey.running',{timeout:4000})
 if(lang==='en'||lang==='es')assert.deepEqual(await page.locator('main').evaluate(e=>e.innerText.match(/[а-яё]+/gi)||[]),[])
 await page.locator('.notes').evaluate(e=>e.scrollIntoView({block:'center'}))
 await page.waitForFunction(()=>document.querySelector('.notes').style.getPropertyValue('--spread')==='1',null,{timeout:5000})
 await page.locator('.send').evaluate(e=>e.scrollIntoView({block:'center'}))
 await page.waitForSelector('.messageLink.copied',{timeout:12000})
 await page.locator('.printing').evaluate(e=>e.scrollIntoView({block:'center'}))
 await page.waitForSelector('.generate:visible',{timeout:5000})
 await page.locator('.generate').click()
 await page.waitForTimeout(950)
 await page.locator('.printing').screenshot({path:out+'/'+lang+'-print.jpg'})
 await page.close()
}
console.log(JSON.stringify(errors).slice(0,1400))
assert.equal(errors.length,0)
}finally{await b.close();fs.rmSync(profile,{recursive:true,force:true})}
