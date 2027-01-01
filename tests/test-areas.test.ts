// Every test file belongs to an area of `pnpm test:area`, and every file named as slow exists.
import { existsSync, readdirSync } from 'node:fs'
import { expect, it } from 'vitest'
// @ts-expect-error plain JavaScript, run by Node as it is
import { AREAS } from '../scripts/test-area.mjs'
import { SLOW } from '../vitest.config.mjs'

const files = readdirSync('tests').filter((f) => /\.test\.tsx?$/.test(f))

it('puts every test file in some area', () => {
  const words = Object.values(AREAS as Record<string, string[]>).flat()
  expect(files.filter((f) => !words.some((w) => f.includes(w)))).toEqual([])
})
it('names no slow test that is gone', () => {
  expect(SLOW.filter((f) => !existsSync(f))).toEqual([])
})
