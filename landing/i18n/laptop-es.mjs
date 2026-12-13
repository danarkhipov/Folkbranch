const project='/Users/daniel/My Projects/Personal/folkbranch'
const {findPlaywright}=await import(pathToFileURL(project+'/tools/ref-board/lib.mjs'))
process.chdir(project+'/prototypes/selected')
import fs from 'node:fs'
import {pathToFileURL} from 'node:url'
const dir=fs.mkdtempSync('qa/v12/art-')
const ctx=await findPlaywright().chromium.launchPersistentContext(dir,{headless:true,args:['--use-mock-keychain','--password-store=basic'],offline:true,deviceScaleFactor:2,viewport:{width:856,height:535}})
try{
const p=ctx.pages()[0]
await p.goto(pathToFileURL('Modules.html').href)
for(const en of [true]){
 const html=await p.evaluate(en=>{
 const word=(a,b)=>en?b:a
 const names=word(['Иван Соколов','Николай Соколов','Варвара Соколова','Василий Соколов','Анастасия Соколова','Гавриил Лебедев','Евгения Лебедева'],['Iván Sokolov','Nikolái Sokolov','Varvara Sokolova','Vasili Sokolov','Anastasia Sokolova','Gavriil Lebedev','Evgenia Lebedeva'])
 const keys=['ivan','nikolay','varvara','fyodor','pelageya','pyotr','galina']
 const years=['1918 – 1985','1890 – 1962','≈1895 – 1970','1858 – 1930','1862 – 1941','1862 – 1925','1866 – 1940']
 const coords=[[247,83],[183,236],[311,236],[65,395],[180,395],[316,395],[431,395]]
 const tree=coords.map(([x,y],i)=>'<div class="node" style="left:'+x+'px;top:'+y+'px"><i class="p-'+keys[i]+'"></i>'+names[i].replace(' ','<br>')+'<small>'+years[i]+'</small></div>').join('')
 const wires=[[247,236,183,311,247,83],[122.5,395,65,180,183,236],[373.5,395,316,431,311,236]].map(([x,y,a,b,c,d])=>'<path d="M'+(a+22)+' '+y+'H'+(b-22)+' M'+x+' '+y+' V'+(y-45)+' H'+c+' V'+(d+75)+'"/><circle cx="'+x+'" cy="'+y+'" r="3"/>').join('')
 return '<div class="board"><header>◉　'+word('Соколовы　　 ✧ Ассистент　　 ⌕ Поиск　　 История　　 Настройки','Sokolov　 ✧ Asistente　 ⌕ Buscar　 Historial　 Ajustes')+'</header><svg width="496" height="535"><g fill="none" stroke="#76695b" stroke-width="1.4">'+wires+'</g></svg>'+tree+'<footer>＋　−　　 '+word('Предки Ивана Соколова','Antepasados de Iván Sokolov')+'</footer></div><article><strong><i class="p-ivan"></i>'+names[0]+'</strong><nav>'+word('Сведения　　 Биография　　 Семья　　 Фото　　 Рассказы','Datos　 Biografía　 Familia　 Fotos　 Relatos')+'</nav><h2>'+word('Учёба и работа','En el astillero')+'</h2>'+word('<p>Иван родился в Костроме в 1918 году. Его родители — <u>Николай Соколов</u> и <u>Варвара Соколова</u>.</p><p>В 1936 году он уехал в Ленинград учиться на кораблестроителя. А в 1941 году стал инженером на верфи в Ярославле.</p><h3>Семья</h3><p>В 1945 году в Вологде Иван женился на <u>Анне Беловой</u>. Они обосновались в Ярославле. В 1946 году у них родился Сергей, а в 1950 году — Елена.</p>','<p>Iván nació en Kostromá en 1918. Sus padres eran <u>Nikolái Sokolov</u> y <u>Varvara Sokolova</u>.</p><p>En 1936 se trasladó a Leningrado para estudiar construcción naval. En 1941 se hizo ingeniero en el astillero de Yaroslavl.</p><h3>Familia</h3><p>Iván y <u>Anna Belova</u> se casaron en Vólogda en 1945 y se instalaron en Yaroslavl. Su hijo Serguéi nació en 1946 y su hija Elena en 1950.</p>')+'</article>'
 },en)
 await p.evaluate(html=>{document.body.innerHTML=html},html)
 await p.addStyleTag({content:`
 body{margin:0;background:#f9f5eb radial-gradient(#ddd4c5 .8px,transparent 1px) 0 0/14px 14px;color:#30291e;font:14px/1.55 'Golos Text'}
 header,footer,article{position:absolute;box-shadow:0 2px 12px #50301125;border-radius:10px;background:#fffdf8;padding:9px 13px}
 header{left:10px;top:8px;font-size:12px}footer{left:12px;bottom:9px;font-size:12px}
 article{display:block!important;inset:9px 10px 9px 500px;padding:16px 21px;box-sizing:border-box}
 strong{display:flex;align-items:center;gap:10px;font:600 16px Literata}
 nav{display:block!important;margin:14px 0 24px;font-size:11px;padding:8px 0;border-block:1px solid #ddd5c6}
 h2,h3{font:600 26px Literata;margin:12px 0}h3{font-size:18px}p{margin:10px 0}
 .node{position:absolute;text-align:center;width:104px;transform:translate(-50%,-22px);font:600 12px/1.22 Literata}
 i{display:block;width:44px;height:44px;border-radius:50%;background-size:cover;box-shadow:0 0 0 2px white,0 0 0 3px #a2957b;margin:0 auto 6px}
 strong i{width:35px;height:35px;margin:0}small{display:block;font:11px 'Golos Text';margin-top:3px}circle{fill:#954a27;stroke:#fff}
 `})
 await p.evaluate(()=>document.fonts.ready)
 await p.screenshot({path:project+'/english-site-work/landing/i18n/build/es/art/laptop.png'})

}
}finally{await ctx.close();fs.rmSync(dir,{recursive:true,force:true})}
