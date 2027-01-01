// Writes on people and their relations: bulk edits, links, relations. Split from registry.ts; the same rules apply.
import { eq } from 'drizzle-orm'
import { z } from 'zod'
import { getDb, schema } from '../db'
import { type PlannedOp } from '../textformat'

import { personName } from '../types'
import { OpError } from './core'


import * as people from './people'

import { say, sayDate, tell } from './settings'
import { personInput, agentPatch, factDetails, type Def, def, personFor, isAgent, isTemp, assertLink, assertSpouses, checkPatch, REL, nameOfReal } from './op-defs'
import { addRelationWrite, removeRelationWrite, setParentsWrite, updateRelationWrite } from './relation-write'
import { taken } from './takes-away'

/** The two people a link joins, or none when it is gone. */
function linkEnds(type: 'parent' | 'union', id: string) {
  const db = getDb()
  const r = type === 'parent' ? db.select().from(schema.parentChild).where(eq(schema.parentChild.id, id)).get() : db.select().from(schema.unions).where(eq(schema.unions.id, id)).get()
  return !r ? [] : 'parentId' in r ? [r.parentId, r.childId] : [r.aId, r.bId]
}

export const PEOPLE_OPS: Record<string, Def> = {
  update_people: def({
    access: 'people.edit',
    description: 'Change several people as one change, undone all at once. Use this instead of many update_person calls, and only after the person agreed to the whole list.',
    input: z.object({ changes: z.array(z.object({ id: z.string(), patch: personInput })).min(1).max(200) }),
    agentInput: z.object({ changes: z.array(z.object({ id: z.string(), patch: z.record(z.string(), z.unknown()).describe('Fields as in update_person') })).min(1).max(200) }),
    expand: (a, x) => {
      if (new Set(x.changes.map((c: { id: string }) => c.id)).size !== x.changes.length) throw new OpError(400, 'the same person is listed twice')
      // Every bad entry is reported at once, so a list is fixed in one go rather than one error at a time.
      const bad: string[] = []
      for (const c of x.changes) {
        try {
          agentPatch.parse(c.patch)
          if (!isTemp(c.id)) personFor(a, c.id)
          checkPatch(a, c.id, c.patch)
        } catch (e) {
          bad.push(`${c.id}: ${e instanceof z.ZodError ? e.issues.map((i) => `${i.path.join('.')} ${i.message}`).join('; ') : (e as Error).message}`)
        }
      }
      if (bad.length) throw new OpError(400, `nothing was changed; ${bad.length} of ${x.changes.length} entries are wrong: ${bad.join(' | ')}`)
      return x.changes.map((c: { id: string; patch: unknown }) => ({ op: 'update_person', args: c }) as PlannedOp)
    },
    summary: (x) => `${say('Bulk change')}: ${x.changes.length}`,
    apply: () => { throw new OpError(500, 'update_people is expanded before applying') },
    describe: () => ({ text: '' }),
  }),
  add_fact_to_people: def({
    access: 'people.edit',
    description: 'Add the same fact to several people as one change, undone all at once: one confirmation for the whole list. Use it instead of many add_fact calls, and only after the person agreed to the list. Each person keeps their other facts.',
    input: z.object({
      personIds: z.array(z.string()).min(1).max(200),
      fact: z.strictObject({
        ...factDetails,
        kind: z.string().max(80).min(1, 'say what happened: "Occupation", "Move", "Service"'),
        date: z.string().max(60).default(''), place: z.string().max(120).default(''), note: z.string().max(800).default(''), source: z.string().max(300).optional(),
      }),
    }),
    expand: (a, x) => {
      if (new Set(x.personIds).size !== x.personIds.length) throw new OpError(400, 'the same person is listed twice')
      for (const id of x.personIds) if (!isTemp(id)) personFor(a, id)
      return x.personIds.map((personId: string) => ({ op: 'add_fact', args: { personId, fact: x.fact } }) as PlannedOp)
    },
    summary: (x) => `${say('Add a fact')}: ${x.fact.kind} × ${x.personIds.length}`,
    apply: () => { throw new OpError(500, 'add_fact_to_people is expanded before applying') },
    describe: () => ({ text: '' }),
  }),
  delete_people: def({
    access: 'people.edit',
    settles: true,
    description: 'Delete several people (up to 200) as one change: one confirmation, one history entry, one undo. Each goes with their links, pages and photo tags, as delete_person does.',
    input: z.object({ ids: z.array(z.string()).min(1).max(200) }),
    expand: (a, x) => {
      if (new Set(x.ids).size !== x.ids.length) throw new OpError(400, 'the same person is listed twice')
      const bad = x.ids.filter((id: string) => { try { if (!isTemp(id)) personFor(a, id); return false } catch { return true } })
      if (bad.length) throw new OpError(404, `nothing was deleted; not found: ${bad.join(', ')}`)
      return x.ids.map((id: string) => ({ op: 'delete_person', args: { id } }) as PlannedOp)
    },
    summary: (x) => `${say('Delete person')} × ${x.ids.length}`,
    apply: () => { throw new OpError(500, 'delete_people is expanded before applying') },
    describe: () => ({ text: '' }),
  }),
  link_people: def({
    access: 'people.edit',
    description: 'Make existing people children of one parent, or of a couple, in one change and one undo: son or daughter is chosen by each child\'s sex (a child whose sex is unknown is named in the error, nothing is linked). Use it instead of many add_relation calls.',
    input: z.object({ parentId: z.string(), otherParentId: z.string().nullish(), childIds: z.array(z.string()).min(1).max(100), kind: z.enum(['birth', 'adopted', 'foster', 'step']).optional() }),
    expand: (a, x) => {
      const ops: PlannedOp[] = []
      const bad: string[] = []
      for (const id of x.childIds as string[]) {
        const child = isTemp(id) ? null : personFor(a, id)
        const type = child?.sex === 'M' ? 'son' : child?.sex === 'F' ? 'daughter' : null
        if (!type) { bad.push(`${id}${child ? ` (${personName(child as never)})` : ''}: sex unknown`); continue }
        ops.push({ op: 'add_relation', args: { type, to: x.parentId, other: id, otherParentId: x.otherParentId ?? null, ...(x.kind ? { kind: x.kind } : {}) } } as PlannedOp)
      }
      if (bad.length) throw new OpError(400, `nothing was linked; set the sex first of: ${bad.join('; ')}`)
      return ops
    },
    summary: (x) => `${say('Add a link')} × ${x.childIds.length}`,
    apply: () => { throw new OpError(500, 'link_people is expanded before applying') },
    describe: () => ({ text: '' }),
  }),
  delete_person: def({
    access: 'person.delete',
    settles: true,
    description: 'Delete a person with their relations, pages and photo tags. Can be undone.',
    input: z.object({ id: z.string() }),
    refs: { id: 'persons' },
    apply: (a, x) => people.deletePerson(a, x.id),
    describe: (x, c) => ({ text: `${tell('Delete person')}: ${c.name(x.id)}` }),
  }),
  add_relation: def({
    access: 'relation.edit',
    description: 'Link two existing people: `other` becomes the father, mother, son, daughter or spouse of `to`.',
    input: addRelationWrite.input,
    refs: { to: 'persons', other: 'persons' },
    prepare: (a, x) => {
      if (!isAgent(a) || isTemp(x.to) || isTemp(x.other)) return x
      if (x.to === x.other) throw new OpError(400, x.type === 'spouse' ? 'a person cannot be their own spouse' : x.type === 'father' || x.type === 'mother' ? 'a person cannot be their own parent' : 'a person cannot be their own child')
      const other = personFor(a, x.other)
      personFor(a, x.to)
      if (x.type === 'spouse') {
        if (people.getGraph(a).unions.some((u) => (u.aId === x.to && u.bId === x.other) || (u.aId === x.other && u.bId === x.to))) throw new OpError(409, 'already married, nothing changed: they are already spouses. Use update_relation to change the dates or the state')
        assertSpouses(a, x.to, x.other)
      }
      else assertLink(a, x.type, x.to, { id: x.other, sex: other.sex, birthDate: other.birthDate, name: personName(other) }, x.kind)
      if (x.otherParentId && !isTemp(x.otherParentId)) personFor(a, x.otherParentId)
      return x
    },
    apply: addRelationWrite.apply,
    describe: (x, c) => ({ text: `${c.name(x.other)} — ${tell(REL[x.type])}: ${c.name(x.to)}`, details: [sayDate(x.startDate ?? ''), x.kind && x.kind !== 'birth' && x.kind, x.certainty === 'assumed' && tell('assumption')].filter(Boolean) }),
  }),
  update_relation: def({
    access: 'relation.edit',
    description: 'Change a link: kind, certainty and, for a union, its dates and place. Link ids come from get_person.',
    input: updateRelationWrite.input,
    prepare: updateRelationWrite.prepare,
    apply: updateRelationWrite.apply,
    describe: (x) => ({ text: `${tell('Link_relation')}: ${[x.kind, x.certainty, sayDate(x.startDate ?? ''), sayDate(x.endDate ?? ''), x.endKind, x.place].filter(Boolean).join(', ')}` }),
  }),
  move_relation: def({
    // The person at the old end is no longer linked, so it is asked about as removing that link is.
    access: 'relation.delete',
    description: 'Move one end of an existing link to another person: `end` is parent or child of a parent link, or a or b of a union. Link ids come from get_person. It is one change, so one undo takes it back.',
    input: z.object({ type: z.enum(['parent', 'union']), id: z.string(), end: z.enum(['parent', 'child', 'a', 'b']), to: z.string(), also: z.array(z.string()).max(6).optional() }),
    refs: { to: 'persons' },
    apply: (a, x) => people.moveRelation(a, x.type, x.id, x.end, x.to, x.also),
    describe: (x, c) => ({ text: `${tell('Link_relation')}: ${linkEnds(x.type, x.id).map(nameOfReal).join(' — ')} → ${c.name(x.to)}` }),
  }),
  set_parents: def({
    access: 'relation.edit',
    description: 'Make one or two people the parents of a child, as one change: missing links are added and any other parent link is removed, whatever its kind. [a] makes the child a child of that parent only; [a, b] of both. Links that stay keep their kind. One undo takes it all back. Removing a parent counts as deleting a link.',
    input: setParentsWrite.input,
    refs: { childId: 'persons', parentIds: 'persons' },
    takes: (_a, x) => taken('relation.delete', people.parentChange(x.childId, x.parentIds).drop.map((l) => nameOfReal(l.parentId))),
    apply: setParentsWrite.apply,
    describe: (x, c) => ({ text: `${c.name(x.childId)} ← ${x.parentIds.map((i: string) => c.name(i)).join(', ')}` }),
  }),
  remove_relation: def({
    access: 'relation.delete',
    description: 'Remove a link. Link ids come from get_person.',
    input: removeRelationWrite.input,
    apply: removeRelationWrite.apply,
    describe: (x) => ({ text: `${tell('Remove relation')}: ${linkEnds(x.type, x.id).map(nameOfReal).join(' — ')}` }),
  }),
  remove_parent_links: def({
    access: 'relation.delete',
    description: 'Take a child off several parents at once, as one change. Link ids come from get_person.',
    input: z.object({ ids: z.array(z.string()).min(1) }),
    apply: (a, x) => people.removeParentLinks(a, x.ids),
    describe: (x) => ({ text: `${tell('Remove relation')}: ${x.ids.length}` }),
  }),
}
