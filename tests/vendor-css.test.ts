// The page editor's stylesheet must not slow the chart: see scripts/postcss-no-blanket-has.cjs.
import fs from 'node:fs'
import path from 'node:path'
import postcss, { type Rule } from 'postcss'
import { expect, it } from 'vitest'
import strip from '../scripts/postcss-no-blanket-has.cjs'
import { globalCss } from '../scripts/global-css.mjs'

/** "Whatever is inside an element that contains X": the browser cannot tell whom it concerns, so it asks everyone. */
const BLANKET = /:has\([^()]*\)\s*(?:>\s*)?(?:\*|:first-child|:last-child)/
const blanket = (css: string, plugins: postcss.AcceptedPlugin[] = []) => {
  const out: string[] = []
  postcss(plugins).process(css, { from: undefined }).root.walkRules((r: Rule) => { for (const s of r.selectors) if (BLANKET.test(s)) out.push(s) })
  return out
}

it('no rule of "anything inside what contains X" is left in the styles', () => {
  const css = ['mantine', 'core', 'react'].map((p) => path.join('node_modules/@blocknote', p, 'dist/style.css')).filter((f) => fs.existsSync(f)).map((f) => fs.readFileSync(f, 'utf8')).join('\n')
  expect(blanket(css).length).toBeGreaterThan(0)
  expect(blanket(css, [strip])).toEqual([])
  expect(blanket(globalCss())).toEqual([])
})
