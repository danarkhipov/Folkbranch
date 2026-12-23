import { expect, it } from 'vitest'
import { inversions } from '../lib/graph/order'
import { binary } from '../lib/graph/crossings-wasm'

it('loads the Rust counter and counts only strict crossings, including ties and fractional midpoints', () => {
  expect(WebAssembly.validate(Buffer.from(binary, 'base64'))).toBe(true)
  const pairs = Array.from({ length: 257 }, (_, i): [number, number] => [(i * 19 % 41) / 2, i * 31 % 83])
  let expected = 0
  for (const [x, y] of pairs) for (const [a, b] of pairs) if (x < a && y > b) expected++
  expect(inversions(pairs)).toBe(expected)
})

it('counts a reversed row at the WebAssembly capacity and one larger without truncating', () => {
  for (const n of [16384, 16385]) {
    expect(inversions(Array.from({ length: n }, (_, i) => [i, n - i]))).toBe(n * (n - 1) / 2)
  }
})

it('preserves crossings for fractional, negative and out-of-range lower coordinates', () => {
  for (const offset of [-100, 0, 2 ** 32]) {
    const pairs = Array.from({ length: 80 }, (_, i): [number, number] => [i, offset + (80 - i) / 2])
    expect(inversions(pairs)).toBe(80 * 79 / 2)
  }
})
