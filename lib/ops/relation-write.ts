import { z } from 'zod'
import { eq } from 'drizzle-orm'
import { certainty, relationType } from './op-defs'
import { checkFields } from './check-fields'
import { OpError } from '../op-error'
import { getDb, schema } from '../db'
import type { Actor } from './core'
import * as people from './people'

export const addRelationInput = z.object({
  type: relationType, to: z.string(), other: z.string(), otherParentId: z.string().nullish(),
  kind: z.enum(['birth', 'adopted', 'foster', 'step']).optional(), certainty: certainty.optional(),
  unionKind: z.enum(['marriage', 'civil']).optional(), startDate: z.string().optional(), endDate: z.string().optional(), endKind: z.enum(['divorced', 'separated', 'widowed']).optional(),
})

export const addRelationWrite = {
  input: addRelationInput,
  apply: (actor: Actor, args: z.infer<typeof addRelationInput>) => people.linkPeople(
    actor,
    args.type,
    args.to,
    args.other,
    args.otherParentId,
    { kind: args.kind, certainty: args.certainty, unionKind: args.unionKind, startDate: args.startDate, endDate: args.endDate, endKind: args.endKind },
  ),
}

export const setParentsInput = z.object({ childId: z.string(), parentIds: z.array(z.string()).min(1).max(2) })

export const setParentsWrite = {
  input: setParentsInput,
  apply: (actor: Actor, args: z.infer<typeof setParentsInput>) => people.setParents(actor, args.childId, args.parentIds),
}

export const updateRelationInput = z.object({
  type: z.enum(['parent', 'union']), id: z.string(), kind: z.string().optional(), certainty: certainty.optional(),
  startDate: z.string().max(60).optional(), endDate: z.string().max(60).optional(),
  endKind: z.enum(['', 'divorced', 'separated', 'widowed']).optional(), place: z.string().max(120).optional(),
})

type UpdateRelationArgs = z.infer<typeof updateRelationInput>

function prepareUpdateRelation(_actor: Actor, args: UpdateRelationArgs) {
  const { type, id, ...patch } = args
  if (!Object.keys(patch).length) throw new OpError(400, 'nothing to change')
  const table = type === 'parent' ? schema.parentChild : schema.unions
  if (!getDb().select({ id: table.id }).from(table).where(eq(table.id, id)).get()) throw new OpError(404, `link ${id} not found`)
  if (args.kind && !(type === 'parent' ? ['birth', 'adopted', 'foster', 'step'] : ['marriage', 'civil']).includes(args.kind)) throw new OpError(400, `${args.kind} is not a kind of ${type} link`)
  if (type === 'parent' && (args.startDate !== undefined || args.endDate !== undefined || args.endKind !== undefined || args.place !== undefined)) throw new OpError(400, 'dates and place belong to a union, not a parent link')
  return args
}

export const updateRelationWrite = {
  input: updateRelationInput,
  prepare: prepareUpdateRelation,
  apply: (actor: Actor, { type, id, ...patch }: UpdateRelationArgs) => people.updateRelation(actor, type, id, patch),
}

export const removeRelationInput = z.object({ type: z.enum(['parent', 'union']), id: z.string() })

export const removeRelationWrite = {
  input: removeRelationInput,
  apply: (actor: Actor, args: z.infer<typeof removeRelationInput>) => people.removeRelation(actor, args.type, args.id),
}

export function updateSeenLink(actor: Actor, p: Record<string, unknown>) {
  const args = updateRelationWrite.prepare(actor, updateRelationWrite.input.parse(p))
  const { type, id: linkId, ...patch } = args
  const table = type === 'parent' ? schema.parentChild : schema.unions
  const row = getDb().select().from(table).where(eq(table.id, linkId)).get()
  if (!row) throw new OpError(404, 'not found')
  const ends = type === 'parent' ? ['parentId', 'childId'] : ['aId', 'bId']
  if ('endKind' in patch || 'endDate' in patch) ends.push('endKind', 'endDate')
  checkFields(row, patch, p.seen, ends)
  return updateRelationWrite.apply(actor, args)
}
