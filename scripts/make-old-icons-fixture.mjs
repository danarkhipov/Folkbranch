// Writes tests/fixtures/old-icons/<tag>.json for every released tag: the page icons that version could offer (the picker's
// list in components/person-pages.tsx), show for a page with none, and write itself (the demo family's pages).
// Usage: node scripts/make-old-icons-fixture.mjs [tag ...]   (default: every tag)
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const git = (...args) => execFileSync('git', args, { cwd: root, maxBuffer: 1e8, stdio: ['ignore', 'pipe', 'ignore'] }).toString()
const tags = process.argv.length > 2 ? process.argv.slice(2) : git('tag').split('\n').filter((t) => /^v\d/.test(t))
const out = path.join(root, 'tests/fixtures/old-icons')
fs.mkdirSync(out, { recursive: true })
for (const tag of tags) {
  if (!/^v[0-9]+\.[0-9]+\.[0-9]+$/.test(tag)) throw new Error('Expected a release tag')
  // The page list lived in person-panel.tsx until it was split out into person-pages.tsx.
  const picker = ['person-pages', 'person-panel'].map((f) => { try { return git('show', `${tag}:components/${f}.tsx`) } catch { return '' } }).find((c) => /const ICONS = /.test(c)) ?? ''
  const list = picker.match(/const ICONS = (\[[^\n]*\])/)
  const shown = picker.match(/\{p\.icon \|\| '([^']*)'\}/)
  const demo = new Set()
  for (const f of git('ls-tree', '-r', '--name-only', tag, 'lib').split('\n').filter((f) => /\/demo[^/]*\.ts$/.test(f)))
    for (const m of git('show', `${tag}:${f}`).matchAll(/\bicon:\s*'([^']*)'/g)) demo.add(m[1])
  const data = { tag, picker: list ? JSON.parse(list[1].replaceAll("'", '"')) : [], shownWhenEmpty: shown ? shown[1] : '', demo: [...demo] }
  fs.writeFileSync(path.join(out, `${tag}.json`), JSON.stringify(data, null, 1) + '\n')
  console.log(tag, data.picker.length, data.demo.length)
}
