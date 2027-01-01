// The archive as a file, what changed in it, and a token's own drafts.
import { z } from 'zod'
import { parseFamilyText, planFamilyText, serializeFamilyText } from '../../textformat'
import { isPrivate } from '../privacy'
import { exportGedcom, previewGedcom } from '../gedcom'
import { getGraph } from '../people'
import { getSetting, listHistory } from '../settings'
import { myProposals } from '../proposals'
import { type ReadTool } from './types'
import { id, loops, proposal, text } from './shapes'

export const TRANSFER: Record<string, ReadTool> = {
  export_text: {
    access: 'archive.survey', description: 'The whole graph in the text format: `family Title`, `Name id: x, b: 1880, d: 1950, sex: m`, `A + B m: 1905` with children indented below. Living people, and anyone kept private, are left out unless hideLiving is false. Edit it and send it back with import_text.',
    input: z.strictObject({ hideLiving: z.boolean().default(true).describe('False keeps living and private people in the text') }),
    run: (a, x) => {
      const g = getGraph(a)
      const out = new Set(g.persons.filter((p) => p.hidden || (x.hideLiving && isPrivate(p))).map((p) => p.id))
      return serializeFamilyText(out.size ? { ...g, persons: g.persons.filter((p) => !out.has(p.id)), parentChild: g.parentChild.filter((l) => !out.has(l.parentId) && !out.has(l.childId)), unions: g.unions.filter((u) => !out.has(u.aId) && !out.has(u.bId)) } : g, getSetting('familyName') ?? '')
    },
  },
  preview_text: {
    access: 'archive.survey', description: 'What import_text would do with this text, without changing anything.',
    input: z.object({ text: z.string(), resolutions: z.record(z.string(), z.string()).optional() }),
    run: (a, x) => {
      const { ops, ...plan } = planFamilyText(parseFamilyText(x.text), getGraph(a), x.resolutions)
      return { ...plan, operations: ops.length }
    },
  },
  export_gedcom: {
    access: 'archive.survey', description: 'The graph as GEDCOM 5.5.1 (default) or 7.0 text, without sensitive markers.',
    input: z.object({ version: z.enum(['5.5.1', '7.0']).default('5.5.1'), hideLiving: z.boolean().default(true).describe('False keeps living people in the file') }),
    run: (a, x) => exportGedcom(a, x.hideLiving, x.version),
  },
  preview_gedcom: {
    access: 'editors.read', description: 'Counts what a GEDCOM file holds, without importing it.',
    input: z.object({ text: z.string() }),
    run: (a, x) => previewGedcom(a, x.text),
  },
  get_history: {
    access: 'history.read', description: 'Recent changes, newest first, with ids for undo.',
    input: z.object({ limit: z.number().int().min(1).max(200).default(15) }),
    // Who made a change is a name, never an internal id.
    run: (a, x) => listHistory(a, x.limit).map(({ userId: _u, ...entry }) => entry),
  },
  my_proposals: {
    access: 'draft.own', description: "This token's drafts: each one's id, sender, people (first 20) and operations, and whether it was accepted.",
    input: z.object({}),
    run: (a) => myProposals(a),
  },
}

export const answers: Record<string, z.ZodType> = {
  export_text: text,
  preview_text: z.object({ creates: z.array(text), updates: z.array(z.unknown()), relations: z.number(), ambiguous: z.array(z.unknown()), errors: z.array(z.unknown()), operations: z.number() }),
  export_gedcom: text,
  preview_gedcom: z.object({ version: text, persons: z.number(), families: z.number(), sample: z.array(text), existing: z.number(), loops, mergeLoops: loops }),
  get_history: z.array(z.object({ id, at: z.number(), actorName: text, byAgent: z.boolean(), summary: text, kind: text.optional(), pageId: id.optional(), pageIcon: text.optional(), details: z.array(z.object({ label: text, before: text.nullable(), after: text.nullable(), personId: id.optional(), prose: z.boolean().optional() })).optional(), people: z.array(z.object({ id, name: text, change: z.enum(['added', 'updated', 'removed']) })).optional(), personIds: z.array(id), undoOf: id.nullable(), undoneAt: z.number().nullable() })),
  my_proposals: z.array(proposal),
}
