// How far the opening has come, under the loader's mark: the name of the step under way, and a short thin bar beneath it. The
// bar is the share of the work done, counted, not made up: the page's own files as the browser has them, the app started, the
// archive come, the people put on the chart one batch after another, the faces in sight decoded, and the exit.
// Each step has the share of the bar that it took of a slow phone's opening, so the bar goes on at an even pace. Between two counts it may go on at the
// pace it has had, but never as far as the next count; it never goes back, never jumps, and ends only as the loader goes.
//
// A name stays at least 0.9 s, so that it can be read, and gives way to the step under way as soon as it has: a step quicker
// than that is passed over, but the last name never holds up the chart. A loader ready within 1 s shows none (nor the bar).
//
// The mark is not the script's: it turns evenly in its half-turns (loader-css.ts) while the page loads, and spins up and goes into
// a point only once everything is ready (loader.tsx), and the chart grows out of that point (components/chart-reveal.ts).
//
// It is not React's: the server's page carries the script inline (app/layout.tsx; the demo's page too, scripts/browser-demo-ui.mjs),
// so the bar can move while the app's files are still coming, and on into the app's own loader, which takes
// it over where it stands. React draws the block once and never again (dangerouslySetInnerHTML); the script fills it in.

/**
 * The steps' shares of the bar, measured on a phone four times slower than this computer, on a slow line, opening for the first
 * time (medians; «Sokolovs» and a family of 600): the files 7.2 s, starting 1.1 s, the
 * archive 0.7 to 0.9 s, the people 0.4 to 0.5 s, the faces in the window 1 to 2.1 s, the exit 0.12 s. PROGRESS_JS is built from these.
 */
export const STEP_WEIGHTS = [0.64, 0.1, 0.07, 0.04, 0.135, 0.015] as const
/** The steps by number, for the callers. */
export const STEP = { files: 0, start: 1, data: 2, people: 3, faces: 4, last: 5 } as const

