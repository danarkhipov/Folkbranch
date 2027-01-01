// The search for possible duplicates on a large family: it finishes quickly and the server keeps answering meanwhile.
// Invented people only.
import { expect, it } from 'vitest'
import { duplicateCandidates } from '../lib/ops/merge-people'
import { getDb, schema } from '../lib/db'

it('8,000 cards under a few surnames: near-linear, with turns for others', { timeout: 60_000 }, async () => {
  const db = getDb()
  const given = ['Ada', 'Bela', 'Cyril', 'Dora', 'Egon', 'Frida', 'Gustav', 'Hilda']
  db.transaction(() => {
    for (let i = 0; i < 8000; i++) {
      const born = i % 10 ? 1700 + ((i * 37) % 300) : null
      db.insert(schema.persons).values({ id: `p${i}`, givenName: given[i % given.length], surname: ['Alder', 'Birch', 'Cedar'][i % 3], birthDate: born ? String(born) : '', birthYear: born, updatedAt: 1 } as never).run()
    }
  })
  let turns = 0
  const beat = setInterval(() => turns++, 1)
  const started = performance.now()
  const found = await duplicateCandidates({ userId: 'o', name: 'Owner', role: 'owner', personId: null })
  clearInterval(beat)
  expect(found.length).toBe(100)
  expect(turns).toBeGreaterThan(5)
  expect(performance.now() - started).toBeLessThan(20_000)
})
