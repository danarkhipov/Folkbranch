// Every write that the UI, REST and MCP can make, described once. A token's writes wait in
// a draft for a person to accept; everyone else's apply at once.
import { eq } from 'drizzle-orm'
import { z } from 'zod'
import { CHART_OPS } from './registry-chart'
import { GENOGRAM_OPS } from './registry-genogram'
import { PEOPLE_OPS } from './registry-people'
import { PAGES_OPS } from './registry-pages'
import { RECORD_OPS } from './registry-records'
import { getDb, schema } from '../db'

import { newId, OpError, rollbackTo, undoPart, type Actor } from './core'

import * as people from './people'

import * as chronicle from './chronicle'

import { archiveLang, say, sayDate, sayRange, tell } from './settings'
import { withoutWidening } from './share'
import { personInput, agentCreate, agentPatch, relationInput, factDetails, type Def, type Loose, def, personFor, isAgent, checkNewPerson, checkPatch, withVersions, REL, isTemp } from './op-defs'
import { lostOnCard, taken } from './takes-away'
import { reconcile } from './merge'
export { LISTS } from './merge'
import { takenByUndo } from './undo-takes'
import { undoOperation } from './undo-operation'
const chronicleVersion = (_actor: unknown, x: { key: string; seen?: number | null }) => {
  const current = chronicle.entryVersion(x.key)
  if (current !== null && x.seen === undefined) throw new OpError(428, 'A version is required: read the entry and pass its updatedAt')
  return { ...x, seen: x.seen === undefined ? null : x.seen }
}
/** An agent's change of a value with versions goes through them. */
const patchOf = (a: Actor, x: Loose) => (isAgent(a) ? withVersions(personFor(a, x.id), x.patch) : x.patch)

/** A chronicle entry's title in the archive's language, or the first one it has. */
const entryTitle = (title: Record<string, string | undefined> | undefined) => (title ? title[archiveLang()] ?? Object.values(title).find(Boolean) ?? '' : '')

