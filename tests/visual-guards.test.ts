// Cheap source scans for the look mistakes of the 1.13 visual audit (24 Dec 2026), so they do not come back unseen.
// Each scan is first checked against a wrong example, so it cannot pass by looking at nothing.
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { globalCss } from '../scripts/global-css.mjs'

const root = path.resolve(__dirname, '..')
const read = (f: string) => fs.readFileSync(path.join(root, f), 'utf8')
const files = (dir: string): string[] => fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((e) => {
  const p = path.join(dir, e.name)
  return e.isDirectory() ? files(p) : /\.tsx$/.test(e.name) ? [p] : []
})

/** Lines of a stylesheet that are outside any block (and so outside any @layer): such a rule beats every Tailwind class. */
export const unlayered = (css: string) => {
  let depth = 0
  return css.split('\n').filter((l) => {
    const top = depth === 0 && !/^\s*@layer\b/.test(l)
    depth += (l.match(/\{/g) ?? []).length - (l.match(/\}/g) ?? []).length
    return top
  })
}
export const sizesPortrait = (lines: string[]) => lines.filter((l) => /^\.portrait\s*\{[^}]*\b(width|height)\s*:/.test(l))

describe('visual guards', () => {
  it('a Portrait with a size class (size-8) is that size: its fill-the-box rule is in a layer', () => {
    expect(sizesPortrait(unlayered('@layer base {\n.a { color: red }\n}\n.portrait { width: 100%; }')).length).toBe(1)
    expect(sizesPortrait(unlayered('@layer components { .portrait { width: 100%; } }')).length).toBe(0)
    expect(sizesPortrait(unlayered(globalCss()))).toEqual([])
  })
  it('no text is hyphenated by the browser (a name came out as "Barba-ra")', () => {
    const found = (src: string) => /\bhyphens-auto\b/.test(src)
    expect(found('<span className="break-words hyphens-auto">')).toBe(true)
    expect(files('components').filter((f) => found(read(f)))).toEqual([])
  })
  it('a link-styled button is not underlined at rest', () => {
    const rest = (src: string) => /case "link":[\s\S]*?return cn\("[^"]*(?<![:\w-])underline(?![\w-])/.test(src)
    expect(rest('case "link":\n return cn("inline-flex underline underline-offset-2", x)')).toBe(true)
    expect(rest(read('components/ui/button.tsx'))).toBe(false)
  })
})
