// What the screens take from the kit instead of writing it again (docs/UI-KIT.md): a window's and a popover's width, the
// line that says what went wrong, the paper colour, and what only needs words. Each was spread over many files.
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]))
const screens = walk('components').filter((f) => f.endsWith('.tsx') && !f.startsWith('components/ui/') && !f.startsWith('components/dev/'))
const found = (pattern: RegExp) => screens.flatMap((f) => (readFileSync(f, 'utf8').match(new RegExp(pattern, 'g')) ?? []).map((m) => `${f}: ${m.slice(0, 80)}`))

describe('the shared parts', () => {
  it('a window takes its width from the sizes of the kit', () => {
    // The list of pages on a phone is a sheet at the foot of the screen, with a shape of its own.
    expect(found(/<DialogContent[^>]*className="[^"]*(?<![\w-])max-w-(?!none\b)[^"]*"/).filter((m) => !m.startsWith('components/person-page-list.tsx'))).toEqual([])
  })
  it('a popover takes its width from the sizes of the kit', () => {
    expect(found(/<PopoverContent[^>]*className="[^"]*(?<![\w-])w-(32|48|52|56|60|64|72|80|96)\b[^"]*"/)).toEqual([])
  })
  it('what went wrong is said by the kit\'s Notice', () => {
    expect(found(/<p role="alert" className="text-(xs|sm) text-destructive/)).toEqual([])
  })
  it('the paper colour is the token', () => {
    expect(found(/(bg|!bg)-\[#fffdf8\]/)).toEqual([])
  })
})
