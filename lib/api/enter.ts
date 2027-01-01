// The entry of the handlers under app/api that stand apart from /api/v1. They ask the same table (lib/access/policy.ts);
// tests/access-matrix.test.ts fails when a new one is not in it.
import { type Action, may, ruleOf } from '../access/policy'
import { getActor, hasBearer } from '../api-auth'
import type { Actor } from '../ops/core'

const no = (status: number, error: string) => Response.json({ error }, { status })

/** Who is asking, or the refusal to send back. */
export async function enter(h: Headers, action: Action): Promise<Actor | Response> {
  if (hasBearer(h) && !ruleOf(action).doors.includes('token')) return no(403, 'not available to tokens')
  const actor = await getActor(h)
  if (!actor) return no(401, 'unauthorized')
  return may(actor, action) ? actor : no(403, 'forbidden')
}
