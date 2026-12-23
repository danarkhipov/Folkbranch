// Package the already-built demo as a static Railway Website, without a server or personal data.
import { cp, lstat, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import assert from 'node:assert/strict'
const output=path.resolve('.local/browser-demo-website')
const marker=path.join(output,'.folkbranch-demo-generated')
const existing=await lstat(output).catch(()=>null)
if(existing) {
  if(!existing.isDirectory() || !(await lstat(marker).catch(()=>null))?.isFile()) throw new Error(`Refusing to replace unmarked output ${output}`)
  await rm(output,{recursive:true})
}
await mkdir(output,{recursive:true})
await writeFile(marker,'Generated static demonstration; safe for this script to replace.\n')
process.env.PUBLIC_DEMO = "1"
const source=path.join(output,'browser-demo')
for(const script of ['scripts/browser-demo-assets.mjs','scripts/browser-demo-seeds.mjs','scripts/browser-demo-ui.mjs']) {
  const result=spawnSync(process.execPath,[script,source],{stdio:'inherit'})
  if(result.error) throw result.error
  if(result.status!==0) throw new Error(`${script} failed (${result.status})`)
}
for(const lang of ['en','ru','es','ca']) {
  const base=path.join(source,'seed',lang)
  const manifest=JSON.parse(await readFile(path.join(base,'manifest.json'),'utf8'))
  for(const [name,key] of [['family.sqlite3','database'],['media.pack','media']]) {
    const digest=createHash('sha256').update(await readFile(path.join(base,name))).digest('hex')
    assert.equal(digest,manifest[key],`${lang} ${name} does not match its seed manifest`)
  }
}
await cp('public/atlas',path.join(output,'atlas'),{recursive:true})
await cp('public/textures',path.join(output,'textures'),{recursive:true})
// The faces a saved picture or PDF of the chart is written in (lib/print-fonts.ts, lib/chart-svg.ts, lib/print-chart.ts).
await cp('public/fonts',path.join(output,'fonts'),{recursive:true})
await writeFile(path.join(output,'index.html'),`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="robots" content="noindex"><title>Folkbranch demo</title></head><body><a href="/browser-demo/">Open the demo</a><script>location.replace('/browser-demo/'+location.search+location.hash)</script></body></html>`)
await writeFile(path.join(output,'_headers'),`/*\n  Cache-Control: no-cache\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: strict-origin-when-cross-origin\n  X-Frame-Options: SAMEORIGIN\n  Strict-Transport-Security: max-age=31536000\n  Cross-Origin-Opener-Policy: same-origin\n  Cross-Origin-Embedder-Policy: require-corp\n`)
console.log(`Static demo ready at ${output}; seed checksums verified`)
await cp('scripts/demo-static',output,{recursive:true})
const { buildOfflineDemo } = await import('./demo-offline.mjs')
await buildOfflineDemo(output)
