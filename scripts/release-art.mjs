// Language-neutral scenes for both release feeds. Coordinates use a 440 × 164 artboard.
const ink = '#75462f', paper = '#fffaf0', green = '#386e62', red = '#b95232'
const path = (d, color=ink, fill='none') => `<path d="${d}" stroke="${color}" fill="${fill}"/>`
const dot = (x,y,r=4,fill=green,stroke='none') => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" stroke="${stroke}"/>`
const box = (x,y,w,h,r=6,fill=paper) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}"/>`
const at = (x,y,shape,scale=1) => `<g transform="translate(${x} ${y}) scale(${scale})">${shape}</g>`
const repeat = (n,fn) => Array.from({length:n},(_,i)=>fn(i)).join('')
const glyphs = {
 layout:'M2 3h20v18H2zM2 9h20M10 9v12',
 tree:'M12 2v10M5 17v-5h14v5M9 2h6v5H9zM2 17h6v5H2zM16 17h6v5h-6z',
 update:'M3 11a9 9 0 1 1 2 7M3 4v7h6M12 7v9m-4-4 4 4 4-4',
 map:'M2 6l7-3 6 3 7-3v15l-7 3-6-3-7 3zM9 3v15M15 6v15',
 voice:'M9 5a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0zM5 11a7 7 0 0 0 14 0M12 18v4M9 22h6',
 book:'M12 6Q7 2 2 4v15q5-2 10 2 5-4 10-2V4q-5-2-10 2v15',
 check:'M4 12l5 5L20 6', link:'M10 13a5 5 0 0 1 0-7l3-3a5 5 0 1 1 7 7l-3 3M14 11a5 5 0 0 1 0 7l-3 3a5 5 0 0 1-7-7l3-3',
 lock:'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3M12 15v2',
 pin:'M12 22Q4 13 4 9a8 8 0 0 1 16 0Q20 13 12 22M9 9a3 3 0 1 1 6 0a3 3 0 1 1-6 0',
 globe:'M2 12a10 10 0 1 0 20 0a10 10 0 1 0-20 0M2 12h20M12 2Q3 12 12 22Q21 12 12 2',
 calendar:'M3 5h18v16H3zM3 10h18M8 2v6M16 2v6M8 15h3',
 archive:'M2 4h20v5H2zM4 9v12h16V9M10 13h4',
 print:'M6 8V2h12v6M6 17H2V8h20v9h-4M6 14h12v8H6z',
 spark:'M11 2Q12 11 21 12Q12 13 11 22Q10 13 1 12Q10 11 11 2M20 1v6M17 4h6',
 merge:'M2 5h3q3 0 5 4t5 3h7m-5-5 5 5-5 5M2 19h3q3 0 5-4',
 package:'M2 7l10-5 10 5v10l-10 5-10-5zM2 7l10 5 10-5M12 12v10M7 4.5l10 5',
 photo:'M2 3h20v18H2zM2 17l6-6 4 4 4-4 6 6M14 7a1 1 0 1 1-2 0a1 1 0 1 1 2 0',
 mail:'M2 4h20v16H2zM2 5l10 8L22 5',
}
const mark = (name,x,y,size=24,c=green) => at(x-size/2,y-size/2,path(glyphs[name],c),size/24)
export function icon(topic) {
 if (!glyphs[topic]) throw Error('Unknown release topic '+topic)
 return `<svg width="24" height="24" aria-hidden="true" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round" stroke-width="1.6" viewBox="0 0 24 24"><path d="${glyphs[topic]}"/></svg>`
}
const person = (x,y,c=green,r=22) => at(x,y,dot(0,0,22,paper,c)+dot(0,-6,7,c)+path('M-13 12q13-21 26 0q-13 12-26 0',c,c),r/22)
const arrow = (x,y,w=48) => at(x,y,path(`M0 0h${w}m-9-8 9 8-9 8`,green))
const cursor = (x,y,c) => at(x,y,path('M0 0l7 27 5-10 10-3z',paper,c))
const badge = (name,x,y,c=green) => dot(x,y,14,c,paper)+mark(name,x,y,18,paper)
const sheet = (x,y) => at(x,y,box(0,0,95,78)+path('M14 18h33M14 32h64M14 46h55M14 60h36'))
const phone = (x,y) => box(x,y,78,130,12)+path(`M${x+28} ${y+9}h22m-20 111h18`)
const photo = (x,y,w=76) => at(x,y,box(0,0,80,68,3)+box(6,6,68,48,1,'#d6e1d8')+dot(52,20,7,red)+path('M6 47l20-22 14 17 9-8 25 19H6Z',green,green),w/80)
const wave = (x,y) => at(x,y,[4,8,15,6,10,20,14,7,13,5,3].map((h,i)=>path(`M${i*7} ${-h}v${2*h}`,red)).join(''))
const tree = (x,y,s=1) => at(x,y,path('M0 0v62M-48 62h96')+dot(0,62,3,ink)+person(0,0)+person(-48,62,red)+person(48,62),s)
const panel = (x,y,w,h) => box(x,y,w,h)+path(`M${x} ${y+20}h${w}`)+repeat(3,i=>dot(x+12+10*i,y+10,2.5,ink))
const map = path('M0 45l84 31 35-64 78 54 88-54 45 51 110-42M45 0l16 134 91-34 12-100M308 0l-44 98 65 42 55-140','#cbbfa8')
 +'<path d="M-6 103Q60 22 160 89T305 55T445 86" stroke="#a7c5c3" stroke-width="11"/>'
 +path('M32 142h376m-310 0v-8m75 8v-8m75 8v-8m75 8v-8')+dot(173,142,7,paper,red)
