// Verify each landing actually plays the recording in its own language.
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
    if(url.pathname==='/assets/site-menu.js') return route.fulfill({path:path.join(here,'../site',url.pathname)})
    if(url.pathname.startsWith('/assets/stories/')) {
      const file=path.join(here,'../site',url.pathname)
      const body=fs.readFileSync(file)
      const range=route.request().headers().range
      const start=Number(range?.match(/^bytes=(\d+)-/)?.[1] ?? 0)
      const headers={'accept-ranges':'bytes'}
      if(range) headers['content-range']=`bytes ${start}-${body.length-1}/${body.length}`
      return route.fulfill({status:range?206:200,contentType:'audio/mp4',headers,body:body.subarray(start)})
    }
    if(!/^\/(ru|en|es|ca)\/$/.test(url.pathname)) return route.abort()
    const lang=url.pathname.split('/')[1]
    const file=lang==='en' ? '../site/index.html' : `../site/${lang}/index.html`
    return route.fulfill({status:200,contentType:'text/html',body:fs.readFileSync(path.join(here,file))})
  })
  await page.route(/^(?!https:\/\/landing\.invalid\/).*/,route=>route.abort())
  for(const lang of ['ru','en','es','ca']){
    await page.goto(`https://landing.invalid/${lang}/`,{waitUntil:'domcontentloaded'})
    const player=page.locator('audio#listen')
    assert.equal(await player.getAttribute('src'),`/assets/stories/${lang==='ca'?'es':lang}.m4a`)
    const toggle=page.locator('.recording button')
    await toggle.waitFor({state:'visible',timeout:4000})
    const duration=await player.evaluate(el=>{el.muted=true;return el.duration})
    assert(duration>3 && duration<15)
    assert.equal(await page.locator('.recording span').innerText(), '0:00 / 0:'+String(Math.floor(duration)).padStart(2,'0'))
    await toggle.click()
    await page.waitForFunction(()=>document.querySelector('#listen').currentTime>0.1,null,{timeout:4000})
    await toggle.click()
    assert(await player.evaluate(el=>el.paused))
    await page.locator('.recording input').press('End')
    assert(Math.abs(await player.evaluate(el=>el.currentTime)-duration)<0.1)
    console.log(`${lang}: playback advanced, duration ${duration.toFixed(1)}s`)
  }
} finally {await ctx.close();fs.rmSync(profile,{recursive:true,force:true})}