export const OPS: Record<string, Def> = {
  chronicle_put: def({
    access: 'chronicle.edit',
    description: 'Create or replace a dated chronicle entry.',
    input: z.object({ key: z.string().max(80).regex(chronicle.KEY), entry: chronicle.entryInput, seen: z.number().nullable().optional() }),
    agentInput: z.object({ key: z.string().describe('Lowercase words joined by hyphens'), seen: z.number().optional().describe('Existing entry updatedAt; required to replace it'), entry: z.record(z.string(), z.unknown()).describe('Entry: from date and title by language; optional to, body, link, namesPeople, lead, people and shape. See chronicle API docs.') }),
    prepare: chronicleVersion,
    takes: (_a, x) => taken('chronicle.delete', chronicle.lostFromEntry(x.key, x.entry)),
    apply: (a, x) => chronicle.putEntry(a, x.key, x.entry, x.seen),
    describe: (x) => ({ text: `${tell('Chronicle')}: ${entryTitle(x.entry?.title) || x.key}`, details: [sayRange(x.entry?.from, x.entry?.to), x.key] }),
  }),
  chronicle_delete: def({
    access: 'chronicle.delete',
    description: 'Delete a chronicle entry.',
    input: z.object({ key: z.string().max(80).regex(chronicle.KEY), seen: z.number().nullable().optional() }),
    prepare: chronicleVersion,
    apply: (a, x) => chronicle.deleteEntry(a, x.key, x.seen),
    describe: (x) => {
      const row = getDb().select({ title: schema.chronicle.title }).from(schema.chronicle).where(eq(schema.chronicle.key, x.key)).get()
      return { text: `${tell('Delete')}: ${tell('Chronicle')} «${(row && entryTitle(JSON.parse(row.title))) || x.key}»` }
    },
  }),
  create_person: def({
    access: 'person.edit',
    description: 'Create a person, optionally linked to someone at once.',
    input: z.object({ person: personInput, relation: relationInput.optional(), notDuplicate: z.boolean().optional() }),
    agentInput: z.object({ person: agentCreate, relation: relationInput.optional(), notDuplicate: z.boolean().optional().describe('Only after the person said this is someone new') }),
    creates: true,
    prepare: checkNewPerson,
    apply: (a, x) => people.createPerson(a, x.person, x.relation),
    describe: (x, c) => ({
      text: `${tell('Add')}: ${[x.person.givenName, x.person.surname].filter(Boolean).join(' ')}`,
      details: [x.person.birthDate && `${tell('Date of birth')}: ${sayDate(x.person.birthDate)}`, x.person.deathDate && `${tell('Date of death')}: ${sayDate(x.person.deathDate)}`, x.relation && `${tell(REL[x.relation.type])} — ${c.name(x.relation.to)}`].filter(Boolean),
    }),
  }),
  update_person: def({
    access: 'person.edit',
    description: 'Change fields of a person. Only the given fields change. Add a fact with add_fact: facts replaces the list.',
    // `seen`: each field as the editor last saw it, so a relative's edit made meanwhile is not lost.
    input: z.object({ id: z.string(), patch: personInput, seen: z.record(z.string(), z.unknown()).optional() }),
    agentInput: z.object({ id: z.string(), patch: agentPatch, seen: z.record(z.string(), z.unknown()).optional() }),
    refs: { id: 'persons' },
    prepare: (a, x) => { checkPatch(a, x.id, x.patch); return x },
    takes: (a, x) => {
      if (isTemp(x.id)) return
      const was = personFor(a, x.id), patch = patchOf(a, x)
      return taken('person.delete_part', lostOnCard(was, { ...was, ...(x.seen ? reconcile(was as never, patch, x.seen) : patch) }, people.factKeys(was.facts)))
    },
    apply: (a, x) => people.updatePerson(a, x.id, patchOf(a, x), x.seen),
    describe: (x, c) => {
      const cur = x.id.startsWith('tmp_') ? null : people.getPersonRow(x.id) as Record<string, unknown>
      return { text: c.name(x.id), details: Object.entries(x.patch).map(([k, v]) => `${tell(people.FIELD[k] ?? k)}: ${Array.isArray(v) ? v.map((i) => i?.kind ?? i).join(', ') : `${cur?.[k] ?? ''} → ${v}`}`) }
    },
  }),
  add_fact: def({
    access: 'person.edit',
    description: 'Add one fact, keeping the others: a move, a job, a service. Its place must be one in list_places with a point, or it stays off the map.',
    input: z.object({
      personId: z.string(),
      fact: z.strictObject({
        ...factDetails,
        kind: z.string().max(80).min(1, 'say what happened: "Occupation", "Move", "Service"'),
        date: z.string().max(60).default(''), place: z.string().max(120).default(''), note: z.string().max(800).default(''), source: z.string().max(300).optional(),
      }),
    }),
    refs: { personId: 'persons' },
    apply: (a, x) => {
      const p = personFor(a, x.personId)
      const fact = { ...x.fact, id: newId() }
      // Appended to the list as it stands, merged as a card edit is, so a fact added meanwhile stays.
      return { ...people.updatePerson(a, x.personId, { facts: [...p.facts, fact] }, { facts: p.facts }), factId: fact.id }
    },
    describe: (x, c) => ({ text: `${c.name(x.personId)}: ${x.fact.kind}`, details: [x.fact.date, x.fact.place, x.fact.note].filter(Boolean) }),
  }),
  ...GENOGRAM_OPS,
  ...PEOPLE_OPS,
  ...PAGES_OPS,
  ...RECORD_OPS,
  undo: def({
    access: 'history.undo',
    settles: true,
    description: 'Roll back a change from the history. A token can undo only its own changes.',
    input: z.object({ historyId: z.string() }),
    takes: (a, x) => takenByUndo(a, x.historyId),
    // The answer says back what is gone, so a model (or a person) knows it.
    apply: (a, x) => undoOperation(a, x.historyId),
    describe: () => ({ text: tell('Undone') }),
  }),
  rollback_to: def({
    access: 'history.rollback',
    settles: true,
    description: 'Roll back the chosen change and every change after it, newest first.',
    input: z.object({ historyId: z.string() }),
    apply: (a, x) => rollbackTo(a, x.historyId, say('Undone')),
    describe: () => ({ text: tell('Undone') }),
  }),
  undo_person: def({
    access: 'history.undo',
    settles: true,
    description: 'Roll back one person\'s part of a change, such as one card of an import.',
    input: z.object({ historyId: z.string(), personId: z.string() }),
    takes: (a, x) => takenByUndo(a, x.historyId),
    apply: (a, x) => withoutWidening(a, () => undoPart(a, x.historyId, x.personId, say('Undone'))),
    describe: () => ({ text: tell('Undone') }),
  }),
  ...CHART_OPS,

}
