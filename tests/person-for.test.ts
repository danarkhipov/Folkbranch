// Reading one person inside a change must not rebuild the whole graph each time.
import { describe, expect, it, vi } from 'vitest'
import { getDb } from '../lib/db'
import { createPerson, getPersonRow, updatePerson } from '../lib/ops/people'
import { personFor } from '../lib/ops/op-defs'
import { editor, owner, reader } from './fixture-family'

describe('personFor', () => {
  it('reads one row inside a transaction, and sees what an earlier step of it wrote', () => {
    const ids = Array.from({ length: 20 }, (_, i) => createPerson(owner, { givenName: `Т${i}`, surname: 'Сквозной', deathDate: '1900' }).id)
    const client = getDb().$client
    const spy = vi.spyOn(client, 'prepare')
    getDb().transaction(() => {
      for (const id of ids) personFor(editor, id)
      updatePerson(owner, ids[0], { birthPlace: 'Тула' })
      expect(personFor(editor, ids[0]).birthPlace).toBe('Тула')
    })
    const wholeTable = spy.mock.calls.filter(([sql]) => /from "persons"\s*$/.test(String(sql)) || /from "persons"(?! where)/.test(String(sql)) && !/where/.test(String(sql)))
    spy.mockRestore()
    expect(wholeTable.length).toBeLessThanOrEqual(2)
  })
  it('still hides a living person from a reader and says not found for a missing one', () => {
    const living = createPerson(owner, { givenName: 'Жив', surname: 'Скрытов' }).id
    expect(() => personFor(reader, living)).toThrow(/not found/)
    expect(() => personFor(editor, 'nope')).toThrow(/not found/)
    expect(personFor(editor, living).id).toBe(getPersonRow(living).id)
  })
})
