#!/usr/bin/env node
// Writes public/third-party-notices.txt: the licence texts of everything that ships with the app, gathered from the installed
// packages. Runs before every build, so the Docker image and the bundles carry the notices of what they were built from.
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

/** Not dependencies of the server, yet their code ends up in what the browser gets. */
const ALSO = ['tailwindcss', 'tw-animate-css']
/** The licences kept as text in licenses/, for packages that only name theirs. */
const STANDARD = ['MIT', 'Apache-2.0', 'ISC']
const NOTICE_FILE = /^(licen[cs]e|copying|notice|third[-_]?party)/i

const read = (file) => fs.readFileSync(file, 'utf8')
const json = (file) => JSON.parse(read(file))

/** Where Node would find a package asked for from a folder. */
function find(name, from) {
  for (let dir = from; ; dir = path.dirname(dir)) {
    const at = path.join(dir, path.basename(dir) === 'node_modules' ? '' : 'node_modules', name)
    if (fs.existsSync(path.join(at, 'package.json'))) return fs.realpathSync(at)
    if (dir === path.dirname(dir)) return null
  }
}

const texts = (dir) => fs.readdirSync(dir, { withFileTypes: true })
  .filter((e) => e.isFile() && NOTICE_FILE.test(e.name) && !/\.([cm]?[jt]s|json)$/i.test(e.name))
  .map((e) => read(path.join(dir, e.name)).replace(/\r\n/g, '\n').trim()).sort()

/** Every package the app runs with: its dependencies and theirs, the optional ones this platform installed included. */
export function packages(root) {
  const app = json(path.join(root, 'package.json'))
  const found = new Map()
  const queue = [...Object.keys(app.dependencies), ...ALSO].map((name) => ({ name, from: root, needed: true }))
  while (queue.length) {
    const { name, from, needed } = queue.shift()
    const dir = find(name, from)
    if (!dir) {
      if (needed) throw new Error(`${name} is not installed: run pnpm install before the notices are written`)
      continue
    }
    if (found.has(dir)) continue
    const p = json(path.join(dir, 'package.json'))
    found.set(dir, p)
    for (const n of Object.keys(p.dependencies ?? {})) queue.push({ name: n, from: dir, needed: false })
    for (const n of Object.keys(p.optionalDependencies ?? {})) queue.push({ name: n, from: dir, needed: false })
    for (const n of Object.keys(p.peerDependencies ?? {})) if (!p.peerDependenciesMeta?.[n]?.optional) queue.push({ name: n, from: dir, needed: false })
  }
  return found
}

const person = (p) => (typeof p === 'string' ? p : p?.name) ?? ''
const source = (p) => (typeof p.repository === 'string' ? p.repository : p.repository?.url) ?? p.homepage ?? ''

export function notices(root) {
  // Packages that carry the same text share it: the file stays readable.
  const byText = new Map()
  const bare = []
  const named = new Set()
  const add = (text, line) => byText.set(text, [...(byText.get(text) ?? []), line])
  for (const [dir, p] of packages(root)) {
    const line = `${p.name} ${p.version} (${p.license ?? 'no licence named'})${source(p) ? ` ${source(p)}` : ''}`
    const own = texts(dir)
    // libvips comes with a table of the libraries inside it instead of a licence file.
    if (p.name.startsWith('@img/sharp-libvips-')) own.push(read(path.join(dir, 'README.md')).trim())
    if (own.length) add(own.join('\n\n'), line)
    else {
      // Its licence's standard text is added below; one we hold no text of stops the build rather than ship without it.
      if (!STANDARD.includes(p.license)) throw new Error(`${p.name} ${p.version} carries no licence text, and there is none here for "${p.license}": add it to licenses/`)
      named.add(p.license)
      bare.push(`${line}${person(p.author) ? `, by ${person(p.author)}` : ''}`)
    }
    // Next.js carries other people's packages inside its own.
    const inner = path.join(dir, 'dist', 'compiled')
    if (p.name === 'next' && fs.existsSync(inner)) {
      for (const e of fs.readdirSync(inner, { withFileTypes: true })) {
        const folders = e.name.startsWith('@') ? fs.readdirSync(path.join(inner, e.name)).map((n) => `${e.name}/${n}`) : [e.name]
        for (const f of folders) if (fs.statSync(path.join(inner, f)).isDirectory()) for (const text of texts(path.join(inner, f))) add(text, `${f}, inside next ${p.version}`)
      }
    }
  }
  const rule = '='.repeat(80)
  const block = (title, body) => `${rule}\n${title}\n${rule}\n\n${body}\n`
  const licence = (name) => read(path.join(root, 'licenses', `${name}.txt`)).trim()
  return [
    `Folkbranch is free software under the GNU Affero General Public License, version 3 (the file LICENSE).\nIts source: ${json(path.join(root, 'package.json')).repository.url.replace(/\.git$/, '')}\n\nWhat ships with it that others made is listed here, with the licences it comes under. This file is written by\nscripts/third-party-notices.mjs from the installed packages.\n`,
    block('Data and fonts', [
      'Place names (public/gazetteer): GeoNames, https://www.geonames.org, licensed CC BY 4.0, https://creativecommons.org/licenses/by/4.0/. Reduced and repacked.',
      `Built-in map (public/atlas): ${read(path.join(root, 'public/atlas/LICENSE.txt')).trim()}`,
      'Fonts, among them the two in public/fonts used for printing: Literata (the Literata Project Authors) and Golos Text (the Golos Text Project Authors), SIL Open Font License 1.1, whose text is with the @fontsource-variable packages below.',
    ].join('\n\n')),
    ...[...byText].map(([text, lines]) => block(lines.sort().join('\n'), text)),
    block('Packages that name their licence and carry no text of it (the standard texts follow)', bare.sort().join('\n')),
    ...[...named].sort().map((name) => block(`The standard text of ${name}`, licence(name))),
    block('libvips and some of the libraries inside it are under the GNU LGPL, version 3. It is loaded from its own files, which can be replaced; its source and build scripts: https://github.com/lovell/sharp-libvips', licence('LGPL-3.0')),
    block('GNU General Public License, version 3, which the LGPL builds on', licence('GPL-3.0')),
  ].join('\n')
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const root = process.cwd()
  const out = path.join(root, 'public/third-party-notices.txt')
  fs.writeFileSync(out, notices(root))
  console.log(`Third-party notices written to ${path.relative(root, out)} (${Math.round(fs.statSync(out).size / 1024)} KB).`)
}
