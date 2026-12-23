// Cold mobile load including worker requests, with one shared bandwidth budget.
import { chromium } from 'playwright-core'
import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { extname,resolve } from 'node:path'
const root=resolve(process.argv[2]||'.local/browser-demo-website')
const types={'.js':'text/javascript','.css':'text/css','.json':'application/json','.wasm':'application/wasm','.html':'text/html','.woff2':'font/woff2','.webp':'image/webp'}
let free=0,total=0,n=0
const server=createServer((req,res)=>{
 const url=new URL(req.url,'http://localhost')
 const file=resolve(root,'.'+url.pathname+(url.pathname.endsWith('/')?'index.html':''))
 if(!file.startsWith(root+'/browser-demo/'))return res.writeHead(404).end()
 try{
 const ext=extname(file)
 const buf=readFileSync(file)
 const compress=['.js','.css','.html','.json','.wasm','.sqlite3'].includes(ext)
 const bytes=compress?gzipSync(buf,{level:5}):buf
 total+=bytes.length;n++
 free=Math.max(free,performance.now()+100)+bytes.length/500
 setTimeout(()=>res.writeHead(200,{'Content-Type':types[ext]||'application/octet-stream',...(compress?{'Content-Encoding':'gzip'}:{})}).end(bytes),free-performance.now())
 }catch{res.writeHead(404).end()}
})
await new Promise(done=>server.listen(0,'127.0.0.1',done))
const b=await chromium.launch({headless:true,args:['--use-mock-keychain','--password-store=basic']})
try{
for(let i=0;i<Number(process.argv[3]||1);i++){
 free=total=n=0
 const p=await b.newPage({viewport:{width:390,height:844}})
 p.on('pageerror',e=>console.error(e.message))
 const t=Date.now()
 await p.goto('http://127.0.0.1:'+server.address().port+'/browser-demo/?lang=ru',{waitUntil:'commit'})
 await p.locator('.pcard').first().waitFor({timeout:90000}).catch(async e=>{console.log((await p.innerText('body')).slice(0,220));throw e})
 console.log({ms:Date.now()-t,requests:n,bytes:total})
 await p.close()
}
}finally{await b.close();server.close()}
