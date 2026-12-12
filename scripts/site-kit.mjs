// Generates a local reference outside the published web root. Run after site-menu.mjs.
import {readFileSync,writeFileSync,readdirSync} from 'node:fs'
const base=new URL('../landing/',import.meta.url)
const read=file=>readFileSync(new URL('site/'+file,base),'utf8')
const css=read('assets/ui-kit.css')
const radius=Object.fromEntries(Array.from(css.matchAll(/--fb-(control|group|card):([0-9]+)px/g),m=>m.slice(1)))
const fonts=read('assets/guides.css').split('\n').filter(line=>line.startsWith('@font-face')).join('\n').replaceAll('/assets/','site/assets/')
const feed=read('ru/changelog/index.html')
const matches=re=>Array.from(feed.matchAll(re),m=>m[1])
const art=matches(/(<svg class="drawing".*?<\/svg>)/gs)
const icons=matches(/class="when"><a [^>]*>(<svg.*?<\/svg>)/gs)
const titles=matches(/<h2[^>]*>(.*?)<\/h2>/gs)
if(!art.length||art.length!==icons.length||art.length!==titles.length)throw Error('Incomplete release gallery')
const files=readdirSync(new URL('site/assets/family/',base))
const photo=id=>'site/assets/family/'+files.find(f=>f.startsWith(id+'.')&&f.endsWith('.webp'))
const tokens=Array.from(css.matchAll(/--fb-([\w-]+):(#[a-f\d]{6});/g),m=>m.slice(1))
const links=['Основа','Действия','Навигация','Карточки','Медиа','Иллюстрации']
const title=i=>`<h2 id="s${i}"><sup>0${i+1}</sup> ${links[i]}</h2>`
const escape=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;')
const example=(label,html)=>`<article><h3>${label}</h3>${html}<details class="source"><summary>Разметка</summary><pre>${escape(html)}</pre></details></article>`
const button='<div class="fb-row"><button class="fb-button fb-primary">Установить</button><button class="fb-button">Демо</button><button class="fb-button" disabled>Готово</button></div>'
const page=`<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Folkbranch · UI-кит сайта</title>
<style>${fonts}
*{box-sizing:border-box}body{margin:0;font:16px/1.5 var(--fb-sans);background:var(--fb-paper);color:var(--fb-ink)}
main,header>div{width:min(1110px,91%);margin:auto}main{padding-bottom:70px}
header{background:var(--fb-night);color:var(--fb-cream);padding:32px 0 22px}
header a{color:var(--fb-light);text-decoration:none;display:inline-flex;align-items:center;min-height:44px}
header nav{display:flex;gap:0 24px;flex-wrap:wrap}header a:hover{text-decoration:underline}
h1,h2{font:570 clamp(31px,5vw,54px)/1.15 var(--fb-serif);letter-spacing:-.04em;margin:32px 0}
h2{font-size:clamp(26px,4vw,36px);margin:48px 0 22px}sup,.source summary{color:var(--fb-clay);font:500 14px var(--fb-sans)}
h3{font:550 20px var(--fb-serif);margin:0 0 18px}p{margin:8px 0}
.grid,.swatches{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,325px),1fr));gap:16px;align-items:start}
.swatches{grid-template-columns:repeat(auto-fit,minmax(138px,1fr));gap:16px 12px;margin-bottom:24px}
.swatches i{display:block;height:54px;border:1px solid #30261d19;border-radius:6px;margin-bottom:6px}
.swatches code,small{display:block;color:var(--fb-muted);font-size:13px}
article{background:var(--fb-leaf);border:1px solid var(--fb-rule);padding:20px;border-radius:var(--fb-card);min-width:0}
article .fb-dark{padding:16px;border-radius:var(--fb-group)}
.source{border-top:1px solid var(--fb-rule);margin-top:18px;padding-top:10px}
summary{cursor:pointer}pre{overflow:auto;max-height:220px;font-size:13px}
.release svg.drawing{display:block;width:100%;background:linear-gradient(125deg,#efdfc5,#dfdfcd)}
.release h3{display:flex;gap:10px;font-size:17px;align-items:center}.release h3 svg{flex:none;color:var(--fb-clay)}
[hidden]{display:none!important}.sample{margin-top:16px}
</style><link rel="stylesheet" href="site/assets/ui-kit.css">
<header><div><div class="fb-row"><img src="site/assets/logo.svg" width="36" alt=""><strong>Folkbranch</strong></div>
<h1>UI-кит сайта</h1><nav>${links.map((l,i)=>`<a href="#s${i}">${l}</a>`).join('')}</nav></div></header>
<main>${title(0)}
<div class="swatches">${tokens.map(([key,value])=>`<div><i style="background:var(--fb-${key})"></i><code>--fb-${key}</code><small>${value}</small></div>`).join('')}</div>
<div class="grid">
${example('Типографика','<div class="fb-heading" style="font-size:30px">Семейный архив</div><p class="fb-body">Храните фотографии и рассказы родных на своём компьютере.</p><code class="fb-code">Literata · Golos Text</code>')}
${example('Форма и интервалы','<div class="fb-row">'+['control','group','card'].map(r=>`<span class="fb-button" style="border-radius:var(--fb-${r})">${radius[r]} px</span>`).join('')+'</div><p>Шаги отступов — 4, 8, 16, 24 и 40 px.</p>')}
</div>${title(1)}<div class="grid">
${example('На бумаге',button+'<p><a href="#s4" class="fb-button fb-link">К иллюстрациям</a></p>')}
${example('На тёмном фоне','<div class="fb-dark">'+button+'</div>')}
</div>${title(2)}<div class="grid">
${example('Вкладки для смены вида','<div class="fb-tabs" role="tablist" aria-label="Просмотр"><button role="tab" aria-selected="true" aria-controls="local">Древо</button><button role="tab" aria-selected="false" aria-controls="cloud" tabindex="-1">Карта</button></div><p id="local" role="tabpanel">Родственные связи.</p><p id="cloud" role="tabpanel" hidden>Места из семейной истории.</p>')}
${example('Два варианта с иконками',read('ru/index.html').match(/<div class="fb-options">[\s\S]*?<\/p><\/div>\s*<\/div>(?=\s*<\/div>)/)[0])}
${example('Раскрывающийся ответ','<details class="fb-disclosure"><summary>Где хранится древо?</summary><p>На вашем компьютере или сервере.</p></details>')}
</div>${title(3)}<div class="grid">
${example('Карточка человека','<div class="fb-card fb-row"><img width="56" class="fb-avatar" src="'+photo('elena')+'" alt=""><div>Елена Морозова<small>1950 · Вологда</small></div></div>')}
${example('Сравнение','<table class="fb-table"><thead><tr><th>Функция</th><th>Folkbranch</th><th>Сервис</th></tr></thead><tbody><tr><th>Свой сервер</th><td data-best>Да</td><td>Нет</td></tr></tbody></table>')}
</div>${title(4)}<div class="grid">
${example('Генограмма','<img class="fb-media" loading="lazy" src="'+photo('geno-420')+'" alt="Три поколения семьи Соколовых">')}
${example('Портреты','<div class="fb-row">'+['ivan','anna','elena'].map(id=>`<img width="64" class="fb-avatar" src="${photo(id)}" alt="">`).join('')+'</div>')}
</div>${title(5)}<div class="grid">${art.map((image,i)=>`<article class="release"><h3>${icons[i]}${titles[i]}</h3>${image}<details class="source"><summary>SVG иконки и иллюстрации</summary><pre>${escape(icons[i]+'\\n'+image)}</pre></details></article>`).join('')}</div>
</main><script>
const tabs=[...document.querySelectorAll('[role=tab]')]
function select(tab){for(const t of tabs){t.tabIndex=t===tab?0:-1;t.setAttribute('aria-selected',t===tab);document.getElementById(t.getAttribute('aria-controls')).hidden=t!==tab}tab.focus()}
tabs.forEach((t,i)=>{t.onclick=()=>select(t);t.onkeydown=e=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){e.preventDefault();select(tabs[e.key==='Home'?0:e.key==='End'?1:1-i])}}})
document.querySelectorAll('.fb-row button:not(:disabled)').forEach(b=>b.onclick=()=>{const box=b.closest('article').querySelector('details');box.open=true})
</script></html>`
writeFileSync(new URL('UI-Kit.html',base),page)
