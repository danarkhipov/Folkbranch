// While data is still arriving the opening animation must finish a turn on both the first visit and a reload.
import assert from 'node:assert/strict'
import { browser, open, O, sleep } from './lib.mjs'

const br = await browser()
try {
  const { page, ctx: context } = await open(br, { width: 1440, height: 900 })
  await page.route('**/api/v1/graph', async route => {
    await sleep(2100)
    await route.continue()
  })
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
    if(visit==='first') await page.goto(O,{waitUntil:'commit'})
    else await page.reload({waitUntil:'commit'})
    await page.locator('.pcard').first().waitFor({timeout:60000})
    await page.waitForFunction(()=>window.__loaderProof?.gone,{timeout:10000})
    const result=await page.evaluate(()=>window.__loaderProof)
    assert.equal(result.width,56,`${visit}: loader size`)
    assert.equal(result.svgOverflow,'visible',`${visit}: artwork must not be clipped`)
    assert(result.maxTime>=1700,`${visit}: animation stopped before one full turn: ${JSON.stringify(result)}`)
    assert(result.gone-result.seen>=1700,`${visit}: loader disappeared too early: ${JSON.stringify(result)}`)
    console.log(`${visit}: full turn visible; loader ${result.width}px; max ${Math.round(result.maxTime)}ms`)
  }
} finally { await br.close() }
