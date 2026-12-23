import { expect, it } from 'vitest'
import { wordDiff } from '../lib/history-diff'

it('preserves unchanged words between edits, punctuation and whitespace in both readings', () => {
  const before = 'Анна жила в Туле.\nС 1920 года.', after = 'Анна жила в Омске.\nС 1921 года.'
  const parts = wordDiff(before, after)
  expect(parts.filter((p) => p.kind === 'del').map((p) => p.text)).toEqual(['Туле', '1920'])
  expect(parts.filter((p) => p.kind !== 'ins').map((p) => p.text).join('')).toBe(before)
  expect(parts.filter((p) => p.kind !== 'del').map((p) => p.text).join('')).toBe(after)
})

it('keeps both sides of a large replacement without matching every pair of words', () => {
  const before = 'слово '.repeat(1200).trim(), after = 'другое '.repeat(1200).trim()
  expect(wordDiff(before, after)).toEqual([{ kind: 'del', text: before }, { kind: 'ins', text: after }])
})
