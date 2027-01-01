// How often may be asked. A program with a key can be left running in a loop, so each key has its share of requests a
// minute; people's pages are not counted. Guesses at the code of an empty install are counted too.
import { createAttempts } from '../attempts'
import { clientAddress } from '../client-address'
import type { Actor } from '../ops/core'

const PER_MINUTE = Number(process.env.API_PER_MINUTE) || 1200
const byKey = createAttempts({ max: PER_MINUTE, windowMs: 60_000 })

/** The refusal to send back to a key that has used its minute up, or null. `calls`: how many calls this one request holds. */
export function keyRefusal(actor: Actor, calls = 1) {
  if (!actor.tokenId) return null
  if (byKey.full(actor.tokenId)) return Response.json({ error: `too many requests with this key: up to ${PER_MINUTE} a minute` }, { status: 429, headers: { 'Retry-After': '60' } })
  for (let i = 0; i < calls; i++) byKey.add(actor.tokenId)
  return null
}

// Where no address can be believed everyone shares one count, so it is much higher: a stranger should not shut the owner out.
const WINDOW = 15 * 60_000
const byAddress = createAttempts({ max: 10, windowMs: WINDOW })
const byAnyone = createAttempts({ max: 100, windowMs: WINDOW })

/** Tries at the setup code: whether this caller has any left, and how to note a wrong one. */
export function setupTries(h: Headers) {
  const address = clientAddress(h)
  const [list, key] = address ? [byAddress, address] : [byAnyone, '']
  return { spent: list.full(key), wrong: () => list.add(key) }
}
