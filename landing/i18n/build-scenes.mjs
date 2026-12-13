// Localize the actual JavaScript used by the new landing's animated scenes.
// Fail closed if an untranslated Cyrillic string is introduced.
import {readFile, mkdir, writeFile} from 'node:fs/promises'
import path from 'node:path'
import {fileURLToPath} from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const site = path.resolve(here, '../site')
const html = await readFile(path.join(site, 'ru/index.html'), 'utf8')
const match = html.match(/src="(\/assets\/family\/app\.[^"]+\.js)"/)
if (!match) throw Error('Cannot identify the current landing scene script')
const js = await readFile(path.join(site, match[1]), 'utf8')
const visible = JSON.parse(await readFile(path.join(here, 'landing-visible.json'), 'utf8'))
const scene = JSON.parse(await readFile(path.join(here, 'landing-scenes.json'), 'utf8'))
const catalog = {...visible, ...scene}

for (const lang of process.argv.slice(2)) {
  const ca = lang === 'ca' ? JSON.parse(await readFile(path.join(here,'ca.json'),'utf8')) : null
  const missing = new Set()
  const localized = js.replace(/"(?:\\.|[^"\\])*"/g, token => {
    let value
    try { value = JSON.parse(token) } catch { return token }
    if (!/[А-Яа-яЁё]/u.test(value)) return token
    const translation = ca ? ca[value] : catalog[value]?.[lang]
    if (!translation) { missing.add(value); return token }
    return JSON.stringify(translation)
  })
  if (missing.size) throw Error(`${lang}: untranslated scene strings: ${[...missing].join(', ')}`)
  const dir = path.join(here, 'build', lang)
  await mkdir(dir, {recursive:true})
  await writeFile(path.join(dir, 'scenes.js'), localized)
  console.log(`${lang}: localized scene script built`)
}
