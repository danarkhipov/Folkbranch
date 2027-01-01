// An import fills a card as far as the card holds, and what does not fit is said, not dropped.
import { beforeAll, describe, expect, it } from 'vitest'
import { FACTS_PER_CARD, SOURCES_PER_CARD } from '../lib/types'
import { agentCreate, agentPatch, personInput } from '../lib/ops/op-defs'
import { getGraph, getPersonRow, updatePerson } from '../lib/ops/people'
import { dispatch } from '../lib/ops/proposals'
import { parseFamilyText, planFamilyText } from '../lib/textformat'
import { loadFamily, owner } from './fixture-family'

beforeAll(loadFamily)
const facts = (n: number) => Array.from({ length: n }, (_, i) => ({ kind: 'Рассказ', date: '', place: '', note: `${i}` }))
const line = (id: string) => `X id: ${id}, resi: Тула, resi2: Орёл`

describe('room on a card', () => {
  it('the limits are those of the card itself', () => {
    const source = { title: 'Дело', ref: '', page: '', url: '' }
    const takes = (v: object) => personInput.safeParse(v).success
    expect([takes({ facts: facts(FACTS_PER_CARD) }), takes({ facts: facts(FACTS_PER_CARD + 1) })]).toEqual([true, false])
    expect([takes({ sources: Array(SOURCES_PER_CARD).fill(source) }), takes({ sources: Array(SOURCES_PER_CARD + 1).fill(source) })]).toEqual([true, false])
  })
  it('a program is held to the same limits, for a new card and for a changed one', () => {
    const takes = (shape: typeof agentPatch | typeof agentCreate, v: object) => shape.safeParse(v).success
    for (const shape of [agentPatch, agentCreate]) expect([takes(shape, { facts: facts(FACTS_PER_CARD) }), takes(shape, { facts: facts(FACTS_PER_CARD + 1) })]).toEqual([true, false])
  })
  it('a new person with more residences than a card holds: said, and nothing is brought in', () => {
    const lived = Array.from({ length: FACTS_PER_CARD + 1 }, (_, i) => `resi${i + 1}: Тула ${i}`).join(', ')
    const plan = planFamilyText(parseFamilyText(`Новый Человек ${lived}`), getGraph(owner))
    expect(plan.errors.map((e) => e.message).join()).toContain(`a card holds ${FACTS_PER_CARD} facts`)
    expect(plan.ops).toEqual([])
  })
  it('a text import adds residences to a card with over 100 facts', async () => {
    const id = getGraph(owner).persons[0].id
    updatePerson(owner, id, { facts: facts(140) })
    await dispatch(owner, 'import_text', { text: line(id) })
    const now = (getPersonRow(id) as unknown as { facts: unknown }).facts
    const list = (typeof now === 'string' ? JSON.parse(now) : now) as { note: string; place: string }[]
    expect(list).toHaveLength(142)
    expect(list.slice(140).map((f) => f.place)).toEqual(['Тула', 'Орёл'])
  })
  it('a full card: the plan says so and brings in nothing', () => {
    const id = getGraph(owner).persons[0].id
    updatePerson(owner, id, { facts: facts(FACTS_PER_CARD - 1) })
    const plan = planFamilyText(parseFamilyText(line(id)), getGraph(owner))
    expect(plan.errors.map((e) => e.message).join()).toContain('no room for 2 more')
    expect(plan.ops).toEqual([])
  })
})
