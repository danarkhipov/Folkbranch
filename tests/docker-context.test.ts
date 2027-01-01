// The image is built from what .dockerignore lets through, and `next build` checks the types of every .ts file there.
// A script that imports a file left out builds everywhere but in Docker, so the two are held together here.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, normalize } from 'node:path'
import { describe, expect, it } from 'vitest'

const rules = readFileSync('.dockerignore', 'utf8').split('\n').map((line) => line.trim()).filter((line) => line && !line.startsWith('#'))
const matches = (rule: string, path: string) => {
  const pattern = rule.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*')
  return new RegExp(`^${pattern}(/|$)`).test(path)
}
/** Docker's own order: the last rule that matches decides. */
const leftOut = (path: string) => rules.reduce((out, rule) => (rule.startsWith('!') ? (matches(rule.slice(1), path) ? false : out) : matches(rule, path) || out), false)

const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : /\.tsx?$/.test(e.name) ? [join(dir, e.name)] : []))
const resolved = (path: string) => [path, `${path}.ts`, `${path}.tsx`, join(path, 'index.ts')].find((p) => existsSync(p) && statSync(p).isFile())

/** The files `file` imports by a path, relative or from the root (`@/`). */
function imports(file: string) {
  const source = readFileSync(file, 'utf8')
  return [...source.matchAll(/(?:from\s+|import\s*\(\s*|import\s+)['"]((?:\.{1,2}|@)\/[^'"]+)['"]/g)]
    .map(([, spec]) => resolved(spec.startsWith('@/') ? spec.slice(2) : normalize(join(dirname(file), spec))))
    .filter((path): path is string => !!path && /\.tsx?$/.test(path))
}

describe('the image is built from files that find each other', () => {
  it('no file in the image imports one left out of it', () => {
    const inImage = ['app', 'components', 'lib', 'scripts', 'tests'].flatMap(files).filter((path) => !leftOut(path))
    const broken = inImage.flatMap((file) => imports(file).filter(leftOut).map((path) => `${file} -> ${path}`))
    expect(broken).toEqual([])
  })
})

describe('building the image', () => {
  it('sends Next.js no telemetry: it is off before the build runs', () => {
    const build = readFileSync('Dockerfile', 'utf8').split(/^FROM /m)[1]
    expect(build.slice(0, build.indexOf('RUN pnpm build'))).toMatch(/^ENV NEXT_TELEMETRY_DISABLED=1$/m)
  })
})
