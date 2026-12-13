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
const version = async (name) => createHash('sha256').update(await readFile(path.join(outdir, name))).digest('hex').slice(0, 12)
const workers = ['worker.js', 'map-atlas.worker.js', 'map-chronicle.worker.js']
const workerUrls = Object.fromEntries(await Promise.all(workers.map(async name => [
  'process.env.NEXT_PUBLIC_DEMO_' + name.replaceAll('.', '_').replaceAll('-', '_').toUpperCase(), JSON.stringify('/browser-demo/' + name + '?v=' + await version(name)),
])))
await build({
  entryPoints: ['app/browser-demo-entry.tsx'], entryNames: 'entry', charset: 'utf8', minify: true, bundle: true, splitting: true, format: 'esm', platform: 'browser', outdir,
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
  alias: { 'next/dynamic': path.join(root, 'lib/browser-demo/next-dynamic.tsx'), 'next/navigation': path.join(root, 'lib/browser-demo/next-navigation.ts') },
  define: { ...workerUrls, 'process.env.NODE_ENV': '"production"', 'process.env.NEXT_PUBLIC_FOLKBRANCH_BUILD': '"demo"', 'process.env.NEXT_PUBLIC_FOLKBRANCH_ABOUT': JSON.stringify(JSON.stringify(buildAbout(root))) }, loader,
})
const css = await readFile('app/globals.css', 'utf8')
const compiled = await postcss([tailwind()]).process(css, { from: 'app/globals.css', to: `${outdir}/global.css` })
await build({ stdin: { contents: compiled.css, resolveDir: path.join(root, 'app'), loader: 'css' }, minify: true, bundle: true, outfile: `${outdir}/global.css`, loader })
const [globalVersion, cssVersion, entryVersion] = await Promise.all(['global.css', 'entry.css', 'entry.js'].map(version))
let html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Folkbranch demo</title><link rel="stylesheet" href="./entry.css?v=${cssVersion}"><link rel="stylesheet" href="./global.css?v=${globalVersion}"></head><body><div id="app"></div><script type="module" src="./entry.js?v=${entryVersion}"></script></body></html>`
if (process.env.PUBLIC_DEMO) {
  const { FIRST, SECOND } = await import('../lib/brand.ts')
  const { LOADER_CSS } = await import('../components/ui/loader-css.ts')
  const messages = {
    ru: ['Готовим демо', 'Вы откроете дерево вымышленной семьи Соколовых. Попробуйте изменить родство или добавить историю.', 'Демо. Не вводите личные данные. Изменения исчезнут при перезагрузке или закрытии вкладки.'],
    en: ['Preparing the demo', 'Explore the fictional Whitlock family tree. Try editing a relationship or adding a story.', 'Demo. Keep personal data out. Reloading or closing this tab clears your changes.'],
    es: ['Preparando la demo', 'Explora el árbol de los Whitlock, una familia ficticia. Prueba a editar una relación o añadir una historia.', 'Es una demo. Al recargar o cerrar la pestaña se perderán los cambios. No introduzcas datos sensibles.'],
    ca: ['Preparem la demo', 'Explora l’arbre dels Whitlock, una família fictícia. Prova de modificar una relació o afegir una història.', 'És una demo. En tornar a carregar o tancar la pestanya es perdran els canvis. No hi introdueixis dades sensibles.'],
  }
  html = html.replace('<html lang="en">','<html data-temporary lang="en">').replace('<link rel="stylesheet"',`<meta name="robots" content="noindex"><style>
    ${LOADER_CSS}
    body{margin:0;background:#f7f3ea;color:#30251e}
    #demo-message{position:fixed;inset:0;z-index:99999;background:#f7f3ea;text-align:center;overflow:auto;padding:clamp(20px,18vh,200px) 24px 32px}
    #demo-message .fb-loader{width:84px;height:84px;margin:auto}
    #demo-message h1{font:600 clamp(28px,5vw,40px)/1.2 Georgia,serif;margin:18px auto}
    #demo-message p{font:17px/1.55 system-ui;max-width:29em;margin:12px auto}
    #demo-message p:last-child{color:#685649;font-size:15px}
    #demo-warning{background:#2d241e;color:#fff7ea;padding:6px 14px;font:13px/1.35 system-ui;text-align:center}
    #demo-warning:not([hidden]){display:flex;align-items:center;justify-content:center;gap:8px;padding:2px 10px}
    html[data-temporary] [data-slot="dialog-overlay"]{top:var(--notice-height,0px)}
    html[data-temporary] [data-slot="dialog-content"]{top:calc(50% + var(--notice-height,0px)/2);max-height:calc(100dvh - var(--notice-height,0px) - 16px)}
    html[data-temporary] body{display:flex;flex-direction:column;height:100dvh}
    #app{contain:layout;flex:1;min-height:0;position:relative;overflow:hidden}
    #app>div:first-child{max-height:100%}
  </style><link rel="stylesheet"`).replace('<div id="app">',`<div id="demo-message" role="status"><div class="fb-loader" aria-hidden="true"><svg viewBox="0 0 64 64"><path class="a" d="${FIRST}"/><path class="b" d="${SECOND}"/></svg></div><h1></h1><p></p><p></p></div>
    <div id="demo-warning" hidden></div><script>{
     const words=${JSON.stringify(messages)}, lang=new URLSearchParams(location.search).get('lang')||(navigator.language.startsWith('ru')?'ru':'en')
     document.documentElement.lang=Object.hasOwn(words,lang)?lang:'en'
     const lines=words[document.documentElement.lang]
     document.querySelectorAll('#demo-message h1,#demo-message p').forEach((el,i)=>el.textContent=lines[i])
     document.getElementById('demo-warning').textContent=lines[2]
    }</script><script>${await readFile('scripts/demo-download.js', 'utf8')}</script><div id="app">`)
}
await writeFile(`${outdir}/index.html`,html)
