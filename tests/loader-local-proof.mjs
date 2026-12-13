// Run against a disposable `pnpm dev:local --prod --port 18775 --lang ru` archive.
// The browser profile stays under this checkout and is removed afterwards.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {mkdtempSync, rmSync} from 'node:fs'
import path from 'node:path'

const profile=mkdtempSync(path.resolve('.local/loader-proof-'))
const context=await chromium.launchPersistentContext(profile,{
  headless:true,args:['--use-mock-keychain','--password-store=basic'],viewport:{width:1440,height:900}
})
try {
  const page=context.pages()[0]
  await context.addInitScript(()=>{
    const result=window.__loaderProof={}
    const watch=()=>{
      const screen=document.querySelector('.fb-loader-screen')
      const mark=screen?.querySelector('.fb-loader')
      if(mark){
        result.seen ??= performance.now()
        result.width ??= mark.getBoundingClientRect().width
        result.svgOverflow ??= getComputedStyle(mark.querySelector('svg')).overflow
        const animation=mark.getAnimations().find(a=>a.animationName==='fb-turn')
        if(animation?.currentTime != null) result.maxTime=Math.max(result.maxTime||0,animation.currentTime)
      }else if(result.seen != null) result.gone ??= performance.now()
      requestAnimationFrame(watch)
    }
    requestAnimationFrame(watch)
  })
  for(const visit of ['first','repeat']){
    if(visit==='first') await page.goto('http://127.0.0.1:18775/',{waitUntil:'commit'})
    else await page.reload({waitUntil:'commit'})
    await page.locator('.pcard').first().waitFor({timeout:60000})
    await page.waitForFunction(()=>window.__loaderProof?.gone,{timeout:10000})
    const result=await page.evaluate(()=>window.__loaderProof)
    assert.equal(result.width,67,`${visit}: loader size`)
    assert.equal(result.svgOverflow,'visible',`${visit}: artwork must not be clipped`)
    assert(result.maxTime>=1450,`${visit}: animation stopped before one full turn: ${JSON.stringify(result)}`)
    assert(result.gone-result.seen>=1400,`${visit}: loader disappeared too early: ${JSON.stringify(result)}`)
    console.log(`${visit}: full turn visible; loader ${result.width}px; max ${Math.round(result.maxTime)}ms`)
  }
} finally {await context.close();rmSync(profile,{recursive:true,force:true})}
