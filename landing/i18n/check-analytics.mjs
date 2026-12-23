// Browser test: mock PostHog, never send an event to the real service.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'

const here=path.dirname(fileURLToPath(import.meta.url))
const require=createRequire(import.meta.url)
const {chromium}=require('playwright-core')
const source=fs.readFileSync(path.join(here,'../site/analytics.js'),'utf8')
fs.mkdirSync(path.join(here,'build'),{recursive:true})
const profile=fs.mkdtempSync(path.join(here,'build','analytics-profile-'))
const context=await chromium.launchPersistentContext(profile,{headless:true,args:['--use-mock-keychain','--password-store=basic']})
try {
  const page=context.pages()[0], events=[]
    await page.addInitScript(() => { Object.defineProperty(navigator, 'webdriver', { get: () => false }); Object.defineProperty(navigator, 'userAgent', { get: () => 'Mozilla/5.0 Chrome/131' }) })
  await page.route('**/*',async route=>{
    const request=route.request(), url=new URL(request.url())
    if(url.hostname==='landing.invalid') return route.fulfill({contentType:'text/html',body:`<!doctype html><html lang="en"><head><script defer data-ph-project="phc_test" src="/analytics.js"></script></head><body><header></header><main><section id="how"><a href="https://example.com/?token=private-marker">Example</a><button id="test">Test</button><input value="private-marker"></section></main><footer></footer></body></html>`})
    if(url.hostname==='eu.i.posthog.com') {
      if(request.method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-methods':'POST, OPTIONS','access-control-allow-headers':'content-type'}})
      assert.equal(request.method(),'POST')
      assert(!request.headers().referer)
      const body=request.postDataJSON()
      assert.equal(body.api_key,'phc_test')
      assert(!JSON.stringify(body).includes('private-marker'))
      events.push(...body.batch)
      return route.fulfill({json:{status:1},headers:{'access-control-allow-origin':'*'}})
    }
    return route.abort()
  })
  await page.route('https://landing.invalid/analytics.js',r=>r.fulfill({contentType:'application/javascript',body:source}))
  let policy='prompt RU'
  await page.route('https://landing.invalid/analytics-policy',r=>r.fulfill({body:policy}))
  await page.goto('https://landing.invalid/',{waitUntil:'networkidle'})
  assert(await page.locator('#fb-consent-panel').isVisible())
  assert.equal(events.length,0)
  await page.goto('https://landing.invalid/?secret=private-marker#private-marker')
  await page.waitForTimeout(300)
  assert.equal(events.length,0,'No events may be sent before consent')
  await page.getByRole('button',{name:'Allow'}).click()
  await page.waitForTimeout(300)
  assert.equal(events.filter(e=>e.event==='$pageview').length,1)
  await page.locator('#test').click()
  await page.waitForTimeout(200)
  assert(events.some(e=>e.event==='landing_action' && e.properties.action==='button'))
  await page.reload()
  await page.waitForTimeout(200)
  assert.equal(events.filter(e=>e.event==='$pageview').length,2,'Consent persists across reloads')
  await page.getByRole('button',{name:'Analytics choices'}).click()
  await page.getByRole('button',{name:'No thanks'}).click()
  let count=events.length
  await page.locator('#test').click()
  await page.reload()
  await page.waitForTimeout(300)
  assert.equal(events.length,count,'Withdrawal and reload must stop analytics')
  assert.equal(await page.locator('#fb-consent-panel').isVisible(),false)
  await page.evaluate(()=>localStorage.removeItem('folkbranch-analytics-choice-v1'))
  await page.reload()
  await page.getByRole('button',{name:'No thanks'}).click()
  await page.locator('#test').click()
  await page.waitForTimeout(200)
  assert.equal(events.length,count,'Declining initially must not send events')
  await page.getByRole('button',{name:'Analytics choices'}).click()
  await page.getByRole('button',{name:'Allow'}).click()
  await page.waitForTimeout(200)
  assert.equal(events.filter(e=>e.event==='$pageview').length,3,'Allowing after rejection starts collection')
  await page.getByRole('button',{name:'Analytics choices'}).click()
  await page.getByRole('button',{name:'No thanks'}).click()
  count=events.length
  await page.evaluate(()=>localStorage.setItem('folkbranch-analytics-choice-v1','allow'))
  await page.addInitScript(()=>Object.defineProperty(navigator,'globalPrivacyControl',{value:true}))
  await page.reload()
  await page.waitForTimeout(200)
  assert.equal(events.length,count,'A browser privacy signal overrides saved consent')
  await page.getByRole('button',{name:'Analytics choices'}).click()
  assert(await page.getByRole('button',{name:'Allow'}).isDisabled())
  // Countries where a notice is enough: counting starts, the box says so, and Turn off stops it.
  const free=await context.newPage()
  await free.addInitScript(() => { Object.defineProperty(navigator, 'webdriver', { get: () => false }); Object.defineProperty(navigator, 'userAgent', { get: () => 'Mozilla/5.0 Chrome/131' }) })
  const seen=[]
  await free.route('**/*',async route=>{
    const url=new URL(route.request().url())
    if(url.hostname==='notice.invalid' && url.pathname==='/analytics.js') return route.fulfill({contentType:'application/javascript',body:source})
    if(url.hostname==='notice.invalid' && url.pathname==='/analytics-policy') return route.fulfill({body:'notice GE'})
    if(url.hostname==='notice.invalid') return route.fulfill({contentType:'text/html',body:'<!doctype html><html lang="en"><head><script defer data-ph-project="phc_test" src="/analytics.js"></script></head><body><main><section id="how"><button id="test">Test</button></section></main><footer></footer></body></html>'})
    if(url.hostname==='eu.i.posthog.com') { if(route.request().method()==='POST') seen.push(...route.request().postDataJSON().batch); return route.fulfill({status:200,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'content-type'},body:'{}'}) }
    return route.abort()
  })
  await free.goto('https://notice.invalid/?utm_source=chatgpt.com&token=private-marker')
  await free.waitForTimeout(400)
  const view=seen.find(e=>e.event==='$pageview')
  assert.equal(view?.properties.source,'chatgpt'); assert.equal(view.properties.country,'GE')
  assert(!JSON.stringify(seen).includes('private-marker'))
  await free.getByRole('button',{name:'Turn off'}).click()
  const after=seen.length
  await free.locator('#test').click(); await free.reload(); await free.waitForTimeout(400)
  assert.equal(seen.length,after,'Turn off must stop counting')
  await free.goto('https://notice.invalid/?stats=off'); await free.waitForTimeout(300)
  assert.equal(await free.locator('#fb-consent-panel').count(),0,'Own visits are excluded')
  console.log('Consent, withdrawal, privacy signal and safe event payload: OK')
} finally {
  await context.close()
  fs.rmSync(profile,{recursive:true,force:true})
}
