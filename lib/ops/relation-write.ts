import { z } from 'zod'
import { certainty, relationType } from './op-defs'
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
