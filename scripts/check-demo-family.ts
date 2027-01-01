// Run as
//   node --disable-warning=ExperimentalWarning --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --import ./scripts/ts-register.mjs scripts/check-demo-family.ts [--file=path]
// Loads DEMO_FAMILY from lib/demo-data/demo-family.ts (or --file), prints the problems grouped by rule, and exits 1 on any error.
// Exit 2 when the file is missing. Imports only the checker and the types, never lib/demo.ts (the whole app).
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { checkFamily, summarize } from '../tests/support/demo-family-check'
import type { Problem } from '../tests/support/demo-family-check/model'
import type { DemoFamilyData } from '../lib/demo-data/demo-family-types'

const flag = process.argv.find((arg) => arg.startsWith('--file='))
const file = flag ? flag.slice('--file='.length) : 'lib/demo-data/demo-family.ts'

async function main(): Promise<void> {
  const path = resolve(file)
  if (!existsSync(path)) {
    console.error(`${file} does not exist yet: the demo family has not been written. Nothing was checked.`)
    process.exitCode = 2
    return
  }
  const mod = (await import(path)) as { DEMO_FAMILY?: DemoFamilyData }
  if (!mod.DEMO_FAMILY) {
    console.error(`${file} exports no DEMO_FAMILY.`)
    process.exitCode = 2
    return
  }
  const problems = checkFamily(mod.DEMO_FAMILY)
  const groups = new Map<string, Problem[]>()
  for (const problem of problems) groups.set(problem.rule, [...(groups.get(problem.rule) ?? []), problem])
  for (const [rule, items] of groups) {
    console.log(`${rule} (${items.length})`)
    for (const p of items) console.log(`  ${p.severity}${p.lang ? ` [${p.lang}]` : ''} ${p.keys.join(', ')}: ${p.message}`)
  }
  const summary = summarize(problems)
  console.log(`${problems.length} problems: ${summary.errors} errors, ${summary.warnings} warnings`)
  if (summary.errors > 0) process.exitCode = 1
}

void main()
