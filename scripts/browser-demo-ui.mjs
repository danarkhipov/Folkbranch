import { buildAbout } from '../lib/about-build.ts'
import { readFile, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import path from 'node:path'
import { build } from 'esbuild'
import postcss from 'postcss'
import tailwind from '@tailwindcss/postcss'

const outdir = path.resolve(process.argv[2] ?? 'public/browser-demo')
const loader = { '.woff2': 'file', '.woff': 'file', '.png': 'file', '.svg': 'file' }
const root = process.cwd()
await build({
  entryPoints: ['components/map-atlas.worker.ts', 'components/map-chronicle.worker.ts'],
  minify: true, bundle: true, format: 'esm', platform: 'browser', outdir,
})
// The drawing of an exported chart and the order of the chart's rows: on their own, so they land beside the others and not under their source folders.
await build({ entryPoints: ['lib/export/render.worker.ts', 'lib/graph/order.worker.ts'], minify: true, bundle: true, format: 'esm', platform: 'browser', outdir, entryNames: '[name]' })
const version = async (name) => createHash('sha256').update(await readFile(path.join(outdir, name))).digest('hex').slice(0, 12)
const workers = ['worker.js', 'map-atlas.worker.js', 'map-chronicle.worker.js', 'render.worker.js', 'order.worker.js']
const workerUrls = Object.fromEntries(await Promise.all(workers.map(async name => [
  'process.env.NEXT_PUBLIC_DEMO_' + name.replaceAll('.', '_').replaceAll('-', '_').toUpperCase(), JSON.stringify('/browser-demo/' + name + '?v=' + await version(name)),
])))
const app = await build({
  entryPoints: ['app/browser-demo-entry.tsx'], entryNames: 'entry', charset: 'utf8', minify: true, bundle: true, splitting: true, format: 'esm', platform: 'browser', outdir, metafile: true,
  // Bundle the icon picker independently. Otherwise esbuild hoists ~2,000 icon imports into entry.js.
  plugins: [{ name: 'locale-tables', setup(b) {
    // The app only consumes the default table. Named exports duplicate every phrase in dynamic imports.
    b.onLoad({ filter: /[\\/]locales[\\/][\w-]+\.json$/ }, async ({ path }) => ({
      contents: 'export default ' + JSON.stringify(JSON.parse(await readFile(path, 'utf8'))),
      loader: 'js',
    }))
  } }, { name: 'lazy-icon-picker', setup(b) {
    b.onLoad({ filter: /lib[\\/]lucide-load\.ts$/ }, async ({ path }) => {
      const result = await build({ entryPoints: [path], write: false, bundle: true, minify: true, format: 'esm', platform: 'browser', external: ['react'] })
      return { contents: result.outputFiles[0].text, resolveDir: root }
    })
  } }],
  alias: { 'next/navigation': path.join(root, 'lib/browser-demo/next-navigation.ts') },
  define: { ...workerUrls, 'process.env.NODE_ENV': '"production"', 'process.env.NEXT_PUBLIC_FOLKBRANCH_BUILD': '"demo"', 'process.env.NEXT_PUBLIC_FOLKBRANCH_ABOUT': JSON.stringify(JSON.stringify(buildAbout(root))) }, loader,
})
// The files the windows people open first cannot do without: the offline copy of the demo fetches them before anything else
// (scripts/demo-offline.mjs, which reads this list and leaves it out of the copy).
const FIRST_WINDOWS = ['app/browser-demo-entry.tsx', 'components/person-panel.tsx', 'components/person-pages.tsx', 'components/person-pickers.tsx', 'components/settings/settings-dialog.tsx', 'components/side-panels.tsx']
const needed = new Set()
function need(name) {
  if (needed.has(name)) return
  needed.add(name)
  for (const i of app.metafile.outputs[name].imports) if (i.kind === 'import-statement' && app.metafile.outputs[i.path]) need(i.path)
}
for (const [name, out] of Object.entries(app.metafile.outputs)) if (FIRST_WINDOWS.includes(out.entryPoint)) need(name)
await writeFile(path.join(outdir, 'essential.json'), JSON.stringify([...needed].map((name) => path.basename(name))))
const css = await readFile('app/globals.css', 'utf8')
const compiled = await postcss([tailwind()]).process(css, { from: 'app/globals.css', to: `${outdir}/global.css` })
await build({ stdin: { contents: compiled.css, resolveDir: path.join(root, 'app'), loader: 'css' }, minify: true, bundle: true, outfile: `${outdir}/global.css`, loader })
const [globalVersion, cssVersion, entryVersion] = await Promise.all(['global.css', 'entry.css', 'entry.js'].map(version))
// What entry.js imports before it runs, named in the page: fetched beside it rather than after it, and counted by the loader's bar.
const firstChunks = new Set()
const chunksOf = (name) => { for (const i of app.metafile.outputs[name].imports) if (i.kind === 'import-statement' && app.metafile.outputs[i.path] && !firstChunks.has(i.path)) { firstChunks.add(i.path); chunksOf(i.path) } }
chunksOf(Object.keys(app.metafile.outputs).find((name) => path.basename(name) === 'entry.js'))
// And the worker's own file, the largest the opening waits for (it opens the archive): asked for beside the rest, so that the worker
// finds it in the cache (the host answers a revalidation from its ETag), and counted with them.
const preloads = [...firstChunks].map((name) => `<link rel="modulepreload" href="./${path.basename(name)}">`).join('') + `<link rel="prefetch" href=${workerUrls['process.env.NEXT_PUBLIC_DEMO_WORKER_JS']}>`
// The page's own file, or one it needs at once, did not come: nothing of the app can say so, so the page does. A button
// and a reload when the connection returns, never a screen that waits for good. Before the first paint nothing is lost by it.
const LOST = `<script>function folkbranchLost(){
  var words={ru:'Не удалось загрузить демо. Повторить',en:'Demo failed to load. Try again',es:'No se pudo cargar la demo. Reintentar',ca:'No s’ha pogut carregar la demo. Torna-ho a provar'}
  var lang=words[document.documentElement.lang]?document.documentElement.lang:'en', button=document.createElement('button')
  button.textContent=words[lang]; button.style.cssText='margin:24px auto;display:block;padding:12px 18px;font:16px system-ui'
  button.onclick=function(){location.reload()}
  var box=document.getElementById('demo-message')||document.body, mark=box.querySelector('.fb-loader'); if(mark) mark.remove(); box.appendChild(button)
  addEventListener('online',function(){location.reload()},{once:true})
}
// A browser too old for the page: it cannot run the script or lacks workers or WebAssembly. A script that does not parse never says so
// itself, and the loader would turn for ever; this says what is wrong, in the page's language.
function folkbranchOld(){
  var words={ru:'Этот браузер слишком старый для демо. Обновите его или откройте демо в другом браузере.',en:'This browser is too old to run the demo. Update it or open the demo in another browser.',es:'Este navegador es demasiado antiguo para la demo. Actualízalo o abre la demo en otro navegador.',ca:'Aquest navegador és massa antic per a la demo. Actualitza’l o obre la demo en un altre navegador.'}
  var box=document.getElementById('demo-message')||document.body, mark=box.querySelector('.fb-loader'); if(mark) mark.remove()
  var p=document.createElement('p'); p.setAttribute('role','alert'); p.id='demo-unsupported'; p.style.cssText='font:17px/1.5 system-ui;margin:24px auto;max-width:29em;padding:0 16px'
  p.textContent=words[document.documentElement.lang]||words.en; box.appendChild(p)
}
addEventListener('error',function(e){ if(e.filename&&e.filename.indexOf('/entry.js')>-1&&!document.querySelector('.pcard')) folkbranchOld() })
// A style file lost on a bad line is asked for twice more.
function folkbranchStyle(link){
  var tries=+link.dataset.tries||0; if(tries>1) return
  setTimeout(function(){var again=link.cloneNode(); again.dataset.tries=tries+1; again.onerror=function(){folkbranchStyle(again)}; link.replaceWith(again)},1000*(tries+1))
}</script>`
let html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Folkbranch demo</title>${LOST}<link rel="stylesheet" href="./entry.css?v=${cssVersion}" onerror="folkbranchStyle(this)"><link rel="stylesheet" href="./global.css?v=${globalVersion}" onerror="folkbranchStyle(this)">${preloads}</head><body><div id="app"></div><script type="module" src="./entry.js?v=${entryVersion}" onerror="folkbranchLost()"></script></body></html>`
if (process.env.PUBLIC_DEMO) {
  const { FIRST, SECOND } = await import('../lib/brand.ts')
  const { FULL_OFFLINE } = await import('../lib/offline-flags.ts')
  const prepare = (await readFile('scripts/demo-prepare.js', 'utf8')).replace('/*FULL_OFFLINE*/false', String(FULL_OFFLINE))
  const { LOADER_CSS } = await import('../components/ui/loader-css.ts')
  const { PROGRESS_CSS, PROGRESS_JS, progressMarkup, progressNames } = await import('../components/ui/loader-progress.ts')
  // The demo's shares of the bar, measured like the app's (a phone four times slower, a slow line, first visit): its files 13.7 s, the
  // worker starting and opening the archive here 2.9 s, the family 0.1 s, the people 1.4 s, the faces (in memory) and the last turn 0.15 s.
  const DEMO_WEIGHTS = [0.74, 0.16, 0.02, 0.06, 0.01, 0.01]
  // Use the same milestones before and after the app takes over.
  const steps = {}
  for (const lang of ['ru', 'en', 'es', 'ca']) {
    const table = JSON.parse(await readFile('locales/' + lang + '.json', 'utf8'))
    const t = (key) => table[key] || key
    steps[lang] = [...progressNames(t), t('Loading')]
  }
  // Under the bar, one short line, the same for everyone (the steps say the rest); the banner the app keeps at its top says more.
  const notes = {
    ru: 'Вымышленная семья. Изменения не сохраняются.',
    en: 'A made-up family. Changes are not saved.',
    es: 'Una familia ficticia. Los cambios no se guardan.',
    ca: 'Una família fictícia. Els canvis no es desen.',
  }
  const banners = {
    ru: 'Демо. Не вводите личные данные. Изменения исчезнут при перезагрузке или закрытии вкладки.',
    en: 'Demo. Keep personal data out. Reloading or closing this tab clears your changes.',
    es: 'Es una demo. Al recargar o cerrar la pestaña se perderán los cambios. No introduzcas datos personales.',
    ca: 'És una demo. En tornar a carregar o tancar la pestanya es perdran els canvis. No hi introdueixis dades personals.',
  }
  // The app's style files come only after this screen (below), so
  // its faces are named here too, and the two most read are fetched at once (a face of another script comes only if used).
  const builtCss = await readFile(`${outdir}/global.css`, 'utf8')
  const faces = (builtCss.match(/@font-face\{[^}]*Literata Variable[^}]*normal[^}]*\}/g) ?? []).filter((f) => !/font-style:italic/.test(f))
  const firstFaces = faces.flatMap((f) => /literata-(latin|cyrillic)-wght-normal[^"')]*\.woff2/.exec(f)?.[0] ?? []).map((f) => `<link rel="preload" as="font" type="font/woff2" crossorigin href="./${f}">`).join('')
  html = html.replace('<html lang="en">','<html data-temporary lang="en">').replace('<link rel="stylesheet"',`<meta name="robots" content="noindex"><style>
    ${LOADER_CSS}
    body{margin:0;background:#f7f3ea;color:#30251e}
    ${faces.join('')}
    #demo-message{--font-serif:"Literata Variable",ui-serif,Georgia,serif;position:fixed;inset:0;z-index:99999;display:grid;place-items:center;background-color:var(--paper,#f7f3ea);background-image:radial-gradient(var(--paper-dot,#d9d2c2) 1px,transparent 1.2px);background-size:22px 22px}
    #demo-message[hidden]{display:none}
    #demo-message .fb-loader{width:56px;height:56px}
    #demo-message .fb-demo-note{position:absolute;top:calc(100% + 22px + 24px + 14px + 3px + 18px);left:50%;width:260px;margin:0 0 0 -130px;font:13px/1.45 system-ui,sans-serif;color:#7a6e60;text-align:center;text-wrap:balance}
    ${PROGRESS_CSS}
    #demo-warning{background:#2d241e;color:#fff7ea;padding:6px 14px;font:13px/1.35 system-ui;text-align:center}
    html[data-temporary] [data-slot="dialog-overlay"]{top:var(--notice-height,0px)}
    html[data-temporary] [data-slot="dialog-content"]{top:calc(50% + var(--notice-height,0px)/2);max-height:calc(100dvh - var(--notice-height,0px) - 16px)}
    html[data-temporary] body{display:flex;flex-direction:column;height:100dvh}
    #app{contain:layout;flex:1;min-height:0;position:relative;overflow:hidden}
    #app>div:first-child{max-height:100%}
  </style>${firstFaces}<link rel="stylesheet"`).replace('<div id="app">',`<div id="demo-message" role="status"><div class="fb-loader-body"><div class="fb-loader-size"><div class="fb-loader-spin"><div class="fb-loader" aria-hidden="true"><svg viewBox="0 0 64 64"><path class="a" d="${FIRST}"/><path class="b" d="${SECOND}"/></svg></div></div></div><div class="fb-progress-host">${progressMarkup([''], '')}</div><p class="fb-demo-note"></p></div></div>
    <div id="demo-warning" hidden></div><script>{
     const notes=${JSON.stringify(notes)}, lang=new URLSearchParams(location.search).get('lang')||(navigator.language.startsWith('ru')?'ru':'en')
     document.documentElement.lang=Object.hasOwn(notes,lang)?lang:'en'
     document.querySelector('#demo-message .fb-demo-note').textContent=notes[document.documentElement.lang]
     document.getElementById('demo-warning').textContent=${JSON.stringify(banners)}[document.documentElement.lang]
     const steps=${JSON.stringify(steps)}[document.documentElement.lang]
     const name=document.querySelector('#demo-message .fb-step'); name.dataset.names=JSON.stringify(steps.slice(0,-1)); name.textContent=steps[0]
     document.querySelector('#demo-message .fb-progress').setAttribute('aria-label',steps.at(-1))
    }</script><script data-weights="${JSON.stringify(DEMO_WEIGHTS)}">${PROGRESS_JS}</script><script>${prepare}</script><div id="app">`)
}
if (process.env.PUBLIC_DEMO) {
  // The app's style files are read after the first screen and its words: a script waits for every style file above it, and on a
  // slow line that held the demo's first screen in English and its bar at nothing for seconds (they weigh 470 KB).
  const styles = html.match(/<link rel="stylesheet"[^>]*>/g) ?? []
  for (const link of styles) html = html.replace(link, '')
  html = html.replace('<div id="app">', `${styles.join('')}<div id="app">`)
}
await writeFile(`${outdir}/index.html`,html)
