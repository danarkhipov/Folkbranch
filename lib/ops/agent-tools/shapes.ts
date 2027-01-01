// Pieces that answers of more than one tool are made of.
import { z } from 'zod'

export const id = z.string()
export const text = z.string()
/** A place a write named that the map cannot show; the reply keeps it, so the model can say why and fix it. */
export const placeNote = z.object({ name: text, problem: z.enum(['unknown', 'no-coords', 'ambiguous']), message: text, choices: z.array(z.object({ id, name: text })).optional() })
export const ok = z.object({ ok: z.literal(true), places: z.array(placeNote).optional() })

export const briefShape = z.object({ id, hidden: z.literal(true).optional(), name: text.optional(), years: text.optional(), sex: text.optional(), living: z.boolean().optional(), place: text.optional() })
export const fact = z.object({ id, kind: text, date: text, place: text, note: text, source: text,
  fields: z.record(text, text), people: z.array(z.object({ personId: id.nullable(), name: text, role: text })),
}).partial()
export const source = z.object({ id, title: text, ref: text, page: text, url: text, record: text, date: text, transcription: text, reliability: text, repositoryId: id }).partial()
export const claim = z.object({ id, field: text, value: text, sourceId: id.nullable(), status: text, reason: text, at: z.number() })
export const marker = z.object({ id, kind: text, note: text, from: text, to: text, source: text, certainty: text, visibility: text }).partial()
/** A relationship line as the person asking may see it; `direction` forward runs from aId to bId. */
export const tie = z.object({ id, aId: id, bId: id, kind: text, direction: text, note: text.optional(), from: text.optional(), to: text.optional(), source: text.optional(), certainty: text.optional(), visibility: text.optional() })
export const fullPerson = z.object({
  id, givenName: text, surname: text, maidenName: text, patronymic: text, otherNames: text, sex: text,
  birthDate: text, birthPlace: text, deathDate: text, deathPlace: text, living: z.boolean(), certainty: text, avatarMediaId: id.nullable(), updatedAt: z.number(),
  tags: z.array(text), facts: z.array(fact), sources: z.array(source), claims: z.array(claim), markers: z.array(marker).optional(),
})
/** A write answers with what was written, short: the model already knows the rest. */
export const written = z.object({ id, givenName: text, surname: text, birthDate: text, deathDate: text, living: z.boolean(), factId: id.optional(), markerId: id.optional(), places: z.array(placeNote).optional() })
export const relative = z.object({ name: text.optional() })
export const pageMeta = z.object({ id, personId: id, parentPageId: id.nullable(), title: text, icon: text, position: z.number().optional(), updatedAt: z.number() })
export const photo = z.object({ id, kind: text, originalName: text, caption: text, date: text, place: text, tags: z.array(z.object({ id, personId: id.nullable(), label: text.nullable() })).optional() })
export const proposal = z.object({
  id, status: text, error: text.nullable(), authorName: text, authorKind: text, createdAt: z.number(),
  ops: z.array(z.object({ op: text, text, details: z.array(text).optional() })),
  people: z.array(z.object({ id, name: text })), morePeople: z.number(), operations: z.array(z.object({ op: text, count: z.number() })),
})
export const applied = z.object({ applied: z.number(), ids: z.record(z.string(), z.string()), people: z.array(z.object({ name: text, id, parents: z.array(text).optional(), spouses: z.array(text).optional() })).optional(), check: z.object({ unlinked: z.array(text) }).optional(), places: z.array(placeNote).optional() })
/** Parent links of a file that are not made, so that nobody is their own ancestor. */
export const loops = z.array(z.object({ parent: z.string(), child: z.string(), through: z.array(z.string()) })).optional()
export const importCount = z.object({ persons: z.number(), ids: z.record(z.string(), z.string()).optional(), loops })

/** A token's write can wait for a person instead of running. */
export const pending = z.object({ status: z.literal('pending_review'), proposalId: id, tempId: id.optional(), id: id.optional(), tempIds: z.array(id).optional(), message: text, places: z.array(placeNote).optional() })
export const write = (shape: z.ZodType) => z.union([pending, shape])
