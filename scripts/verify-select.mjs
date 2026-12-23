// Which browser checks a change calls for: the files changed since a ref, through scripts/verify-map.json. Used by
// `pnpm verify --since <ref>` and its test (tests/stand-lib.test.ts).
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { root } from './stand-lib.mjs'

/** The files changed since a ref: committed, staged, unstaged and new. */
export function changedSince(ref) {
  const git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8' }).split('\n').filter(Boolean)
  try { git('rev-parse', '--verify', `${ref}^{commit}`) } catch { throw new Error(`--since ${ref}: not a commit`) }
  return [...new Set([...git('diff', '--name-only', ref), ...git('ls-files', '--others', '--exclude-standard')])]
}
export const glob = (g) => new RegExp('^' + g.split('**').map((p) => p.split('*').map((s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('[^/]*')).join('.*') + '$')
const matches = (file, globs) => globs.some((g) => glob(g).test(file))

/** The browser checks a list of changed files calls for, by scripts/verify-map.json. */
export function checksFor(files, CHECKS) {
  const map = JSON.parse(readFileSync(path.join(root, 'scripts/verify-map.json'), 'utf8'))
  const unknown = [...new Set([...map.fallback, ...map.map.flatMap((m) => m.checks)])].filter((n) => !CHECKS.some((c) => c.base === n))
  if (unknown.length) throw new Error(`scripts/verify-map.json names checks that do not exist: ${unknown.join(', ')}`)
  const names = new Set(), why = []
  for (const f of files) {
    if (matches(f, map.ignore)) continue
    if (matches(f, map.all)) { why.push(`${f} → every check`); return { all: true, why } }
    const own = CHECKS.find((c) => c.file === f)
    if (own) { names.add(own.base); continue }
    const hits = map.map.filter((m) => matches(f, m.paths)).flatMap((m) => m.checks)
    if (!hits.length && !/^(app|components|lib|locales|public)\//.test(f)) continue
    for (const n of hits.length ? hits : map.fallback) names.add(n)
    why.push(`${f} → ${hits.length ? hits.join(', ') : `fallback (${map.fallback.join(', ')})`}`)
  }
  return { all: false, names: [...names], why }
}

