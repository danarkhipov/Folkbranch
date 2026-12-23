// Check the deployable static root, including the language-bearing redirect and isolation.
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import path from 'node:path'
import { chromium } from 'playwright-core'
import { createStaticPreviewServer } from './static-preview-server.mjs'
await mkdir('.local', { recursive: true })
const profile=await mkdtemp(path.resolve('.local','browser-website-test-'))
const host=createStaticPreviewServer('.local/browser-demo-website')
const origin=process.argv[2] || await host.listen()
let browser
try {
 browser=await chromium.launchPersistentContext(profile,{headless:true,args:['--use-mock-keychain','--password-store=basic']})
 const page=browser.pages()[0], external=[]
 await browser.route('**/*',route=>{const u=new URL(route.request().url());if(u.origin===origin)return route.continue();external.push(u.origin+u.pathname);return route.abort()})
 for (const lang of ['ru','en','es','ca']) {
 await page.setViewportSize({width:390,height:844})
 await page.goto(`${origin}/?lang=${lang}`)
 await page.waitForURL(`**/browser-demo/?lang=${lang}`)
 await page.locator('.pcard').first().waitFor({timeout:20000})
 assert.equal(await page.evaluate(()=>crossOriginIsolated),true,'SQLite worker requires browser isolation')
 assert.equal(await page.locator('html').getAttribute('lang'),lang)
 await page.locator('#demo-warning').waitFor({timeout:5000})
 await page.waitForTimeout(2200)
 assert(await page.locator('#demo-warning').evaluate(el=>el.contains(document.elementFromPoint(20,10))))
 assert((await page.innerText('body')).includes(lang==='ru'?'Соколова':'Whitlock'))
 await page.locator('.pcard .ava img[src^="blob:"]').first().waitFor()
 assert(await page.locator('.pcard .ava img[src^="blob:"]').first().evaluate(async img => {
   await img.decode()
   return img.naturalWidth > 0 && img.naturalWidth <= 144
 }), 'the tree uses the compact portrait, not the full gallery photo')
 await page.screenshot({path:'.local/verified-'+lang+'.png'})
 }
 const counts=await page.evaluate(async()=>{
   async function open(edit) {
     const worker=new Worker('/browser-demo/worker.js',{type:'module'})
     let id=0
     const ask=command=>new Promise((resolve,reject)=>{
       worker.onmessage=({data})=>{
         if(data.id!==id) return
         if(data.error) reject(new Error(data.error))
         else resolve(data.result)
       }
       worker.onerror=reject
       worker.postMessage({...command,id:++id})
     })
     try {
       await ask({type:'open',seed:'ru',temporary:true})
       if(edit) await ask({type:'api',method:'POST',path:'persons',json:{person:{givenName:'BrowserUnique',surname:'Test'}}})
       const graph=await ask({type:'graph'})
       if (!edit && (graph.persons.length !== 82 || graph.persons.some(p => !p.avatarMediaId) ||
         new Set(graph.persons.map(p => p.avatarMediaId)).size !== 82)) throw new Error('Expected 82 unique demo portraits')
       const avatar = graph.persons.find(person => person.avatarMediaId)?.avatarMediaId
       if (!avatar) throw new Error('Missing demo portrait')
       const bytes = await ask({type:'media.read',filename:avatar+'.thumb.webp'})
       const thumbnail = await createImageBitmap(new Blob([bytes], {type:'image/webp'}))
       const source = await fetch('/browser-demo/seed/ru/photos/'+avatar+'.thumb.webp')
       const original = new Uint8Array(await source.arrayBuffer())
       if (!source.ok || !thumbnail.width || bytes.length !== original.length || !bytes.every((b,i) => b === original[i]))
         throw new Error('The gallery must retain the original thumbnail')
       thumbnail.close()
       return [graph.persons.length,graph.ties.length,graph.unions.length,graph.parentChild.length]
     } finally {worker.terminate()}
   }
   return [await open(true),await open(false)]
 })
 console.log('Edited and fresh archives',counts)
 assert.equal(counts[0][0],counts[1][0]+1)
 assert(counts[1].every(n=>n>0))
 assert.deepEqual(external,[],'demo must not contact an external service')
 assert.deepEqual(host.unexpected,[],'demo files must all exist')
 console.log('PASS: static demo root preserves all four languages and opens an isolated local archive')
} finally {await browser?.close();if(!process.argv[2])await host.close();await rm(profile,{recursive:true,force:true})}
