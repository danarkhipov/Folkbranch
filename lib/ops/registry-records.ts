// Writes on versions, sources and imports. Split from registry.ts; the same rules apply.
import { eq } from 'drizzle-orm'
import { z } from 'zod'
import { getDb, schema } from '../db'
import { parseFamilyText, planFamilyText } from '../textformat'
import * as claims from '../claims'

import { may } from '../access/policy'
import { newId, OpError } from './core'
import { importGedcom } from './gedcom'
import { caseFiles, importCase } from './kinship-case'

import * as people from './people'
import { assertAgentKeepsVisibility } from './privacy'

import { tell } from './settings'
import { claimField, sourceInput, type Def, def, personFor, isAgent, isTemp, assertPlanSound, assertVersion } from './op-defs'

function checkRepository(id?: string) {
  if (id && !isTemp(id) && !getDb().select({ id: schema.repositories.id }).from(schema.repositories).where(eq(schema.repositories.id, id)).get()) throw new OpError(404, `archive ${id} not found (list_archives)`)
}

// A missing reliability must keep the original, even when adding a source would default it to copy.
const sourcePatch = sourceInput.extend({ reliability: sourceInput.shape.reliability.removeDefault() }).partial().strict()

export const RECORD_OPS: Record<string, Def> = {
  add_version: def({
    access: 'person.edit',
    description: 'Record a value found in a source for a person (a birth or death date or place, a name). Keeps what was there: the first value of an empty field becomes the main one, otherwise a person chooses. Prefer it to update_person. Give `source`, or reuse one with `sourceId` from get_person. Returns claimId.',
    input: z.object({
      personId: z.string(),
      field: claimField,
      value: z.string().min(1).max(120),
      sourceId: z.string().max(40).optional(),
      source: sourceInput.optional().describe('A new source for this person'),
    }),
    refs: { personId: 'persons' },
    // A death for a living person would show their card to readers, so an agent is refused before anything is queued.
    prepare: (a, x) => { if (x.field === 'deathDate' || x.field === 'deathPlace') assertAgentKeepsVisibility(a, personFor(a, x.personId), { [x.field]: x.value }); return x },
    apply: (a, x) => {
      const p = personFor(a, x.personId)
      const source = x.source ? { ...x.source, id: newId(), ref: x.source.ref ?? '', page: x.source.page ?? '', url: x.source.url ?? '' } : null
      const sources = source ? [...p.sources, source] : p.sources
      if (x.sourceId && !sources.some((s) => s.id === x.sourceId)) throw new OpError(404, `source ${x.sourceId} not found on this person`)
      const patch = claims.addVersion({ ...p, sources }, x.field, x.value, source?.id ?? x.sourceId ?? null)
      // The version just recorded is the newest one with this field and value (the card's own current value may also appear as a version).
      const claimId = (patch.claims as { id: string; field: string; value: string }[] | undefined)?.findLast((c) => c.field === x.field && c.value === x.value)?.id
      // The id of the version just recorded, to choose or reject it later.
      return { ...people.updatePerson(a, x.personId, { sources, ...patch }), ...(claimId ? { claimId } : {}) }
    },
    describe: (x, c) => ({ text: `${c.name(x.personId)}: ${x.field} = ${x.value}`, details: [x.source?.title].filter(Boolean) }),
  }),
  add_source: def({
    access: 'person.edit',
    description: 'Add a source to a person: an archive, a book or who told it. The answer has its sourceId, for add_version.',
    input: z.object({ personId: z.string() }).extend(sourceInput.shape),
    refs: { personId: 'persons' },
    prepare: (_a, x) => {
      checkRepository(x.repositoryId)
      return x
    },
    apply: (a, { personId, ...s }) => {
      const p = personFor(a, personId)
      const source = { ...s, id: newId(), ref: s.ref ?? '', page: s.page ?? '', url: s.url ?? '' }
      people.updatePerson(a, personId, { sources: [...p.sources, source] })
      return { sourceId: source.id }
    },
    describe: (x, c) => ({ text: `${c.name(x.personId)}: ${x.title}`, details: [x.ref, x.page].filter(Boolean) }),
  }),
  update_source: def({
    access: 'person.edit',
    description: 'Correct one source from get_person without breaking citations or versions. Only supplied fields change.',
    input: z.strictObject({ personId: z.string(), sourceId: z.string(), patch: sourcePatch }),
    refs: { personId: 'persons' },
    prepare: (a, x) => {
      if (!Object.keys(x.patch).length) throw new OpError(400, 'nothing to change')
      checkRepository(x.patch.repositoryId)
      if (!personFor(a, x.personId).sources.some((s) => s.id === x.sourceId)) throw new OpError(404, 'source not found on this person')
      return x
    },
    apply: (a, x) => {
      const { sources } = personFor(a, x.personId)
      const index = sources.findIndex((s) => s.id === x.sourceId)
      if (index < 0) throw new OpError(404, 'source not found on this person')
      people.updatePerson(a, x.personId, { sources: sources.map((s, i) => i === index ? { ...s, ...x.patch } : s) }, { sources })
      return { sourceId: x.sourceId }
    },
    describe: (x, c) => ({ text: `${c.name(x.personId)}: ${tell('Sources_plural')} · ${x.sourceId}`, details: Object.entries(x.patch).map(([k, v]) => `${k}: ${v}`) }),
  }),
  remove_source: def({
    access: 'person.delete_part',
    description: 'Remove a source from a person. Source ids come from get_person. Refused while a version of a value relies on it.',
    input: z.object({ personId: z.string(), sourceId: z.string() }),
    refs: { personId: 'persons' },
    apply: (a, x) => {
      const p = personFor(a, x.personId)
      if (!p.sources.some((s) => s.id === x.sourceId)) throw new OpError(404, `source ${x.sourceId} not found on this person`)
      const user = p.claims.find((c) => c.sourceId === x.sourceId)
      if (user) throw new OpError(409, 'the version {value} of {field} relies on this source', { value: String(user.value), field: user.field })
      people.updatePerson(a, x.personId, { sources: p.sources.filter((s) => s.id !== x.sourceId) })
    },
    describe: (x, c) => ({ text: `${c.name(x.personId)}: ${tell('Delete')} ${x.sourceId}` }),
  }),
  restore_version: def({
    access: 'person.edit',
    description: 'Bring back a version marked as wrong. Version ids come from get_person (`claims`).',
    input: z.object({ personId: z.string(), field: claimField, versionId: z.string() }),
    refs: { personId: 'persons' },
    apply: (a, x) => {
      const p = personFor(a, x.personId)
      assertVersion(p, x.field, x.versionId)
      return people.updatePerson(a, x.personId, claims.restore(p, x.field, x.versionId))
    },
    describe: (x, c) => ({ text: `${c.name(x.personId)}: ${x.field} ← ${x.versionId}` }),
  }),
  choose_version: def({
    access: 'person.edit',
    description: 'Make one version of a value the main one. Version ids come from get_person (`claims`). A value not yet saved as a version has the id cur:<field>:<value>.',
    input: z.object({ personId: z.string(), field: claimField, versionId: z.string() }),
    refs: { personId: 'persons' },
    apply: (a, x) => {
      const p = personFor(a, x.personId)
      assertVersion(p, x.field, x.versionId)
      const rejected = claims.versions(p, x.field).find((c) => c.id === x.versionId)?.status === 'rejected'
      if (rejected) throw new OpError(409, tell('A rejected version cannot be chosen. Restore it first.'))
      return people.updatePerson(a, x.personId, claims.accept(p, x.field, x.versionId))
    },
    describe: (x, c) => ({ text: `${c.name(x.personId)}: ${x.field} → ${x.versionId}` }),
  }),
  reject_version: def({
    access: 'person.delete_part',
    description: 'Mark a version as wrong, with the reason. It is kept, so nobody accepts it again. If it was the main one, the next version takes over.',
    input: z.object({ personId: z.string(), field: claimField, versionId: z.string(), reason: z.string().min(1).max(200) }),
    refs: { personId: 'persons' },
    apply: (a, x) => {
      const p = personFor(a, x.personId)
      assertVersion(p, x.field, x.versionId)
      return people.updatePerson(a, x.personId, claims.reject(p, x.field, x.versionId, x.reason))
    },
    describe: (x, c) => ({ text: `${c.name(x.personId)}: ${x.field} ✕ ${x.reason}` }),
  }),
  import_text: def({
    access: 'tree.import',
    description: `Add several people at once: one confirmation, one undo; only adds and changes. Always reviewed for tokens. One person per line: Name Surname b: 1880, bp: Tula, d: 1950, dp: Oryol, sex: m, maiden: Ivanova. "A + B m: 1905" is a couple; indented lines under it are their children (never a spouse). A name repeated is the same person; id: X points at someone already in the archive. Example:
Иван Соколов id: abc + Анна Соколова
  Глеб Соколов b: 1950, sex: m
The answer lists each new person's id.`,
    input: z.object({ text: z.string().min(1), resolutions: z.record(z.string(), z.string()).optional().describe('For ambiguous names reported in an error: reference → person id, or "new"') }),
    expand: (a, x) => {
      const plan = planFamilyText(parseFamilyText(x.text), people.getGraph(a), x.resolutions)
      if (plan.errors.length || plan.ambiguous.length) throw new OpError(422, JSON.stringify({ errors: plan.errors, ambiguous: plan.ambiguous }))
      if (isAgent(a)) assertPlanSound(a, plan.ops)
      return plan.ops
    },
    apply: () => { throw new OpError(500, 'import_text is expanded before applying') },
    describe: () => ({ text: '' }),
  }),
  import_gedcom: def({
    access: 'tree.import',
    settles: true,
    description: 'Import a GEDCOM 5.5.1 or 7.0 file as text. Always goes to review for tokens.',
    input: z.object({ text: z.string().min(1), mode: z.enum(['add', 'merge', 'replace']).default('add') }),
    // It deletes everyone there is. A token's draft with it waits for the owner; nobody else, the assistant included, starts it.
    refuse: (a, x) => (x.mode === 'replace' && !a.tokenId && !may(a, 'tree.replace') ? 'only the owner replaces the whole tree, on the Import screen' : undefined),
    apply: (a, x) => importGedcom(a, x.text, x.mode),
    describe: (x) => {
      const n = (x.text.match(/^0 @[^@]+@ INDI/gm) ?? []).length
      // A replace deletes the tree: whoever accepts it must read that, not just a count of people.
      if (x.mode === 'replace') {
        const removed = getDb().select({ id: schema.persons.id }).from(schema.persons).all().length
        return { text: `${tell('Replace the tree with a file')}: ${tell('{count} people', { count: n })} · ${tell('Deleted')}: ${removed}` }
      }
      const verb = x.mode === 'merge' ? 'Объединить с файлом' : 'Импорт GEDCOM'
      // Whoever accepts the draft reads who is in it, not only how many.
      const names = [...x.text.matchAll(/^1 NAME (.*)$/gm)].slice(0, 30).map((m) => m[1].replace(/\//g, ' ').replace(/\s+/g, ' ').trim()).filter(Boolean)
      return { text: `${tell(verb)}: ${tell('{count} people', { count: n })}`, details: names.length < n ? [...names, '…'] : names }
    },
  }),
  import_kinship_case: def({
    access: 'tree.import',
    description: 'Bring in a research case from the ex-USSR kinship skill: its case_id and the text of its four CSV registers. Candidates stay separate cards, hypotheses stay notes, never chart lines; everyone not known dead counts as living. Importing again adds only what is new. Always reviewed for tokens.',
    input: caseFiles,
    apply: (a, x) => importCase(a, x),
    describe: () => ({ text: tell('Case import') }),
  }),
}
