// Browser audit of all localized pages. Uses a temporary local profile; no analytics consent.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright-core'
fs.mkdirSync('.local',{recursive:true})
const profile=fs.mkdtempSync(path.resolve('.local','landing-audit-'))
const browser=await chromium.launchPersistentContext(profile,{headless:true,args:['--use-mock-keychain','--password-store=basic']})
const pages=['','alternatives','changelog','gedcom','genogram','install','map','mcp','privacy','stories']
const problems=[]
try {
 const page=browser.pages()[0]
 const pageErrors=[]
 page.on('pageerror',error=>pageErrors.push(error.message))
 await browser.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1' ? route.continue() : route.abort())
 for(const lang of ['en','es']) for(const slug of pages) for(const width of (slug ? [320,768,1440] : [320,390,768,1024,1440,1920])) {
  await page.setViewportSize({width,height:900})
  const url=`http://127.0.0.1:18779/${lang==='es'?'es/':''}${slug ? slug+'/':''}`
  const response=await page.goto(url,{waitUntil:'domcontentloaded'})
  if(response?.status()!==200){problems.push(`${lang}/${slug||'home'} ${width}: HTTP ${response?.status()}`);continue}
  await page.evaluate(()=>document.querySelectorAll('details').forEach(e=>e.open=true))
  if(!slug) {
   for(const fraction of [0,.25,.5,.75,1]){await page.evaluate(f=>scrollTo(0,(document.documentElement.scrollHeight-innerHeight)*f),fraction);await page.waitForTimeout(90)}
  }
  const result=await page.evaluate(()=>{
   const bad=[];const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT)
   for(let n;(n=walker.nextNode());){const e=n.parentElement;if(!e || e.closest('script,style,noscript') || !/[А-Яа-яЁё]/.test(n.textContent))continue;const s=getComputedStyle(e);if(s.display!=='none'&&s.visibility!=='hidden'&&e.getClientRects().length)bad.push(n.textContent.trim().slice(0,110))}
   return {width:document.documentElement.scrollWidth,lang:document.documentElement.lang,bad:bad.slice(0,4)}
  })
  if(result.lang!==lang)problems.push(`${lang}/${slug||'home'}: wrong html language ${result.lang}`)
  if(result.width>width+1)problems.push(`${lang}/${slug||'home'} ${width}: horizontal overflow ${result.width-width}px`)
  if(result.bad.length)problems.push(`${lang}/${slug||'home'} ${width}: Cyrillic ${result.bad.join(' | ')}`)
  if(pageErrors.length)problems.push(`${lang}/${slug||'home'} ${width}: ${pageErrors.splice(0).join(' | ')}`)
 }
 assert.deepEqual(problems,[],problems.slice(0,25).join('\n'))
 console.log('PASS: 20 translated pages; 320–1920px checks; no visible Cyrillic, page errors, or document overflow')
} finally {await browser.close();fs.rmSync(profile,{recursive:true,force:true})}
