// Capture the real local application map in the requested interface languages.
// Run the disposable local review app first on 127.0.0.1:18773.
import {createRequire} from 'node:module'
import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'

const here=path.dirname(fileURLToPath(import.meta.url))
const require=createRequire('/Users/daniel/My Projects/Personal/folkbranch/loader-app-work/package.json')
const {chromium}=require('playwright-core')
for(const lang of ['en','es']){
  const profile=fs.mkdtempSync(path.join(here,'build','phone-profile-'))
  const ctx=await chromium.launchPersistentContext(profile,{headless:true,args:['--use-mock-keychain','--password-store=basic'],viewport:{width:390,height:844},deviceScaleFactor:2})
  try{
    await ctx.addCookies([{name:'folkbranch-lang',value:lang,url:'http://127.0.0.1:18773'}])
    const page=ctx.pages()[0]
    await page.goto('http://127.0.0.1:18773/',{waitUntil:'networkidle'})
    await page.waitForTimeout(2400)
    const map=page.locator(`button[aria-label="${lang==='es'?'Mapa':'Map'}"]`)
    await map.click({timeout:10000})
    const slider=page.getByRole('slider')
    await slider.waitFor({state:'visible'})
    let year
    for(let attempt=0;attempt<3;attempt++){
      await page.waitForTimeout(1200)
      await slider.focus()
      await page.keyboard.press('Home')
      for(let i=0;i<6;i++) await page.keyboard.press('PageUp')
      for(let i=0;i<8;i++) await page.keyboard.press('ArrowRight')
      await page.waitForTimeout(500)
      year=await slider.getAttribute('aria-valuenow')
      if(year==='1918') break
    }
    if(year!=='1918') throw Error(`${lang}: map did not reach 1918; current year ${year}`)
    await page.mouse.move(240,350)
    await page.mouse.down()
    await page.mouse.move(160,350,{steps:8})
    await page.mouse.up()
    await page.waitForTimeout(400)
    // The test archive contains Russian proper names. Transliterate those names
    // in the rendered DOM; the interface itself comes from the app locale.
    await page.evaluate((locale)=>{
      const chars={А:'A',Б:'B',В:'V',Г:'G',Д:'D',Е:'E',Ё:'Yo',Ж:'Zh',З:'Z',И:'I',Й:'y',К:'K',Л:'L',М:'M',Н:'N',О:'O',П:'P',Р:'R',С:'S',Т:'T',У:'U',Ф:'F',Х:'Kh',Ц:'Ts',Ч:'Ch',Ш:'Sh',Щ:'Shch',Ъ:'',Ы:'y',Ь:'',Э:'E',Ю:'Yu',Я:'Ya',а:'a',б:'b',в:'v',г:'g',д:'d',е:'e',ё:'yo',ж:'zh',з:'z',и:'i',й:'y',к:'k',л:'l',м:'m',н:'n',о:'o',п:'p',р:'r',с:'s',т:'t',у:'u',ф:'f',х:'kh',ц:'ts',ч:'ch',ш:'sh',щ:'shch',ъ:'',ы:'y',ь:'',э:'e',ю:'yu',я:'ya'}
      const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT)
      while(walker.nextNode()) { const n=walker.currentNode; if(!n.parentElement?.closest('script,style')) { n.nodeValue=n.nodeValue.replace(/[А-Яа-яЁё]/g,c=>chars[c]); if(locale==='es') n.nodeValue=n.nodeValue.replace(/\bMoscow\b/g,'Moscú').replace(/\bKostroma\b/g,'Kostromá') } }
    },lang)
    const remaining=await page.locator('body').innerText()
    if(/[А-Яа-яЁё]/u.test(remaining)) throw Error('Cyrillic remains in the phone scene')
    const target=path.join(here,'build',lang,'art')
    fs.mkdirSync(target,{recursive:true})
    await page.screenshot({path:path.join(target,'phone.png')})
  }finally{await ctx.close();fs.rmSync(profile,{recursive:true,force:true})}
}