const calendar=box(45,23,136,117)+path('M45 53h136M76 14v20M150 14v20')+repeat(15,i=>dot(64+i%5*24,70+Math.floor(i/5)*25,5,[1,8,10].includes(i)?red:'#cbbfa8'))
const art={
 '1.13.0':panel(28,15,152,124)+tree(104,57,.7)+arrow(190,80,32)+box(252,22,152,112,8)+repeat(7,i=>box(264+i*19,36,15,15,3,i===6?'#ccdfd6':paper)+path(`M${268+i*19} 44h7`))+mark('archive',296,98,46)+badge('lock',376,112,red)+path('M322 94h38M322 106h26'),
 '1.12.0':panel(33,15,192,124)+tree(129,57,.85)+path('M22 140h214l-10 8H32Z',ink,paper)+phone(302,17)+tree(341,57,.52)+arrow(242,80,42),
 '1.11.0':panel(48,15,204,134)+tree(150,61,.89)+phone(293,17)+person(332,58,green,17)+box(302,84,27,13,3,green)+box(332,84,30,13,3,'#ead9bc')+arrow(314,111,31)+cursor(220,102,red),
 '1.10.0':tree(110,46,1.13)+path('M62 94Q110 54 158 94M62 88Q110 48 158 88',green)+badge('book',131,30)+badge('spark',181,96,red)+sheet(246,19)+path('M258 98v25h37')+sheet(289,68)+cursor(271,43,red)+cursor(351,99,green),
 '1.9.0':map+mark('pin',85,44,36,red)+mark('pin',173,84,44)+path('M173 105l54-46h40')+box(258,14,135,90)+box(245,24,135,90)+photo(255,38,52)+path('M317 45h49M317 57h45M317 69h30M256 94h109'),
 '1.8.0':path('M220 41v24h95v59',green)+'<path d="M220 65H125v60" stroke-dasharray="5 6" opacity=".55"/>'+person(220,35)+person(125,125,'#b9a38d')+person(315,125)+path('M147 113q67-49 140-15m-6-12 6 12-13 3',red)+dot(315,103,6,paper,green)+cursor(313,99,green),
 '1.7.0':map+path('M60 85L175 47 260 102 367 51',green)+path('M60 85l130 22 70-5',red)+[[60,85],[175,47],[260,102],[367,51]].map(([x,y])=>mark('pin',x,y-16,36)).join('')+person(190,105,red,16),
 '1.6.0':panel(52,29,147,106)+box(80,64,90,51,11,green)+mark('update',125,89,32,paper)+cursor(150,100,red)+arrow(218,83)+path('M295 51v61a43 12 0 0 0 86 0V51M295 51a43 12 0 1 0 86 0a43 12 0 1 0-86 0M295 80a43 12 0 0 0 86 0')+badge('check',376,113),
 '1.5.1':repeat(2,i=>at(50+i*190,25,panel(0,0,145,110)+mark('package',72,65,53,i?green:red)+badge('check',137,96))),
 '1.5.0':path('M174 79a23 23 0 0 1-2-46a37 32 0 0 1 70-1a30 24 0 1 1 12 47Z',green,paper)+wave(177,51)+path('M216 79v17H88v14m128-14h128v14m-128-14v14')+repeat(3,i=>person(88+128*i,128,green,18)+at(109+128*i,113,sheet(0,0),.38)),
 '1.4.0':tree(96,49,.75)+photo(118,77,65)+arrow(193,82)+tree(327,45)+badge('photo',344,31,red)+badge('photo',385,122),
 '1.3.0':calendar+arrow(199,81)+phone(273,16)+mark('calendar',312,81,45)+badge('check',349,114),
 '1.2.0':mark('link',50,80,36)+arrow(79,80,32)+phone(130,17)+mark('voice',169,84,46,red)+box(246,33,163,98,3)+person(294,81)+person(362,81,red)+'<path d="M265 52h58v58h-58zM333 52h58v58h-58z" stroke-dasharray="5 4"/>',
 '1.1.0':'<image href="/assets/logo.svg" x="50" y="42" width="80" height="80"/>'+mark('globe',191,82,57)+repeat(3,i=>box(254,22+43*i,133,34,7,i===1?'#ccdfd6':paper)+path(`M269 ${39+i*43}h${54+i*8}`))+mark('check',367,82),
 '1.0.0':panel(96,13,248,138)+repeat(4,i=>path(`M152 ${53+25*i}h${142-i*15}`)+(i===3?dot(128,128,7,paper,red):mark('check',128,53+i*25,20))),
 '0.9.0':person(105,46)+person(105,117)+dot(126,30,7,red)+dot(126,101,7,green)+path('M145 46h24l39 36-39 35h-24')+arrow(208,82,71)+person(330,82,green,32)+dot(360,60,8,red)+dot(360,83,8,green),
 '0.8.0':mark('voice',62,85,51)+arrow(102,85)+box(177,41,213,88)+person(222,85)+wave(279,85)+badge('link',381,46),
 '0.7.0':tree(101,50)+arrow(180,83,40)+mark('print',266,84,54)+box(317,26,85,112,1)+tree(359,65,.49),
 '0.6.0':mark('tree',70,37,33)+mark('photo',70,83,33)+mark('book',70,129,33)+path('M100 37l38 46-38 46')+arrow(111,83)+mark('archive',222,81,74)+arrow(275,83)+mark('update',365,82,56),
 '0.5.0':tree(220,43,1.17)+cursor(139,110,green)+cursor(299,107,red)+person(62,70)+person(378,70,red)+path('M86 70h37l17 25M354 70h-36l-17 25','#b89c83'),
 '0.4.0':mark('spark',90,82,60)+path('M126 82h72V42h68M198 82v42h68')+person(290,42)+person(290,124)+path('M330 22v120','#b89c83')+mark('lock',374,82,38,red),
 '0.3.0':panel(45,34,126,96)+path('M73 75l14 13-14 13m24 1h39')+arrow(189,82)+mark('package',321,80,85)+badge('lock',363,109),
 '0.2.0':person(220,38)+path('M220 60v17H110v11m110-11h110v11')+mark('mail',110,119,52,red)+mark('book',330,119,52)+dot(142,120,6,red)+dot(363,120,6),
 '0.1.0':tree(115,49)+path('M139 49h91')+box(228,22,170,120)+photo(244,38,55)+photo(310,38,55)+path('M244 103h125M244 117h83'),
}
export function illustration(version) {
 if (!art[version]) throw Error('Missing release illustration for '+version)
 return `<svg class="drawing" viewBox="0 0 440 164" aria-hidden="true" fill="none" stroke="${ink}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round">${art[version]}</svg>`
}
