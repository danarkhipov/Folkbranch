const $=s=>document.querySelector(s)
const menu=on=>{
 $('header').classList.toggle('open',on)
 $('.burger').setAttribute('aria-expanded',on)
}
$('.burger').onclick=()=>menu(!$('header').classList.contains('open'))
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&$('.open')){menu(false);$('.burger').focus()}})
$('header nav').addEventListener('click',()=>menu(false))
const upcoming=document.querySelectorAll('.deferArt')
function showArt(el){
 el.classList.remove('deferArt')
 el.querySelectorAll('img[loading=lazy]').forEach(img=>{img.loading='eager'})
 const tree=el.querySelector('.shareTree')
 if(tree)tree.replaceWith(tree.content)
}
if('IntersectionObserver' in window){
 const near=new IntersectionObserver(entries=>{
  for(const {target,isIntersecting} of entries)if(isIntersecting){showArt(target);near.unobserve(target)}
 },{rootMargin:'1800px 0px'})
 upcoming.forEach(e=>near.observe(e))
}else upcoming.forEach(showArt)
// Face recognition is many small pictures: fetch them once the page itself is in, unless traffic is being saved.
addEventListener('load',()=>setTimeout(()=>{
 const faces=$('#m5')
 if(faces&&!navigator.connection?.saveData)showArt(faces)
},600))
const promptText=$('#promptText'),toggle=$('.showPrompt')
let copyTimer
function promptStatus(text){
 clearTimeout(copyTimer)
 $('.copy span').textContent=text||'Скопировать промпт'
 if(text)copyTimer=setTimeout(promptStatus,2500)
}
toggle.onclick=()=>{
 promptText.hidden=!promptText.hidden
 if(promptText.hidden)promptStatus()
 toggle.setAttribute('aria-expanded',String(!promptText.hidden))
 toggle.textContent=promptText.hidden?'Показать текст':'Скрыть текст'
}
$('.copy').onclick=async()=>{
 clearTimeout(copyTimer)
 try {
  await navigator.clipboard.writeText(promptText.textContent)
 } catch {
  const field=document.createElement('textarea')
  field.value=promptText.textContent
  field.style.cssText='position:fixed;top:0;left:0;opacity:0'
  document.body.append(field);field.select()
  let copied=false
  try{copied=document.execCommand('copy')}catch{}finally{field.remove()}
  if(!copied){
   if(promptText.hidden)toggle.click()
   getSelection().selectAllChildren(promptText)
   promptStatus('Скопируйте выделенный текст')
   return
  }
 }
 promptStatus('Скопировано')
}
const all=s=>[...document.querySelectorAll(s)]
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches
const clamp=x=>Math.min(1,Math.max(0,x))
const ease=x=>x*x*(3-2*x)
// Oversize scenes must fill the usable window.
const scenes=new Map()
function measureScenes(){
 if(!scenes.size)return
 const top=0
 const bottom=Math.min(innerHeight,window.visualViewport?.height||innerHeight)
 for(const [el,change] of scenes){
  const rect=el.getBoundingClientRect()
  const visible=Math.min(bottom,rect.bottom)-Math.max(top,rect.top)
  const available=Math.min(rect.height,bottom-top)
  const threshold=el.matches('.agent')?available*.5:available-1
  change(visible>0&&visible>=threshold,visible<=0)
 }
}
const sceneSizes=new ResizeObserver(measureScenes)

