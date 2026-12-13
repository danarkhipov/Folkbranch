// Check the deployable static root, including the language-bearing redirect and isolation.
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import path from 'node:path'
import { chromium } from 'playwright-core'
import { createStaticPreviewServer } from './static-preview-server.mjs'
await mkdir('.local', { recursive: true })
const profile=await mkdtemp(path.resolve('.local','browser-website-test-'))
const host=createStaticPreviewServer('.local/browser-demo-website')
const origin=await host.listen()
let browser
try {
 browser=await chromium.launchPersistentContext(profile,{headless:true,args:['--use-mock-keychain','--password-store=basic']})
 const page=browser.pages()[0], external=[]
 await browser.route('**/*',route=>{const u=new URL(route.request().url());if(u.origin===origin)return route.continue();external.push(u.origin+u.pathname);return route.abort()})
 await page.goto(`${origin}/?lang=ru`)
 await page.waitForURL('**/browser-demo/?lang=ru')
 await page.locator('.pcard').first().waitFor({timeout:20000})
 assert.equal(await page.evaluate(()=>crossOriginIsolated),true,'SQLite worker requires browser isolation')
 assert.equal(await page.locator('html').getAttribute('lang'),'ru')
 assert.deepEqual(external,[],'demo must not contact an external service')
 assert.deepEqual(host.unexpected,[],'demo files must all exist')
 console.log('PASS: static demo root preserves Russian language and opens an isolated local archive')
} finally {await browser?.close();await host.close();await rm(profile,{recursive:true,force:true})}
