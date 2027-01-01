// What somebody who may come in sees and may do, worked out by the rules themselves: the visibility of living people
// (privacy.ts) and the table of permissions (lib/access/policy.ts). The owner's overview puts it in words, so the words cannot
// promise anything the server would not do.
import { decide, may, type Decision } from '../access/policy'
import type { Actor } from './core'
import { hiddenFor } from './privacy'

export interface Can {
  /** Reads the family at all: a link that asks for a story does not. */
  reads: boolean
  /** Sees living relatives as they are, not as cards with no name. */
  living: boolean
  edit: Decision
  erase: Decision
  /** Decides who has access. */
  grants: boolean
}

export const canOf = (v: Actor): Can => {
  const reads = may(v, 'tree.read')
  return { reads, living: reads && !hiddenFor({ ...v, guest: undefined }, { id: '', living: true }), edit: decide(v, 'person.edit'), erase: decide(v, 'person.delete'), grants: may(v, 'access.grant') }
}
