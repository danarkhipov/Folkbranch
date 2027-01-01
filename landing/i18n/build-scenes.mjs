// Localize the actual JavaScript used by the new landing's animated scenes.
// Fail closed if an untranslated Cyrillic string is introduced.
import {readFile, mkdir, writeFile} from 'node:fs/promises'
import {transform} from 'esbuild'
import path from 'node:path'
import {fileURLToPath} from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const source = await readFile(path.join(here, 'scenes.js'), 'utf8')
const js = (await transform(source, {minify:true, target:'es2022', charset:'ascii'})).code.trim()
await mkdir(path.join(here, 'build/ru'), {recursive:true})
await writeFile(path.join(here, 'build/ru/scenes.js'), js)
const visible = JSON.parse(await readFile(path.join(here, 'landing-visible.json'), 'utf8'))
const scene = JSON.parse(await readFile(path.join(here, 'landing-scenes.json'), 'utf8'))
const catalog = {...visible, ...scene}

for (const lang of process.argv.slice(2)) {
  const ca = lang === 'ca' ? JSON.parse(await readFile(path.join(here,'ca.json'),'utf8')) : null
  const missing = new Set()
  const localized = js.replace(/"(?:\\.|[^"\\])*"/g, token => {
    let value
    // esbuild escapes Latin-1 punctuation as JS hex escapes, which JSON does not accept.
    try { value = JSON.parse(token.replace(/\\x([a-f0-9]{2})/gi, '\\u00$1')) } catch { return token }
    if (!/[А-Яа-яЁё]/u.test(value)) return token
    const translation = ca ? ca[value] : catalog[value]?.[lang]
    if (!translation) { missing.add(value); return token }
    return JSON.stringify(translation)
  })
  if (missing.size) throw Error(`${lang}: untranslated scene strings: ${[...missing].join(', ')}`)
  if (/[А-Яа-яЁё]|\\u04[0-9a-f]{2}/i.test(localized)) throw Error(`${lang}: Cyrillic left in scene code`)
  const dir = path.join(here, 'build', lang)
  await mkdir(dir, {recursive:true})
  await writeFile(path.join(dir, 'scenes.js'), localized)
  console.log(`${lang}: localized scene script built`)
}
