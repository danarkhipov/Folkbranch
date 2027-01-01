#!/usr/bin/env node
// The long walk of pages typed in several tabs (tests/support/sim-walk.ts): `pnpm test:tabs [walks] [seed] [folder of another version]`.
// Without a seed it starts from the clock, so every run walks where none has been. Prints the steps of each walk that broke the
// rule and the seed to repeat it with; ends with 1 when one did.
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { bundleApp } from '../tests/support/sim-browser.ts'
import { walk } from '../tests/support/sim-walk.ts'

const root = fileURLToPath(new URL('..', import.meta.url))
const [walks = '1000', seed, folder, most = '5'] = process.argv.slice(2)
const from = seed && Number(seed) ? Number(seed) : Math.floor(Date.now() / 1000) % 1_000_000_000
const code = await bundleApp(path.resolve(folder || root))
const began = Date.now()
let broken = 0, done = 0
for (let s = from; s < from + Number(walks); s++) {
  const failure = await walk(code, s)
  done++
  if (failure) {
    broken++
    console.log(`\nseed ${s}: ${failure.what}${process.env.QUIET ? '' : `\n  ${failure.log.join('\n  ')}`}`)
    if (broken >= Number(most)) break
  }
}
console.log(`\n${done} walks from seed ${from} in ${Math.round((Date.now() - began) / 1000)} s: ${broken ? `${broken} broke the rule` : 'every word was found'}`)
process.exit(broken ? 1 : 0)