function watchScene(el,change){
 let previous
 scenes.set(el,(full,away)=>{
  const state=away?'away':full?'full':'partial'
  if(state===previous)return
  previous=state
  change(full,away)
 })
 sceneSizes.observe(el)
}
addEventListener('scroll',measureScenes,{passive:true})
addEventListener('resize',measureScenes)
addEventListener('load',measureScenes)
document.fonts.ready.then(measureScenes)
const parade=$('.parade')
if(!reduced)watchScene(parade,full=>{
 if(full){
  parade.classList.add('running')
  scenes.delete(parade)
  sceneSizes.unobserve(parade)
 }
})
const fan=$('.notes')
if(reduced)fan.style.setProperty('--spread',1)
else{
 fan.style.setProperty('--spread',0)
 const reveal=new IntersectionObserver(entries=>{
  if(entries.some(entry=>entry.isIntersecting)){
   fan.style.setProperty('--spread',1)
   reveal.disconnect()
  }
 },{rootMargin:'0px 0px -35% 0px'})
 reveal.observe(fan.firstElementChild)
}
function film(el,duration,render){
 let t=reduced?duration:0,active=false,paused=reduced,last=0,frame
 function tick(now){
  if(last)t=Math.min(duration,t+Math.min(80,now-last)*Number(el.dataset.speed||1))
  last=now
  render(t)
  if(t<duration)frame=requestAnimationFrame(tick)
  else {paused=true;sync()}
 }
 function sync(){
  el.classList.toggle('running',active&&!paused)
  if(toggle)toggle.setAttribute('aria-label',active&&!paused?'Приостановить карту':t===duration?'Начать сначала':'Воспроизвести карту')
  cancelAnimationFrame(frame);last=0
  if(active&&!document.hidden&&!paused)frame=requestAnimationFrame(tick)
 }
 function seek(time,stop){t=time;paused=stop;render(t);sync()}
 document.addEventListener('visibilitychange',sync)
 let timer,replay=false
 const isMap=el.matches('.journey')
 const toggle=el.querySelector('.mapToggle')
 if(toggle)toggle.onclick=()=>{
  replay=false
  const stop=active&&!paused
  active=true
  seek(t===duration?0:t,stop)
 }
 watchScene(el,(full,away)=>{
  if(el.matches('.agent')){
   if(reduced)return
   if(away&&active){active=false;seek(0,false)}
   else if(full&&!active){active=true;sync()}
   return
  }
  clearTimeout(timer)
  if(isMap&&away&&active&&!paused){active=false;replay=true;sync()}
  if(!full)return
  timer=setTimeout(()=>{
   if(replay&&(!paused||t===duration))seek(0,false)
   replay=false
   active=true
   sync()
   if(!isMap){scenes.delete(el);sceneSizes.unobserve(el)}
  },180)
 })
 seek(t,paused)
 return seek
}
{
 const el=$('.send'),app=el.querySelector('.shareApp'),chat=el.querySelector('.whatsapp')
 const dialog=app.querySelector('.shareDialog'),cursor=dialog.querySelector('.pointer'),button=dialog.querySelector('.messageLink')
 const draft=chat.querySelector('.waDraft'),paste=chat.querySelector('.paste'),phrase=paste.firstChild.textContent
 film(el,8800,t=>{
  app.hidden=t>=5200
  chat.hidden=!app.hidden
  chat.style.opacity=clamp((t-5200)/200)
  const zoom=ease(clamp((t-510)/680))
  dialog.style.opacity=zoom
  dialog.style.transform='scale('+(.54+zoom*.46)+')'
  app.classList.toggle('zoomed',t>=510)
  const settings=app.querySelector(':scope > .pointer')
  settings.style.opacity=clamp(t/120)*clamp((680-t)/190)
  settings.style.transform='translateY('+36*(1-ease(clamp(t/420)))+'px)'
  const move=ease(clamp((t-1230)/820))
  cursor.style.opacity=clamp((t-1100)/200)*clamp((4500-t)/320)
  cursor.style.top=(34+move*(button.offsetTop/dialog.offsetHeight*100-29))+'%'
  cursor.style.left=(81-move*20)+'%'
  const ready=t>=2220
  dialog.classList.toggle('ready',ready)
  dialog.querySelector('.readyLink').hidden=!ready
  button.style.transform=(t>=2050&&t<2220)||(t>=3780&&t<3950)?'scale(.95)':''
  const label=!ready?'Создать ссылку':t<3950?'Скопировать':'Скопировано'
  if(button.textContent!==label)button.textContent=label
  button.classList.toggle('copied',t>=3950)
  const value=t>=7800?'':phrase.slice(0,Math.floor(clamp((t-5500)/1520)*phrase.length))+(t>=7160?'\n'+paste.querySelector('u').textContent:'')
  if(draft.textContent!==value)draft.textContent=value
  const progress=clamp((t-7800)/300)
  paste.style.opacity=progress
  paste.style.transform='translateY('+(1-progress)*16+'px)'
  chat.querySelector('.waComposer i').style.transform=t>7650&&t<7900?'scale(.84)':''
 })
}
{
 const step=1750,slides=all('.printing .slide')
 film($('.printing'),3*step,t=>{
  const index=Math.min(slides.length-1,Math.floor(t/step))
  slides.forEach((slide,i)=>{
   const p=clamp(t/step-i)
   slide.hidden=i!==index
   slide.style.opacity=i===index?1:0
   slide.setAttribute('aria-hidden',i!==index)
   if(i===2){
    const progress=1-(1-clamp(p*2.6))**3
    slide.style.transform='translateX('+(1-progress)*100+'%)'
    slide.style.opacity=progress
   }
   if(i<2){
    const cursor=slide.querySelector('.pointer')
    const travel=ease(clamp((p-.25)/.48))
    const target=slide.querySelector('.printSpot,.generate')
    const dx=target.offsetLeft+target.offsetWidth*.53,dy=target.offsetTop+target.offsetHeight*.45
    cursor.style.left=(dx+(slide.clientWidth*.48-dx)*(1-travel))+'px'
    cursor.style.top=(dy+(slide.clientHeight*.46-dy)*(1-travel))+'px'
    cursor.style.opacity=clamp(p*7)
    target.style.transform='scale('+(p>.74&&p<.89?.9:1)+')'
   }
  })
 })
}
const twigs=all('.agent .twig')
const request='Добавь в древо 6 человек из нашей таблицы и прикрепи их фото.'
$('.request div').textContent=request
// Folkbranch 1.13 (5d6e108e), measured in the chart's own coordinates.
// Keep Ivan and Anna's junction at the origin while the camera moves.
const family=$('.agent .family')
const wires=family.querySelector('svg')
function wire(tag,kind){
 const el=document.createElementNS(wires.namespaceURI,tag)
 el.setAttribute('class',kind)
 if(kind==='child'||kind==='halo')el.setAttribute('pathLength',1)
 wires.append(el)
 return el
}
// The dotted sheets that overlap in this zoom range (lib/graph/paper).
const sheets=[1,2,4].map(scale=>{
 const sheet=wire('path','treeDots')
 sheet.setAttribute('stroke-dasharray','0 '+22*scale)
 sheet.setAttribute('stroke-width',1.8*scale)
 const step=22*scale
 let rows=''
 for(let y=-44;y<=44;y++)rows+='M'+(11-step*44)+' '+(11+step*y)+'h'+88*step
 sheet.setAttribute('d',rows)
 return sheet
})
// Parent routes turn 72 units above a union and end underneath the
// opaque caption. Collapse both corners when the child is directly above.
function branch(x,y,end){
 const dx=end-x,r=Math.min(8,Math.abs(dx)/2),bend=Math.sign(dx)*r
 const turn=y-72,stop=y-299+48
 if(!dx)return 'M'+x+' '+y+'V'+stop
 return 'M'+x+' '+y+'V'+(turn+r)+'Q'+x+' '+turn+' '+(x+bend)+' '+turn+
  'H'+(end-bend)+'Q'+end+' '+turn+' '+end+' '+(turn-r)+'V'+stop
}
const unions=[[3,4,1],[5,6,2],[1,2,0,7],[7,8,11,12],[9,0,10]]
const connections=unions.map(([left,right,...children])=>{
 // Paint all halos before their siblings so the fork stays connected.
 const halos=children.map(()=>wire('path','halo'))
 const branches=children.map(()=>wire('path','child'))
 const pair=wire('path','union'),dot=wire('circle','junction')
 return points=>{
  const a=points[left],b=points[right],cx=(a.x+b.x)/2
  const ready=Math.min(a.line,b.line)
  pair.setAttribute('d','M'+(a.x+35)+' '+a.y+'H'+(b.x-35))
  pair.style.opacity=dot.style.opacity=ready
  dot.setAttribute('cx',cx)
  dot.setAttribute('cy',a.y)
  children.forEach((id,j)=>{
   const c=points[id],d=branch(cx,a.y,c.x)
   for(const path of [halos[j],branches[j]]){
    path.setAttribute('d',d)
    path.style.opacity=Math.min(ready,c.line)
    path.style.strokeDasharray=c.line<1?c.line+' 1':''
   }
  })
 }
})
let treeTime=0,treeWidth=0,treeHeight=0
function drawTree(t){
 treeTime=t
 const start=4200,step=930
 const count=Math.min(6,Math.max(0,Math.floor((t-start)/step)+1))
 const phase=t<1800?'writing':t<2650?'thinking':t<4100?'permission':t<9800?'working':'finished'
 const panel=$('.dialogue')
 panel.dataset.phase=phase
 $('.typing').textContent=phase==='writing'?request.slice(0,Math.floor(t/26))+'│':'Спросите или попросите изменить…'
 const stepName=!count?'Разбирает таблицу':(t-start)%step>590?'Загружает фото':'Добавляет человека'
 $('.stepTitle').textContent=phase==='finished'?'Разбирает таблицу · Добавляет человека · Загружает фото':stepName+'…'
 $('.permission').classList.toggle('granted',t>=3800)
 $('.subject').textContent=phase==='working'&&count?twigs[6+count].textContent:''
 $('.reply').textContent=phase==='finished'?'Добавил 6 родственников и их фотографии. Теперь в древе 13 человек.':''
 $('.demo').classList.toggle('added',phase==='finished')
 if(!treeWidth)return
 const progress=(at,duration)=>ease(clamp((t-at)/duration))
 // Elena moves aside for Sergey, then each couple takes its place.
 // The last child splits the single branch above Sergey and Lyudmila.
 const split=progress(start+5*step-500,850)
 const spread=100*progress(start-460,810)+89*progress(start+step-540,820)+89*progress(start+2*step-540,820)
 const older=7.277487*split,younger=-9.460733*split
 const elena=spread+younger,sergey=-spread+younger
 const positions=[
  [elena,-299],[-89,0],[89,0],
  [older-278,299],[older-100,299],[older+100,299],[older+278,299],
  [sergey,-299],[sergey+178,-299],[elena-178,-299],
  [elena-89,-598],[sergey+89+100*split,-598],[sergey-11,-598]
 ]
 const points=positions.map(([x,y],id)=>{
  const age=t-start-(id-7)*step,el=twigs[id]
  const appear=id<7?1:ease(clamp((age-110)/400))
  el.hidden=!appear
  el.style.opacity=appear
  el.style.left=x+'px'
  el.style.top=y+'px'
  return {x,y,line:id<7?1:ease(clamp(age/680))}
 })
 connections.forEach(draw=>draw(points))
 // One transform for cards, routes and paper. Fit the two measured views
 // uniformly in smaller frames, leaving space for the title and captions.
 const opening=Math.min(.765089,treeWidth/680,(treeHeight-54)/720)
 const closing=Math.min(.565122,treeWidth/708,(treeHeight-54)/1020)
 const lift=progress(5280,1560)
 const k=opening+(closing-opening)*(.25*progress(2840,4000)+.75*lift)
 const x=treeWidth/2+6.591623*split*k,y=treeHeight/2+14+(149.5*lift-23)*k
 family.style.transform='translate('+x+'px,'+y+'px) scale('+k+')'
 // ChartView.lineScale and the chart's dot radius follow the zoom.
 const ln=Math.max(1,Math.min(6,1/k,Math.max(.5/k+.6,2/(3*k))))
 family.style.setProperty('--line',1.5*ln+'px')
 family.style.setProperty('--dot',5*(1+(Math.min(1.7,ln)-1)*.45)+'px')
 const handover=n=>{const t=clamp((n-.35)/.5);return t*t*(3-2*t)}
 // Paper origins relative to the junction, modulo the 44-unit sheet.
 for(const sheet of sheets)sheet.setAttribute('transform','translate('+(29-12.126943*lift)+' '+(19+9*lift)+')')
 sheets.forEach((sheet,n)=>{
  const out=-Math.log2(k)-n
  sheet.style.opacity=(n?handover(out+1):1)*(1-handover(out))
 })
}
const replay=film($('.agent'),11700,drawTree)
new ResizeObserver(([{contentRect:{width,height}}])=>{
 if(!width||!height)return
 treeWidth=width
 treeHeight=height
 drawTree(treeTime)
}).observe(family.parentElement)
for(const a of all('a[href="#demo"]'))a.onclick=e=>{
 e.preventDefault();menu(false)
 if(!reduced)replay(0,false)
 $('.agent').scrollIntoView({block:'center'})
}
const catalog=$('.catalog'),rail=$('#badges')
if(!reduced){
 const spread=new IntersectionObserver(entries=>{
  if(entries.some(e=>e.isIntersecting)){
   rail.classList.add('spread')
   spread.disconnect()
  }
 },{rootMargin:'0px 0px -35% 0px'})
 spread.observe(rail)
}
catalog.onclick=()=>{
 const expanded=catalog.getAttribute('aria-expanded')!=='true'
 catalog.setAttribute('aria-expanded',expanded)
 rail.classList.toggle('expanded',expanded)
 catalog.textContent=expanded?'Свернуть ↑':'Показать все '+rail.querySelectorAll('i').length+' значков ↓'
 $('.badgePanel').scrollIntoView({block:'start'})
}
const pages=['Анна выросла в Вологде. В 1945 году здесь прошла её свадьба с Иваном. В этой главе дочь Анны Елена вспоминает своё детство.',$('.paper p').textContent,'«Ваня, пока ты в командировке, наша Лена уже пошла в первый класс! Вечером она усадила за стол всех кукол и стала учить их писать».']
const pageButtons=all('.pageTree button')
pageButtons.forEach((b,i)=>b.onclick=()=>{
 pageButtons.forEach(el=>el.setAttribute('aria-pressed',el===b))
 $('.paper h3').textContent=b.textContent.trim()
 $('.paper p').textContent=pages[i]
 $('.paper .mention').hidden=i!==1
})
pageButtons[1].click()
const albumFaces=all('.album .albumTag')
function highlight(who){albumFaces.forEach(b=>b.classList.toggle('lit',b.dataset.who===who))}
albumFaces.forEach(b=>{
 b.onpointerenter=b.onfocus=()=>highlight(b.dataset.who)
 b.onclick=()=>{
  highlight(b.dataset.who)
  b.nextElementSibling.textContent=b.dataset.who
  b.setAttribute('aria-label',b.dataset.who)
 }
 b.onpointerleave=e=>{if(e.pointerType==='mouse')highlight()}
 b.onblur=()=>highlight()
})
const cities=[[214,138,'Санкт-Петербург'],[501,456,'Москва'],[600,141,'Вологда'],[750,281,'Кострома'],[374,372,'Тверь'],[812,460,'Н. Новгород'],[252,247,'Новгород'],[550,313,'Ярославль'],[410,175,'Череповец'],[673,431,'Нерехта']]
// Map pins identify people, not individual photographs taken in the selected year.
// Keep each slot fixed for the entire stay. Coordinates use the atlas viewBox.
// Show changes of home, omitting short jobs. Optional offsets bend the route around other faces.
const routes=[
 ['nikolay',1890,1962,[[1910,3,694,337],[1932,7,606,369]]],
 ['varvara',1895,1970,[[1910,3,694,281],[1932,7,606,313]]],
 ['ivan',1918,1985,[[1918,3,694,225],[1936,0,214,184,10,90],[1941,7,550,257,160,-70],[1945,2,586,195,-20,10],[1946,7,550,257,0,-40]]],
 ['anna',1921,1999,[[1921,2,544,197],[1939,7,494,257],[1942,2,530,163,-10,10],[1945,2,530,163],[1946,7,494,257]]],
 ['elena',1950,Infinity,[[1950,7,494,369],[1974,4,374,316]]],
 ['sergey',1888,1941,[[1910,2,656,85]]],
 ['olga',1892,1965,[[1910,2,600,85]]],
 ['ilia',1884,1919,[[1910,3,750,337]]],
 ['vas',1890,1916,[[1910,2,544,197]]],
 ['and',1889,1946,[[1910,7,494,369],[1913,1,473,508],[1916,7,494,369]]],
 ['hop',1894,1968,[[1910,7,550,369],[1913,1,529,508],[1916,7,550,369]]],
 ['vera',1886,1972,[[1910,7,606,313],[1924,3,750,337,40,160]]],
 ['stp',1858,1930,[[1910,2,544,141],[1911,0,191,186],[1929,2,544,141]]],
 ['aga',1862,1939,[[1910,2,544,85],[1911,0,222,84],[1929,2,544,85]]],
 ['yak',1899,1980,[[1910,3,750,225],[1937,7,606,257]]]
]
const atlas=$('.atlas'),mapSvg=$('.atlas svg'),range=$('.journey input')
const journey=$('.journey')
const names=['Николай','Варвара','Иван','Анна','Елена','Фёдор','Ольга','Илья','Владимир','Андрей','Надежда','Вера','Степан','Агафья','Яков']
let focus=-1,mapYear=1910,dates=[]
function selectTraveler(index){
 mapSvg.querySelectorAll('text.current').forEach(label=>label.classList.remove('current'))
 focus=index
 const people=focus<0?routes:[routes[focus]]
 dates=[...new Set(people.flatMap(r=>r[3].map(stop=>stop[0])))].sort((a,b)=>a-b)
 $('.events').innerHTML=dates.map(y=>'<i style="left:'+(y-1910)/70*100+'%"></i>').join('')
 paintMap(mapYear)
}
const tones=['#8a5a1f','#8d3f6b','#1f6a8a','#b4532a','#4d7a35','#5b5aa6','#7a6a2a','#966338','#396f72','#824a40','#607343','#5f507c','#986036','#406476','#705135']
const svgEl=(tag,attrs)=>{const e=document.createElementNS(mapSvg.namespaceURI,tag);for(const k in attrs)e.setAttribute(k,attrs[k]);return e}
// Newest first so each earlier portrait fades over an opaque older one.
const portraits={
 yak:[[Infinity,'map-yak.d424f51af6.webp']],
 ilia:[[Infinity,'map-ilia.2a65096b58.webp']],
 vas:[[Infinity,'map-vas.afc7d37d0e.webp']],
 and:[[Infinity,'map-and.8bcf5002bd.webp']],
 hop:[[Infinity,'map-hop.26743ad90d.webp']],
 vera:[[Infinity,'map-vera.3d8788c5a7.webp']],
 stp:[[Infinity,'map-stp.dafafa0d35.webp']],
 aga:[[Infinity,'map-aga.840bbe1724.webp']],
 nikolay:[[55,'map-nikolay-middle.355974799d.webp'],[35,'map-nikolay-young.3a33936365.webp']],
 varvara:[[55,'map-varvara-middle.87ad375a2c.webp'],[33,'map-varvara-young.f03ecfb9c1.webp']],
 ivan:[[39,'map-ivan-young.7553f17ec7.webp'],[24,'map-ivan-teen.f74f23ebc4.webp'],[14,'map-ivan-child.46efbcf87e.webp'],[6,'map-ivan-small.084646e926.webp']],
 anna:[[32,'map-anna-young.acdc9e3fe3.webp'],[20,'map-anna-teen.913f238b93.webp'],[14,'map-anna-child.779a326f86.webp'],[6,'map-anna-small.c62ecf1262.webp']],
 elena:[[26,'map-elena-young.38dbbc5f11.webp'],[19,'map-elena-teen.844bd9150a.webp'],[14,'map-elena-child.636af7d0f7.webp'],[6,'map-elena-small.4711f54451.webp']],
 sergey:[[35,'map-sergey-young.46a1cd0ee3.webp']],
 olga:[[35,'map-olga-young.b520a06fb3.webp']],
}
const arrivals=[]
const travelers=routes.map(([id,birth,end,stops],n)=>{
 const pin=document.createElement('button')
 pin.className='traveler'
 pin.innerHTML='<i class="p-'+id+'"></i>'
 pin.setAttribute('aria-label',names[n])
 pin.onclick=()=>selectTraveler(focus===n?-1:n)
 atlas.append(pin)
 // The line a person has travelled, in their colour, with a dot where each move began.
 const way=svgEl('g',{class:'way',style:'color:'+tones[n]})
 const lines=stops.slice(1).map(()=>{const l=svgEl('path',{class:'trail'});way.append(l);return l})
 const dots=stops.slice(1).map((_,k)=>{const d=svgEl('circle',{class:'from',r:6,cx:stops[k][2],cy:stops[k][3]});way.append(d);return d})
 mapSvg.append(way)
 const face=pin.querySelector('i')
 face.style.setProperty('--tone',tones[n])
 const layers=portraits[id].map(([until,file])=>{
  const photo=document.createElement('span')
  photo.style.cssText='position:absolute;inset:0;border-radius:inherit;pointer-events:none;background:center/cover url(/assets/family/'+file+')'
  if(!reduced)photo.style.transition='opacity .28s'
  face.append(photo)
  return {until,photo}
 })
 return year=>{
  for(const {until,photo} of layers)photo.style.opacity=year-birth<until?'1':'0'
  let arrival=-Infinity,x=stops[0][2],y=stops[0][3],moving=false,city=cities[stops[0][1]][2],last=null
  lines.forEach(l=>{l.setAttribute('d','');l.classList.remove('old')})
  dots.forEach(c=>{c.style.display='none'})
  for(let k=1;k<stops.length;k++){
   const [to,destination,X,Y,dx=0,dy=20]=stops[k],[,origin,ox,oy]=stops[k-1]
   if(origin===destination)continue // Anna is already in Vologda for the wedding.
   const start=to===1946?.65:.2
   const raw=clamp((year-to+1-start)/(1-start))
   if(raw<=0)break
   // Split the quadratic at f. The prefix ends exactly at the centre of the moving face.
   const f=ease(raw),g=1-f,cx=(ox+X)/2+dx,cy=(oy+Y)/2+dy
   const qx=g*ox+f*cx,qy=g*oy+f*cy
   x=g*qx+f*(g*cx+f*X)
   y=g*qy+f*(g*cy+f*Y)
   dots[k-1].style.display=''
   last?.classList.add('old')
   last=lines[k-1]
   last.setAttribute('d',`M${ox},${oy} Q${qx},${qy} ${x},${y}`)
   moving=raw<1
   city=cities[destination][2]
   arrival=to
  }
  if(focus<0&&year<arrival+1)arrivals.push({name:names[n],city})
  way.classList.toggle('moving',moving)
  pin.style.left=x/10+'%'
  pin.style.top=y/6+'%'
  // People fade in at birth and out after death instead of popping.
  const alpha=Math.min(year<=1910?(birth<=1910?1:0):clamp((year-birth)*2+1),clamp((end+1-year)*2))
  const dim=focus<0||focus===n?1:.25
  pin.hidden=alpha<=0
  pin.style.opacity=alpha*dim*(moving?.55:1)
  pin.classList.toggle('moving',moving)
  pin.setAttribute('aria-pressed',focus===n)
  way.style.display=focus<0||focus===n?'':'none'
  way.style.opacity=alpha*(focus<0?clamp((arrival+5-year)/3):1)
  if(focus===n){
   mapSvg.querySelectorAll('text').forEach(label=>label.classList.toggle('current',!pin.hidden&&!moving&&label.textContent===city))
   $('.mapCaption').textContent=names[n]+(moving?' → ':' · ')+(year<birth?'рождение в '+birth:year>=end+1?'год смерти — '+end:city)
  }
 }
})
// 1945: Ivan and Anna marry in Vologda; both portraits pause beside the city.
const wedding=svgEl('g',{class:'wedding'})
wedding.append(svgEl('circle',{cx:572,cy:148,r:15}),svgEl('circle',{class:'ring',cx:568,cy:148,r:6}),svgEl('circle',{class:'ring',cx:577,cy:148,r:6}))
mapSvg.append(wedding)
cities.forEach(([x,y,name],i)=>{
 // Every name sits beside its own dot.
 const left=[4,6,7,8].includes(i)
 const labelX=i===5?x:x+(left?-11:11)
 const labelY=y+(i===5?30:6)
 mapSvg.insertAdjacentHTML('beforeend','<circle cx="'+x+'" cy="'+y+'" r="4"/><text x="' +labelX+'" y="'+labelY+'" text-anchor="'+(i===5?'middle':left?'end':'start')+'">'+name+'</text>')
})
function paintMap(year){
 mapYear=year
 arrivals.length=0
 travelers.forEach(move=>move(year))
 wedding.style.opacity=clamp(1-Math.abs(year-1945.4)*1.2)
 range.value=Math.floor(year)
 $('.transport output').value=range.value
 if(focus<0){
  $('.mapCaption').textContent=year>=1945&&year<=1945.65?'Свадьба Ивана и Анны · Вологда':
   arrivals.length?arrivals.map(a=>a.name).join(' и ')+' → '+arrivals[0].city:'Семья Соколовых'
 }
 $('.prevEvent').disabled=!dates.some(y=>y<+range.value)
 $('.nextEvent').disabled=!dates.some(y=>y>+range.value)
}
// Slow the clock for moves, especially the wedding stop the map guide
// asks visitors to compare with 1946. Scrubbing still lands on exact years.
const moves=new Set(routes.flatMap(r=>r[3].slice(1).map(stop=>stop[0])))
const times=[0]
for(let year=1910;year<1980;year++){
 const duration=year===1945?4200:moves.has(year+1)?3000:260
 times.push(times.at(-1)+duration)
}
function playYear(ms){
 const i=times.findLastIndex(t=>t<=ms)
 paintMap(1910+i+(i===70?0:(ms-times[i])/(times[i+1]-times[i])))
}
selectTraveler(-1)
const seekMap=film(journey,times.at(-1),playYear)
range.oninput=()=>seekMap(times[+range.value-1910],true)
$('.allFamily').onclick=()=>selectTraveler(-1)
$('.paths').onclick=e=>e.currentTarget.setAttribute('aria-pressed',!atlas.classList.toggle('hideRoutes'))
function seekEvent(year){
 if(year!==undefined)seekMap(times[year-1910],true)
}
$('.prevEvent').onclick=()=>seekEvent(dates.findLast(y=>y<+range.value))
$('.nextEvent').onclick=()=>seekEvent(dates.find(y=>y>+range.value))
$('.speed').onclick=e=>{
 const speed=journey.dataset.speed=({1:2,2:4,4:8,8:0.5,0.5:1})[journey.dataset.speed||1]
 e.currentTarget.textContent=(speed===.5?'½':speed)+'×'
 e.currentTarget.setAttribute('aria-label','Скорость '+e.currentTarget.textContent)
}

// Swipe over the values or select the matching logo. Native radios also handle arrow keys.
{
 let start
 document.addEventListener('touchstart',e=>{
  start=e.touches.length===1&&e.target.closest('#m11 .scroll,#m11 fieldset')?e.touches[0]:null
 },{passive:true})
 document.addEventListener('touchend',e=>{
  if(!start)return
  const dx=e.changedTouches[0].clientX-start.clientX,dy=e.changedTouches[0].clientY-start.clientY
  start=null
  if(Math.abs(dx)<42||Math.abs(dx)<1.6*Math.abs(dy))return
  const radios=Array.from(document.querySelectorAll('#m11 input[name="rival"]'))
  if(!radios[0]?.closest('fieldset').offsetWidth)return
  const current=radios.findIndex(r=>r.checked)
  radios[(current+(dx<0?1:-1)+radios.length)%radios.length].click()
 },{passive:true})
}
