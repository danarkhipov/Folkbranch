// Writes tests/fixtures/old-icons/<tag>.json for every released tag: the page icons that version could offer (the picker's
// list in components/person-pages.tsx), show for a page with none, and write itself (the demo family's pages).
// Usage: node scripts/make-old-icons-fixture.mjs [tag ...]   (default: every tag)
import { execSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..')
const sh = (c) => execSync(c, { cwd: root, maxBuffer: 1e8, stdio: ['ignore', 'pipe', 'ignore'] }).toString()
const tags = process.argv.length > 2 ? process.argv.slice(2) : sh('git tag').split('\n').filter((t) => /^v\d/.test(t))
const out = path.join(root, 'tests/fixtures/old-icons')
fs.mkdirSync(out, { recursive: true })
for (const tag of tags) {
  // The page list lived in person-panel.tsx until it was split out into person-pages.tsx.
  const picker = ['person-pages', 'person-panel'].map((f) => { try { return sh(`git show ${tag}:components/${f}.tsx`) } catch { return '' } }).find((c) => /const ICONS = /.test(c)) ?? ''
  const list = picker.match(/const ICONS = (\[[^\n]*\])/)
  const shown = picker.match(/\{p\.icon \|\| '([^']*)'\}/)
  const demo = new Set()
  for (const f of sh(`git ls-tree -r --name-only ${tag} lib`).split('\n').filter((f) => /\/demo[^/]*\.ts$/.test(f)))
    for (const m of sh(`git show ${tag}:${f}`).matchAll(/\bicon:\s*'([^']*)'/g)) demo.add(m[1])
  const data = { tag, picker: list ? eval(list[1]) : [], shownWhenEmpty: shown ? shown[1] : '', demo: [...demo] }
  fs.writeFileSync(path.join(out, `${tag}.json`), JSON.stringify(data, null, 1) + '\n')
  console.log(tag, data.picker.length, data.demo.length)
}
