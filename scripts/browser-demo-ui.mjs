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
  entryPoints: ['app/browser-demo-entry.tsx'], entryNames: 'entry', bundle: true, splitting: true, format: 'esm', platform: 'browser', outdir,
  alias: { 'next/dynamic': path.join(root, 'lib/browser-demo/next-dynamic.tsx'), 'next/navigation': path.join(root, 'lib/browser-demo/next-navigation.ts') },
  define: { 'process.env.NODE_ENV': '"production"', 'process.env.NEXT_PUBLIC_FOLKBRANCH_BUILD': '"demo"', 'process.env.NEXT_PUBLIC_FOLKBRANCH_ABOUT': '"{}"' }, loader,
})
await build({
  entryPoints: ['components/map-atlas.worker.ts', 'components/map-chronicle.worker.ts'],
  bundle: true, format: 'esm', platform: 'browser', outdir,
})
const css = await readFile('app/globals.css', 'utf8')
const compiled = await postcss([tailwind()]).process(css, { from: 'app/globals.css', to: `${outdir}/global.css` })
await build({ stdin: { contents: compiled.css, resolveDir: path.join(root, 'app'), loader: 'css' }, bundle: true, outfile: `${outdir}/global.css`, loader })
const version = async (name) => createHash('sha256').update(await readFile(path.join(outdir, name))).digest('hex').slice(0, 12)
const [globalVersion, cssVersion, entryVersion] = await Promise.all(['global.css', 'entry.css', 'entry.js'].map(version))
await writeFile(`${outdir}/index.html`, `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Folkbranch demo</title><link rel="stylesheet" href="./entry.css?v=${cssVersion}"><link rel="stylesheet" href="./global.css?v=${globalVersion}"></head><body><div id="app"></div><script type="module" src="./entry.js?v=${entryVersion}"></script></body></html>`)
