import {readFileSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {fileURLToPath} from 'node:url'

const groups = [
  ['Возможности','Features',[
    ['stories','Рассказы родных','Family stories'],['map','Карта семьи','Family map'],
    ['genogram','Генограмма','Genogram'],['mcp','Агенты и MCP','Agents and MCP']]],
  ['Установка и данные','Setup and data',[
    ['install','Установка','Installation'],['gedcom','Перенос древа','GEDCOM transfer'],['privacy','Приватность','Privacy']]],
  ['О проекте','About Folkbranch',[
    ['','Главная','Home'],['alternatives','Сравнение','Compare apps'],['changelog','Что нового','What’s new']]],
]
const site=new URL('../landing/site/',import.meta.url)
const css=readFileSync(new URL('./site-menu.css',import.meta.url),'utf8')
const homeCSS=css.replace(/\/\* guides-only \*\/.*?\/\* end-guides \*\//s,'')
const kit=readFileSync(new URL('assets/ui-kit.css',site),'utf8')
// Standalone demos in the kit and guides only. Keep shared rules on the home page.
const homeKit=sheet=>sheet.replace(/^\.fb-(?:tabs|table|media|card)(?![^{}]*\.canvas)[^{}]*\{[^{}]*\}$/gm,'')
const compact=sheet=>sheet.replace(/\/\*.*?\*\//gs,'').replace(/\s*([{};,])\s*/g,'$1').trim()
export const script=`for(const panel of document.querySelectorAll('header details.directory,header details.locale')){
 let timer,hovered=false
 const close=()=>{clearTimeout(timer);hovered=false;panel.open=false}
 if(panel.matches('.directory')){
  const trigger=panel.querySelector('summary')
  panel.addEventListener('pointerenter',e=>{
   clearTimeout(timer)
   if(e.pointerType!=='mouse'||!trigger.querySelector('.t-wide').offsetWidth||panel.open)return
   document.querySelector('header .locale').open=false
   hovered=true
   panel.open=true
  })
  panel.addEventListener('pointerleave',()=>{
   if(hovered)timer=setTimeout(()=>{if(!panel.contains(document.activeElement))close()},220)
  })
  trigger.addEventListener('click',e=>{
   if(hovered&&e.detail){e.preventDefault();hovered=false}
  })
 }
 document.addEventListener('click',e=>{if(!panel.contains(e.target)||e.target.closest('a'))close()})
 document.addEventListener('keydown',e=>{if(panel.open&&e.key==='Escape'){e.stopPropagation();close();panel.querySelector('summary').focus()}},true)
 panel.addEventListener('focusout',e=>{if(e.relatedTarget&&!panel.contains(e.relatedTarget))close()})
}
`+readFileSync(new URL('./landing-controls.js',import.meta.url),'utf8')
// A Russian home preview must not invalidate the shared assets on published pages.
const shared=source=>source.replace(/\/\* ru-home \*\/.*?\/\* end ru-home \*\/\n/gs,'')
const sharedKit=shared(kit),sharedScript=shared(script)
const asset=(name,body)=>`/assets/${name}?v=${createHash('sha256').update(body).digest('hex').slice(0,10)}`
const github='<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><path id="fb-gh" d="M12 0c6.63 0 12 5.276 12 11.79-.001 5.067-3.29 9.567-8.175 11.187-.6.118-.825-.25-.825-.56 0-.398.015-1.665.015-3.242 0-1.105-.375-1.813-.81-2.181 2.67-.295 5.475-1.297 5.475-5.822 0-1.297-.465-2.344-1.23-3.169.12-.295.54-1.503-.12-3.125 0 0-1.005-.324-3.3 1.209a11.32 11.32 0 00-3-.398c-1.02 0-2.04.133-3 .398-2.295-1.518-3.3-1.209-3.3-1.209-.66 1.622-.24 2.83-.12 3.125-.765.825-1.23 1.887-1.23 3.169 0 4.51 2.79 5.527 5.46 5.822-.345.294-.66.81-.765 1.577-.69.31-2.415.81-3.495-.973-.225-.354-.9-1.223-1.845-1.209-1.005.015-.405.56.015.781.51.28 1.095 1.327 1.23 1.666.24.663 1.02 1.93 4.035 1.385 0 .988.015 1.916.015 2.196 0 .31-.225.664-.825.56C3.303 21.374-.003 16.867 0 11.791 0 5.276 5.37 0 12 0z"></path></svg>'
// Original D mark from danarkhipov.com, in the footer ink.
const mark='<svg width="24" height="28" viewBox="0 0 21 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round"><path stroke-width="1.7" stroke-linejoin="round" d="M1.4 1.4H9a10.6 10.6 0 0 1 0 21.2H1.4Z"/><path d="M2.6 6.4 12 12M2.6 12H12M2.6 17.6 12 12"/><rect x="10.5" y="10.1" width="3.8" height="3.8" stroke="none" fill="currentColor"/></svg>'
const credits=`<div class="fb-credits"><a href="https://github.com/danarkhipov/folkbranch"><svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><use href="#fb-gh"/></svg>GitHub</a><a href="https://danarkhipov.com/" class="fb-by" aria-label="by Daniel Arkhipov"><span aria-hidden="true">by ${mark}<span class="fb-rest">aniel Arkhipov</span></span></a></div>`
function footerLinks(footer, ru) {
  const signature=ru?credits.replaceAll('by ','Автор — ').replace('GitHub</a>','Официальный репозиторий</a>'):credits
  return footer.replace(/<div class="fb-credits">.*?<\/div>/s,'')
    .replace('<a href="https://github.com/danarkhipov/folkbranch">GitHub</a>','')
    .replace(/(<\/nav>|<\/div>)(?=\s*(?:<\/div>)?<\/footer>)/,end=>end+signature)
}
export function addMenu(html, route, offline=false) {
  html=html.replace(/<meta name="theme-color" content="#[a-f0-9]+"/i,'<meta name="theme-color" content="#211c18"')
  const ru=route.startsWith('ru/'), es=route.startsWith('es/'), lang=ru?0:1, home=['ru/','','es/','ca/'].includes(route)
  const locale=route.startsWith('ca/')?'ca':ru?'ru':es?'es':'en'
  const playIcon='<svg class="btn-i" aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z"/></svg>'
  const termIcon='<svg class="btn-i" aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m7 11 2-2-2-2M11 13h4"/><rect x="3" y="3" width="18" height="18" rx="2"/></svg>'
  const demo=(name)=>`<a class="${name}" href="https://demo.folkbranch.com/?lang=${locale}">${playIcon}${ru?'Демо':'Demo'}</a>`
  const prefix=locale==='en'?'':locale+'/'
  const origin=offline?'https://folkbranch.com':''
  const items=groups.map(group=>`<div role="group" aria-label="${group[lang]}"><b aria-hidden="true">${group[lang]}</b>${group[2].map(item=>{
    const dest=prefix+(item[0]?item[0]+'/':'')
    const current=dest===route?' aria-current="page"':''
    return `<a href="${origin}/${dest}"${current}>${item[lang+1]}</a>`
  }).join('')}</div>`).join('')
  const page=home||route==='404.html'?'':route.slice(prefix.length)
  const options=[['en','English','/'],['es','Español','/es/'],['ru',ru?'Русский':es?'Ruso':locale==='ca'&&!home?'Rus':'Russian','/ru/']]
  if(route!=='404.html') options.push(['ca','Català','/ca/'])
  const active=options.findIndex(([, ,base])=>base==='/'+(home?route:prefix))
  const label=['Language, English','Idioma, español','Язык, русский','Idioma, català'][active]
  const languages=`<details class="locale"><summary aria-label="${label}">${options[active][0].toUpperCase()}</summary><div>${options.map(([code,name,base],i)=>`<a href="${origin+base+page}" hreflang="${code}" lang="${code}"${i===active?' aria-current="true"':''}>${name}</a>`).join('')}</div></details>`
  const repo=`<a class="git-direct" href="https://github.com/danarkhipov/folkbranch" aria-label="GitHub">${github}<span>GitHub</span></a>`
  const icon='<svg aria-hidden="true" width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path class="i-menu" d="M3 5h14M3 10h14M3 15h14"/><path class="i-down" d="M5 7.5l5 5 5-5"/><path class="i-close" d="M5 5l10 10M15 5L5 15"/></svg>'
  // Localized homes already carry the translated directory from the source DOM.
  const menu=es||route.startsWith('ca/') ? html.match(/<details class="directory">.*?<\/details>/s)[0] : `<details class="directory"><summary><span class="t-wide">${ru?'Руководства':'Guides'}</span><span class="t-narrow">${ru?'Меню':'Menu'}</span>${icon}</summary><div class="directory-panel"><div class="directory-links">${items}</div></div></details>`
  html=html.replace(/<details class="locale">.*?<\/details>/gs,'').replace(/<a class="(?:demo-direct|guide-demo|git-direct|langlink|ghlink)"[^>]*>.*?<\/a>/gs,'')
    .replace(/<details class="directory">.*?<\/details>/s,'').replace(/<a class="(?:install|lang)-direct"[^>]*>.*?<\/a>/g,'')
    .replace(/<link[^>]*data-directory[^>]*>/g,'').replace(/<style data-directory>.*?<\/style>/gs,'')
    .replaceAll(`<script data-directory>${script}</script>`,'')
    .replace(/<script defer src="\/assets\/site-menu\.js(?:\?v=[a-f0-9]+)?" data-directory><\/script>/g,'')
  // The main page links to its install section and other pages link to the guide.
  const dest=prefix+'install/'
  const install=dest===route?'':`<a class="install-direct" href="${origin}/${dest}">${termIcon}${ru?'Установить':es?'Instalar':locale==='ca'?'Instal·la':'Install'}</a>`
  if(home){
    const brand=/<header class="nav n1[^"]*"><strong>.*?<\/strong>/s
    if(!brand.test(html)||!html.includes('</header>'))throw Error('Missing header on '+route)
    html=html.replace(brand,m=>m+demo('demo-direct')+repo+languages).replace('</header>',()=>menu+'</header>')
  }else{
    const slot='<div class="topright">'
    if(!html.includes(slot))throw Error('Missing header on '+route)
    html=html.replace(slot,()=>slot+install+demo('demo-direct')+menu+repo+languages)
    if(dest===route) html=html.replace(/<nav class="nav".*?<\/nav>/s,nav=>nav.replace(/<a href="[^"]*\/install\/">[^<]+<\/a>/g,''))
    if(route!=='404.html') html=html.replace('</main>',()=>demo('guide-demo')+'</main>')
  }
  // Inline on the critical path and in single-file exports. Guides share a cacheable stylesheet.
  const components=offline||home?`<style data-directory>${compact(home?homeKit(ru?kit:sharedKit):sharedKit)}</style>`:`<link rel="stylesheet" href="${asset('ui-kit.css',sharedKit)}" data-directory>`
  const style=offline||home?`<style data-directory>${compact(home?homeCSS:css)}</style>`:`<link rel="stylesheet" href="${asset('site-menu.css',css)}" data-directory>`
  const control=offline?`<script data-directory>${script}</script>`:`<script defer src="${asset('site-menu.js',ru&&home?script:sharedScript)}" data-directory></script>`
  return html.replace(/<footer>.*?<\/footer>/s,footer=>footerLinks(footer,ru)).replace('</head>',()=>components+style+'</head>').replace('</body>',()=>control+'</body>')
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
  writeFileSync(new URL('assets/site-menu.css',site),css)
  writeFileSync(new URL('assets/site-menu.js',site),script)
  for(const base of ['','ru/','es/','ca/'])for(const [,,links] of groups)for(const [slug] of links){
    const route=base+(slug?slug+'/':'')
    const file=new URL(route+'index.html',site)
    writeFileSync(file,addMenu(readFileSync(file,'utf8'),route))
  }
  const error=new URL('404.html',site)
  writeFileSync(error,addMenu(readFileSync(error,'utf8'),'404.html'))
  for(const path of process.argv.slice(2))writeFileSync(path,addMenu(readFileSync(path,'utf8'),'ru/',true))
}
