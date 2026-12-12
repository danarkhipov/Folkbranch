// Module hooks for running a released version's TypeScript (extracted by make-archive-fixture.mjs) with the current
// toolchain: extensionless imports and `@/` resolve inside TAG_DIR, and .ts/.tsx are transpiled with TypeScript, which also
// handles syntax Node's own type stripping refuses (parameter properties, enums).
import { existsSync, readFileSync, statSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import path from 'node:path'
import { createRequire } from 'node:module'

const here = path.dirname(fileURLToPath(import.meta.url))
const ts = createRequire(path.join(here, '..', 'package.json'))('typescript')
const root = process.env.TAG_DIR
const EXT = ['.ts', '.tsx', '/index.ts', '/index.tsx']
const find = (base) => {
  if (existsSync(base) && statSync(base).isFile()) return base
  for (const e of EXT) if (existsSync(base + e) && statSync(base + e).isFile()) return base + e
  return null
}

export async function resolve(specifier, context, next) {
  let base = null
  if (specifier.startsWith('@/')) base = path.join(root, specifier.slice(2))
  else if ((specifier.startsWith('./') || specifier.startsWith('../')) && context.parentURL?.startsWith('file:')) base = path.resolve(path.dirname(fileURLToPath(context.parentURL)), specifier)
  const hit = base && find(base)
  if (hit && hit.endsWith('.json')) return { url: pathToFileURL(hit).href, importAttributes: { type: 'json' }, shortCircuit: true }
  if (hit) return { url: pathToFileURL(hit).href, shortCircuit: true }
  return next(specifier, context)
}

export async function load(url, context, next) {
  if (/\.tsx?$/.test(url) && url.startsWith('file:')) {
    const source = readFileSync(fileURLToPath(url), 'utf8')
    const out = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, verbatimModuleSyntax: false, esModuleInterop: true }, fileName: fileURLToPath(url) })
    return { format: 'module', source: out.outputText, shortCircuit: true }
  }
  return next(url, context)
}
