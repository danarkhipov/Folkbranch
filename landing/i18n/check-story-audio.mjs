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
    if(url.pathname.startsWith('/assets/stories/')) {
      const file=path.join(here,'../site',url.pathname)
      return route.fulfill({status:200,contentType:'audio/mp4',body:fs.readFileSync(file)})
    }
    if(url.pathname==='/assets/site-menu.js') return route.fulfill({status:200,contentType:'text/javascript',body:fs.readFileSync(path.join(here,'../site/assets/site-menu.js'))})
    if(!/^\/(ru|en|es|ca)\/$/.test(url.pathname)) return route.abort()
    const lang=url.pathname.split('/')[1]
    const file=lang==='en' ? '../site/index.html' : `../site/${lang}/index.html`
    return route.fulfill({status:200,contentType:'text/html',body:fs.readFileSync(path.join(here,file))})
  })
  await page.route(/^(?!https:\/\/landing\.invalid\/).*/,route=>route.abort())
  for(const lang of ['ru','en','es','ca']){
    await page.goto(`https://landing.invalid/${lang}/`,{waitUntil:'domcontentloaded'})
    const player=page.locator('audio#listen')
    assert.equal(await player.getAttribute('src'),`/assets/stories/${lang==="ca"?"es":lang}.m4a`)
    if(lang==="ca") assert.match(await page.locator("audio#listen + small").innerText(), /àudio en castellà/)
    // Russian shows our drawn player; the other languages keep native controls until they are translated.
    if(lang==='ru'){
      assert(await player.isHidden())
      assert.equal(await page.locator('.recording .track i').count(),72)
      assert(await page.locator('.recording button').isVisible())
    }else{
      assert(await player.isVisible())
      assert.equal(await player.getAttribute('controls'),'')
    }
    const result=await player.evaluate(async el=>{
      el.muted=true;await el.play()
      await new Promise((resolve,reject)=>{const deadline=setTimeout(()=>reject(new Error('Audio did not advance')),4000);const tick=()=>{if(el.currentTime>0.1){clearTimeout(deadline);resolve()}else requestAnimationFrame(tick)};tick()})
      const state={duration:el.duration,time:el.currentTime};el.pause();return state
    })
    assert(result.duration>3 && result.duration<15)
    console.log(`${lang}: playback advanced, duration ${result.duration.toFixed(1)}s`)
  }
} finally {await ctx.close();fs.rmSync(profile,{recursive:true,force:true})}
