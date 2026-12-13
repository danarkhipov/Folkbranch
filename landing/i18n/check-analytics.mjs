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
  let policy='manual'
  await page.route('https://landing.invalid/analytics-policy',r=>r.fulfill({body:policy}))
  await page.goto('https://landing.invalid/',{waitUntil:'networkidle'})
  assert(await page.locator('#fb-consent-panel').isHidden())
  assert.equal(events.length,0)
  policy='prompt'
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
  await page.getByRole('button',{name:'Decline'}).click()
  let count=events.length
  await page.locator('#test').click()
  await page.reload()
  await page.waitForTimeout(300)
  assert.equal(events.length,count,'Withdrawal and reload must stop analytics')
  assert.equal(await page.locator('#fb-consent-panel').isVisible(),false)
  await page.evaluate(()=>localStorage.removeItem('folkbranch-analytics-choice-v1'))
  await page.reload()
  await page.getByRole('button',{name:'Decline'}).click()
  await page.locator('#test').click()
  await page.waitForTimeout(200)
  assert.equal(events.length,count,'Declining initially must not send events')
  await page.getByRole('button',{name:'Analytics choices'}).click()
  await page.getByRole('button',{name:'Allow'}).click()
  await page.waitForTimeout(200)
  assert.equal(events.filter(e=>e.event==='$pageview').length,3,'Allowing after rejection starts collection')
  await page.getByRole('button',{name:'Analytics choices'}).click()
  await page.getByRole('button',{name:'Decline'}).click()
  count=events.length
  await page.evaluate(()=>localStorage.setItem('folkbranch-analytics-choice-v1','allow'))
  await page.addInitScript(()=>Object.defineProperty(navigator,'globalPrivacyControl',{value:true}))
  await page.reload()
  await page.waitForTimeout(200)
  assert.equal(events.length,count,'A browser privacy signal overrides saved consent')
  await page.getByRole('button',{name:'Analytics choices'}).click()
  assert(await page.getByRole('button',{name:'Allow'}).isDisabled())
  console.log('Consent, withdrawal, privacy signal and safe event payload: OK')
} finally {
  await context.close()
  fs.rmSync(profile,{recursive:true,force:true})
}
