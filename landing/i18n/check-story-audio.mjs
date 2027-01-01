// The home pages show no recording until there is a good voice for it.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {createRequire} from 'node:module'
const here=path.dirname(fileURLToPath(import.meta.url))
const require=createRequire(path.join(here,'../../package.json'))
const {chromium}=require('playwright-core')
fs.mkdirSync(path.join(here,'build'),{recursive:true})
const profile=fs.mkdtempSync(path.join(here,'build','audio-profile-'))
const ctx=await chromium.launchPersistentContext(profile,{headless:true,args:['--use-mock-keychain','--password-store=basic']})
try {
  const page=ctx.pages()[0]
  await page.route('https://landing.invalid/**',async route=>{
    const url=new URL(route.request().url())
    if(url.pathname==='/assets/site-menu.js') return route.fulfill({status:200,contentType:'text/javascript',body:fs.readFileSync(path.join(here,'../site/assets/site-menu.js'))})
    if(!/^\/(ru|en|es|ca)\/$/.test(url.pathname)) return route.abort()
    const lang=url.pathname.split('/')[1]
    const file=lang==='en' ? '../site/index.html' : `../site/${lang}/index.html`
    return route.fulfill({status:200,contentType:'text/html',body:fs.readFileSync(path.join(here,file))})
  })
  await page.route(/^(?!https:\/\/landing\.invalid\/).*/,route=>route.abort())
  for(const lang of ['ru','en','es','ca']){
    await page.goto(`https://landing.invalid/${lang}/`,{waitUntil:'domcontentloaded'})
    assert.equal(await page.locator('.m3 audio, .recording').count(),0)
    assert.equal(await page.locator('.m3 a.guideLink[href$="/stories/"]').count(),1)
    console.log(lang, 'no recording')
  }
} finally {await ctx.close();fs.rmSync(profile,{recursive:true,force:true})}
