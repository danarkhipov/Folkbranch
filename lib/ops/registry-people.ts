// Writes on people and their relations: bulk edits, links, relations. Split from registry.ts; the same rules apply.
import { eq } from 'drizzle-orm'
import { z } from 'zod'
import { getDb, schema } from '../db'
import { type PlannedOp } from '../textformat'

import { personName, type Certainty, type ParentKind, type UnionEnd, type UnionKind } from '../types'
import { OpError } from './core'


import * as people from './people'

import { say, sayDate, tell } from './settings'
import { certainty, personInput, relationType, agentPatch, factDetails, type Def, def, personFor, isAgent, isTemp, assertLink, assertSpouses, checkPatch, REL, nameOfReal } from './op-defs'
export const PEOPLE_OPS: Record<string, Def> = {
  update_people: def({
    risk: 'danger',
    description: 'Change several people as one change, undone all at once. Use this instead of many update_person calls, and only after the person agreed to the whole list.',
    input: z.object({ changes: z.array(z.object({ id: z.string(), patch: personInput })).min(1).max(200) }),
    agentInput: z.object({ changes: z.array(z.object({ id: z.string(), patch: z.record(z.string(), z.unknown()).describe('Fields as in update_person') })).min(1).max(200) }),
    bulk: true,
    trustable: true,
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
    risk: 'danger',
    description: 'Add the same fact to several people as one change, undone all at once: one confirmation for the whole list. Use it instead of many add_fact calls, and only after the person agreed to the list. Each person keeps their other facts.',
    input: z.object({
      personIds: z.array(z.string()).min(1).max(200),
      fact: z.strictObject({
        ...factDetails,
        kind: z.string().max(80).min(1, 'say what happened: "Occupation", "Move", "Service"'),
        date: z.string().max(60).default(''), place: z.string().max(120).default(''), note: z.string().max(800).default(''), source: z.string().max(300).optional(),
      }),
    }),
    bulk: true,
    trustable: true,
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
    risk: 'danger',
    description: 'Delete several people (up to 200) as one change: one confirmation, one history entry, one undo. Each goes with their links, pages and photo tags, as delete_person does.',
    input: z.object({ ids: z.array(z.string()).min(1).max(200) }),
    bulk: true,
    trustable: true,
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
    risk: 'danger',
    description: 'Make existing people children of one parent, or of a couple, in one change and one undo: son or daughter is chosen by each child\'s sex (a child whose sex is unknown is named in the error, nothing is linked). Use it instead of many add_relation calls.',
    input: z.object({ parentId: z.string(), otherParentId: z.string().nullish(), childIds: z.array(z.string()).min(1).max(100), kind: z.enum(['birth', 'adopted', 'foster', 'step']).optional() }),
    bulk: true,
    trustable: true,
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
    risk: 'danger',
    description: 'Delete a person with their relations, pages and photo tags. Can be undone.',
    input: z.object({ id: z.string() }),
    refs: { id: 'persons' },
    apply: (a, x) => people.deletePerson(a, x.id),
    describe: (x, c) => ({ text: `${tell('Delete person')}: ${c.name(x.id)}` }),
  }),
  add_relation: def({
    risk: 'write',
    description: 'Link two existing people: `other` becomes the father, mother, son, daughter or spouse of `to`.',
    input: z.object({
      type: relationType, to: z.string(), other: z.string(), otherParentId: z.string().nullish(),
      kind: z.enum(['birth', 'adopted', 'foster', 'step']).optional(), certainty: certainty.optional(),
      unionKind: z.enum(['marriage', 'civil']).optional(), startDate: z.string().optional(), endDate: z.string().optional(), endKind: z.enum(['divorced', 'separated', 'widowed']).optional(),
    }),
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
    apply: (a, x) => people.linkPeople(a, x.type, x.to, x.other, x.otherParentId, { kind: x.kind as ParentKind, certainty: x.certainty as Certainty, unionKind: x.unionKind as UnionKind, startDate: x.startDate, endDate: x.endDate, endKind: x.endKind as UnionEnd | undefined }),
    describe: (x, c) => ({ text: `${c.name(x.other)} — ${tell(REL[x.type])}: ${c.name(x.to)}`, details: [sayDate(x.startDate ?? ''), x.kind && x.kind !== 'birth' && x.kind, x.certainty === 'assumed' && tell('assumption')].filter(Boolean) }),
  }),
  update_relation: def({
    risk: 'write',
    description: 'Change a link: kind, certainty and, for a union, its dates and place. Link ids come from get_person.',
    input: z.object({ type: z.enum(['parent', 'union']), id: z.string(), kind: z.string().optional(), certainty: certainty.optional(), startDate: z.string().max(60).optional(), endDate: z.string().max(60).optional(), endKind: z.enum(['', 'divorced', 'separated', 'widowed']).optional(), place: z.string().max(120).optional() }),
    prepare: (_a, x) => {
      const { type, id, ...patch } = x
      if (!Object.keys(patch).length) throw new OpError(400, 'nothing to change')
      const table = type === 'parent' ? schema.parentChild : schema.unions
      if (!getDb().select({ id: table.id }).from(table).where(eq(table.id, id)).get()) throw new OpError(404, `link ${id} not found`)
      if (x.kind && !(type === 'parent' ? ['birth', 'adopted', 'foster', 'step'] : ['marriage', 'civil']).includes(x.kind)) throw new OpError(400, `${x.kind} is not a kind of ${type} link`)
      if (type === 'parent' && (x.startDate !== undefined || x.endDate !== undefined || x.endKind !== undefined || x.place !== undefined)) throw new OpError(400, 'dates and place belong to a union, not a parent link')
      return x
    },
    apply: (a, { type, id, ...patch }) => people.updateRelation(a, type, id, patch),
    describe: (x) => ({ text: `${tell('Link_relation')}: ${[x.kind, x.certainty, sayDate(x.startDate ?? ''), sayDate(x.endDate ?? ''), x.endKind, x.place].filter(Boolean).join(', ')}` }),
  }),
  move_relation: def({
    risk: 'write',
    description: 'Move one end of an existing link to another person: `end` is parent or child of a parent link, or a or b of a union. Link ids come from get_person. It is one change, so one undo takes it back.',
    input: z.object({ type: z.enum(['parent', 'union']), id: z.string(), end: z.enum(['parent', 'child', 'a', 'b']), to: z.string(), also: z.array(z.string()).max(6).optional() }),
    refs: { to: 'persons' },
    apply: (a, x) => people.moveRelation(a, x.type, x.id, x.end, x.to, x.also),
    describe: (x, c) => ({ text: `${tell('Link_relation')}: → ${c.name(x.to)}` }),
  }),
  set_parents: def({
    risk: 'write',
    description: 'Make one or two people the parents of a child, as one change: missing links are added and any other parent link is removed, whatever its kind. [a] makes the child a child of that parent only; [a, b] of both. Links that stay keep their kind. One undo takes it all back.',
    input: z.object({ childId: z.string(), parentIds: z.array(z.string()).min(1).max(2) }),
    refs: { childId: 'persons', parentIds: 'persons' },
    apply: (a, x) => people.setParents(a, x.childId, x.parentIds),
    describe: (x, c) => ({ text: `${c.name(x.childId)} ← ${x.parentIds.map((i: string) => c.name(i)).join(', ')}` }),
  }),
  remove_relation: def({
    risk: 'danger',
    description: 'Remove a link. Link ids come from get_person.',
    input: z.object({ type: z.enum(['parent', 'union']), id: z.string() }),
    apply: (a, x) => people.removeRelation(a, x.type, x.id),
    describe: (x) => {
      const db = getDb()
      const r = x.type === 'parent' ? db.select().from(schema.parentChild).where(eq(schema.parentChild.id, x.id)).get() : db.select().from(schema.unions).where(eq(schema.unions.id, x.id)).get()
      const ids = !r ? [] : 'parentId' in r ? [r.parentId, r.childId] : [r.aId, r.bId]
      return { text: `${tell('Remove relation')}: ${ids.map(nameOfReal).join(' — ')}` }
    },
  }),
  remove_parent_links: def({
    risk: 'danger',
    description: 'Take a child off several parents at once, as one change. Link ids come from get_person.',
    input: z.object({ ids: z.array(z.string()).min(1) }),
    apply: (a, x) => people.removeParentLinks(a, x.ids),
    describe: (x) => ({ text: `${tell('Remove relation')}: ${x.ids.length}` }),
  }),
}