export const progressNames = (t: (key: string) => string) => [
  t('Loading libraries'), t('Preparing tools'), t('Applying styles'),
  t('Opening the archive'), t('Getting the data'), t('Tracing family ties'), t('Placing the people'), t('Bringing in the faces'), t('Almost ready'),
]

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&${({ '&': 'amp', '<': 'lt', '>': 'gt', '"': 'quot' } as Record<string, string>)[c]};`)

/** The block as the server sends it, at its start. `steps`: resource stages followed by the remaining steps; `name`: what a screen reader calls the bar. */
export const progressMarkup = (steps: readonly string[], name: string) =>
  `<div class="fb-progress" role="progressbar" aria-label="${esc(name)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">`
  + `<div class="fb-step" aria-hidden="true" data-names="${esc(JSON.stringify(steps))}">${esc(steps[0])}</div>`
  + `<div class="fb-bar" aria-hidden="true"><i></i></div><span class="fb-said" aria-live="polite"></span></div>`

export const PROGRESS_CSS = `.fb-progress{position:absolute;top:calc(100% + 22px);left:50%;width:min(88vw,30rem);margin-left:calc(min(88vw,30rem)/-2);text-align:center;opacity:0;transition:opacity .3s ease-out}
.fb-progress.on{opacity:1}
.fb-progress.flow{position:relative;top:auto;left:auto;width:auto;margin:22px auto 0}
.fb-step{height:24px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font:400 16px/24px Georgia,serif;color:#3a322a}
.fb-bar{width:112px;height:3px;margin:14px auto 0;border-radius:2px;background:#e1d9c8;overflow:hidden}
.fb-bar>i{display:block;height:100%;border-radius:2px;background:var(--accent,#a4502e);transform:scaleX(0);transform-origin:0 50%}
[dir=rtl] .fb-bar>i{transform-origin:100% 50%}
.fb-said{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.fb-loader-screen.cover>.fb-loader-body,#demo-message>.fb-loader-body{position:absolute;top:calc(46vh - 28px);top:calc(46svh - 28px);left:calc(50% - 28px);width:56px;height:56px}
.fb-loader-screen.cover{opacity:.996}
@media (prefers-reduced-motion:reduce){.fb-progress{transition:none}}`

/**
 * The counting, inline in the page's head: window.__fbProgress. `step(i, done, total, unit)` says where step i is (a later step
 * ends those before it, and a step never goes back; `unit`, of the same measure, is how far one more count goes).
 * `finish()` says the loader is going; `real()` is the share counted, `now()` the
 * share shown. The page's files are those its own tags name (not those the app asks for later), counted once the browser has
 * them. Only work left when the bar becomes visible counts.
 * A burst of completed requests can move the bar at most eight points per frame.
 * The script's data-weights may give other shares (the demo's page does: its archive opens in the browser).
 */
/** Set once the first opening in this browser begins to reveal the chart. */
export const SEEN_KEY = 'folkbranch-loader-seen'
/** Runs before the page's code where the loader is drawn: in a browser that never opened the app, the mark shows at once. */
export const FIRST_OPEN_JS = `try{if(!localStorage.getItem(${JSON.stringify(SEEN_KEY)})){var b=document.currentScript.parentNode;b.classList.remove('fb-wait');b.setAttribute('data-first','')}}catch(e){}`

export const PROGRESS_JS = `(function(){if(window.__fbProgress)return;
var me=(document.currentScript||{}).dataset||{},W=[${STEP_WEIGHTS.join(',')}];try{if(me.weights)W=JSON.parse(me.weights)}catch(e){}
var N=W.length,cur=0,st=[],fin=false,shown=0,t0=performance.now(),moved=t0,run=0,R=0,log=[],list=null,
base=0,visibleAt=0,name=-1,nameAt=0,fileName=0,readMs=920;for(var z=0;z<N;z++)st.push([0,1,1]);
function files(){var l=list;if(!l){l=[];var seen={},q=document.querySelectorAll('script[src]:not([nomodule]),link[rel=stylesheet][href],link[rel=modulepreload][href],link[rel=prefetch][href]');
for(var i=0;i<q.length;i++){var u=q[i].src||q[i].href;if(u&&!seen[u]){seen[u]=1;l.push(u)}}if(document.readyState!=='loading')list=l}
var d=0,bytes=0;for(var j=0;j<l.length;j++){var e=performance.getEntriesByName(l[j]);if(e.length&&e[0].responseEnd>0){d++;bytes+=e[0].decodedBodySize||0}}var n=l.length;
// Bundles load concurrently. Use decoded bytes for broad preparation stages, independent of chunk count and compression.
fileName=bytes<256*1024?0:bytes<1024*1024?1:2;
return[d,n]}
function frac(i){var s=st[i];return[s[1]>0?Math.min(1,s[0]/s[1]):1,s[1]>0?s[2]/s[1]:0]}
function real(now){if(fin)return[1,0];if(cur===0){var x=files();if(x[1]&&x[0]>=x[1]&&document.readyState!=='loading'){cur=1;log.push([Math.round(now),'files',x[1]])}
else return[W[0]*(x[1]?x[0]/x[1]:0),W[0]/Math.max(x[1],1)]}var s=0;for(var i=0;i<cur;i++)s+=W[i];var f=frac(cur);return[s+W[cur]*f[0],W[cur]*Math.min(f[1],1-f[0])]}
function tick(){run=0;var block=document.querySelector('.fb-progress');if(!block&&document.readyState!=='loading')return;
var now=performance.now(),r=real(now);
if(block&&now-t0>=1000){
if(!visibleAt){visibleAt=moved=now;base=r[0]}
var left=Math.max(1-base,1e-6),elapsed=now-visibleAt;
var counted=Math.max(0,(r[0]-base)/left),want;
if(counted>R+1e-6){R=counted;moved=now}
var pace=Math.max(R/Math.max(elapsed,1),.04/1000),ahead=Math.min(.06,r[1]/left*.85);
// A burst of small files says little about the next bundle. Spread the same allowance over at least 1.2 s.
if(cur===0)pace=Math.min(pace,ahead/1200);
want=R+Math.min(ahead,pace*(now-moved));
want=Math.min(.99,want,elapsed/1200)
if(fin)want=1;
if(want>shown)shown+=Math.min(.08,(want-shown)*(fin?1:.2));
draw(now)}
if(!(fin&&shown>=1))run=requestAnimationFrame(tick)}
function draw(now){// The first people update starts row ordering. Subsequent updates place the chart.
var next=cur===0?fileName:cur+2+(cur>${STEP.people}||(cur===${STEP.people}&&st[cur][0]>0)?1:0);
if(!fin&&next>name&&(name<0||now-nameAt>=readMs)){name=next;nameAt=now;log.push([Math.round(now),'name',name])}
if(name<0)return;
var p=Math.floor(shown*100),key=p+'/'+name,bars=document.querySelectorAll('.fb-progress');
for(var b=0;b<bars.length;b++){var el=bars[b];if(el.getAttribute('data-at')===key)continue;el.setAttribute('data-at',key);el.classList.add('on');
var nm=el.querySelector('.fb-step'),names=[];try{names=JSON.parse(nm.getAttribute('data-names'))}catch(e){}var words=names[name]||'';
if(nm&&nm.textContent!==words)nm.textContent=words;var bar=el.querySelector('.fb-bar>i');if(bar)bar.style.transform='scaleX('+shown.toFixed(3)+')';
el.setAttribute('aria-valuenow',p);el.setAttribute('aria-valuetext',words);var sp=el.querySelector('.fb-said');if(sp&&sp.textContent!==words)sp.textContent=words}}
function go(){if(!run)run=requestAnimationFrame(tick)}
window.__fbProgress={log:log,
step:function(i,done,total,unit){if(fin||i<cur||i>=N)return;var f=total>0?done/total:1,s=st[i],was=s[1]>0?s[0]/s[1]:1;if(i===cur&&cur>0&&f<was)return;
if(i>cur){cur=i;log.push([Math.round(performance.now()),'step',i])}st[i]=[done,total>0?total:0,unit||1];go()},
finish:function(){if(fin)return;fin=true;log.push([Math.round(performance.now()),'finish']);go()},
mark:function(n,t){log.push([Math.round(t==null?performance.now():t),n])},real:function(){return fin?1:R},now:function(){return shown}};
go()})()`

type Engine = { step: (i: number, done: number, total: number, unit?: number) => void; finish: () => void; mark: (name: string, at?: number) => void }
const engine = () => (typeof window === 'undefined' ? undefined : (window as Window & { __fbProgress?: Engine }).__fbProgress)
/** Whether the page carries the counting (the app's always does; the server renders the block, the browser has the script). */
export const hasProgress = () => typeof window === 'undefined' || !!engine()
/** Where step `i` is: `done` of `total`, one more count being `unit` of them (1 when left out). */
export const progress = (i: number, done: number, total: number, unit?: number) => engine()?.step(i, done, total, unit)
/** The loader is going: the bar may go to its end. */
export const progressDone = () => engine()?.finish()
/** A moment of the opening (now, or at `at` on the page's clock), kept in the log (window.__fbProgress.log) that the shares above were measured from. */
export const progressMark = (name: string, at?: number) => engine()?.mark(name, at)
