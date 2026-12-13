import {pathToFileURL} from 'node:url'
const project='/Users/daniel/My Projects/Personal/folkbranch'
const {findPlaywright}=await import(pathToFileURL(project+'/tools/ref-board/lib.mjs'))
process.chdir(project+'/prototypes/selected')
import {createRequire} from 'node:module'
import fs from 'node:fs'
import path from 'node:path'
const root=path.resolve('../../browser-demo-work')
const {build}=createRequire(root+'/package.json')('esbuild')
const code=await build({absWorkingDir:root,stdin:{resolveDir:root,contents:`
import {chartToPng} from './lib/chart-image'
import {layoutFamily} from './lib/graph/layout'
import {printLegendModel} from './lib/legend-layout'
import {layoutTies,tieSwatch,tieLegendOf} from './lib/graph/ties'
import {tieKinds} from './lib/genogram-ties'
import {MARKERS,MARKER_CATEGORIES,MARKER_PALETTE} from './lib/genogram-catalogue'
import {iconPaths} from './lib/genogram-paths'
import {markerIcon} from './components/genogram-icons'
import {planPicture} from './lib/print-legend'
import {measureLegendText,loadPrintFonts} from './lib/print-fonts'
import en from './locales/en.json'
import es from './locales/es.json'
window.make=async (images,n,placement,rootsBelow,lang)=>{
 const words=lang==='es'?es:en
 const translate=label=>{if(lang==='en')return label; if(!words[label])throw Error('Missing Spanish legend: '+label); return words[label]}
 await loadPrintFonts()
 const persons=images.slice(0,n).map((person,i)=>({...person,id:String(i)}))
 const known=new Map(persons.map(p=>[p.id,p]))
 const families=[[1,2,0,11],[3,4,1,15],[5,6,2,18],[7,8,3],[9,10,4],[12,11,19,20,21],[0,13,14],[16,15,17]].filter(([a,b])=>Math.max(a,b)<n)
 const unions=families.map(([a,b])=>({id:String(a),aId:String(a),bId:String(b),kind:'marriage'}))
 const parentChild=families.flatMap(([a,b,...kids])=>kids.filter(k=>k<n).flatMap(k=>[a,b].map(i=>({parentId:String(i),childId:String(k),kind:'birth'}))))
 const layout=layoutFamily({persons,unions,parentChild},{print:true,rootsBelow})
 if(layout.cards.size!==n || persons.some(person=>!layout.cards.has(person.id)))throw Error("Missing person in print layout")
 // The app places a marker on the upper right. Leave this side free at the start of each arc.
 const marked=n===7?[1]:[1,7,8]
 const keys=['first-higher-education','patriarch','matriarch'].slice(0,marked.length)
 const markers=keys.map(id=>{const k=MARKERS.find(m=>m.id===id);return {label:translate(k.label),mark:{marker:{...MARKER_PALETTE[MARKER_CATEGORIES.find(c=>c.id===k.category).color].light,paths:iconPaths(markerIcon(k.icon))}}}})
 const marks={byPerson:new Map(marked.map(i=>persons[i]).map((p,i)=>[p.id,{shown:[markers[i].mark.marker],more:0}]))}
 const ties=layoutTies(layout,unions.slice(0,5).map((u,i)=>({...u,kind:['close','care','conflict','close','close'][i],direction:i===1?'forward':'mutual'})),new Map(tieKinds([]).map(k=>[k.id,k])),{print:true,knownPeople:known}).map(t=>({...t,color:MARKER_PALETTE[t.kind.color].light.fg}))
 const lines=tieLegendOf(ties).map(({kind,direction})=>({ink:{...tieSwatch(kind.line,direction),color:MARKER_PALETTE[kind.color].light.fg},label:translate(kind.label)}))
 const model=printLegendModel({symbolsTitle:'',symbols:[],markers:[{name:lang==='es'?'Genograma':'Genogram',items:markers.map(({label,mark})=>({label,mark:mark.marker}))}],ties:{title:lang==='es'?'Relaciones':'Relationships',items:lines}})
 const plan=planPicture({layout,persons:known,model,placement,legendSize:'large',measure:measureLegendText})
 if(placement==='bottom' && (!plan.legend||plan.legend.items!==markers.length+lines.length||!lines.length))throw Error('Missing legend')
 const blob=await chartToPng({layout,persons,marks,ties,plan,title:lang==='es'?'Familia Sokolov':'The Sokolov family',subtitle:n===22?(lang==='es'?'Cinco generaciones':'Five generations'):(lang==='es'?'Antepasados de Elena Morozova':'Ancestors of Elena Morozova'),hiddenLabel:'',madeWith:'Folkbranch',dates:false})
 return new Promise(done=>{const reader=new FileReader();reader.onload=()=>done(reader.result.split(',')[1]);reader.readAsDataURL(blob)})
}`},bundle:true,write:false,alias:{'@':root},plugins:[{name:'portraits',setup(b){b.onResolve({filter:/^\.\/client$/},a=>a.importer.endsWith('chart-style.ts')?{path:'photos',namespace:'photos'}:undefined);b.onLoad({filter:/.*/,namespace:'photos'},()=>({contents:'export const avatarUrl=p=>p.avatar'}))}}]})
const profile=fs.mkdtempSync('qa/v5/profile-')
const ctx=await findPlaywright().chromium.launchPersistentContext(profile,{headless:true,args:['--use-mock-keychain','--password-store=basic']})
try{
 const p=ctx.pages()[0]
 await p.route('**/*',r=>{const u=new URL(r.request().url());return u.pathname.startsWith('/fonts/')?r.fulfill({path:root+'/public'+u.pathname}):r.fulfill({contentType:'text/html',body:'<html lang="ru"></html>'})})
 await p.goto('https://print.invalid/')
 await p.addScriptTag({content:code.outputFiles[0].text})
 const eras=JSON.parse(fs.readFileSync('photos/print/index.json','utf8'))
 const cast=JSON.parse(fs.readFileSync('family-portraits.json','utf8'))
 const source=fs.readFileSync(root+'/lib/demo-family.ts','utf8').split('\n')
 const names=JSON.parse(fs.readFileSync(project+'/english-site-work/landing/i18n/landing-visible.json','utf8'))
const images=Object.entries(cast).map(([key,{portrait:f,name}])=>{
  const line=source.find(l=>l.includes("key: '"+key+"', sex:"))
  const field=(s,k)=>s.split(k+": '")[1].split("'")[0]
  const ru=line.split('ru: {')[1]
  if(field(ru,'given')!==name)throw Error('Family mismatch '+key)
  const jpeg=fs.readFileSync(eras[f])
  return {originalGiven:field(ru,'given'),originalSurname:field(ru,'surname'),givenName:field(ru,'given'),surname:field(ru,'surname'),sex:field(line,'sex'),birthYear:+field(line,'birth').replace('~','').slice(0,4),birthDate:'',deathDate:'',living:!field(line,'death'),avatar:'data:image/jpeg;base64,'+jpeg.toString('base64')}
 })
 const translit = s => s.replace(/[А-Яа-яЁё]/g, c => ({А:'A',Б:'B',В:'V',Г:'G',Д:'D',Е:'E',Ё:'Yo',Ж:'Zh',З:'Z',И:'I',Й:'y',К:'K',Л:'L',М:'M',Н:'N',О:'O',П:'P',Р:'R',С:'S',Т:'T',У:'U',Ф:'F',Х:'Kh',Ц:'Ts',Ч:'Ch',Ш:'Sh',Щ:'Shch',Ъ:'',Ы:'y',Ь:'',Э:'E',Ю:'Yu',Я:'Ya',а:'a',б:'b',в:'v',г:'g',д:'d',е:'e',ё:'yo',ж:'zh',з:'z',и:'i',й:'y',к:'k',л:'l',м:'m',н:'n',о:'o',п:'p',р:'r',с:'s',т:'t',у:'u',ф:'f',х:'kh',ц:'ts',ч:'ch',ш:'sh',щ:'shch',ъ:'',ы:'y',ь:'',э:'e',ю:'yu',я:'ya'})[c])
 for(const lang of ['en','es']) {
  const localized=images.map(person=>({...person,givenName:names[person.originalGiven]?.[lang]||translit(person.originalGiven),surname:translit(person.originalSurname)}))
  for(const [id,n,side,below] of [['classic',localized.length,'bottom',true],['geno',7,'none',true]]){
   const data=await p.evaluate(args=>window.make(...args),[localized,n,side,below,lang])
   const output=project+'/english-site-work/landing/i18n/build/'+lang+'/art'
   fs.mkdirSync(output,{recursive:true})
   fs.writeFileSync(output+'/'+id+'.png',Buffer.from(data,'base64'))
  }
 }

}finally{await ctx.close();fs.rmSync(profile,{recursive:true,force:true})}
