import { z } from 'zod'
import { findGaps } from '../../ops/gaps'
import { searchPeople } from '../../ops/people-search'
import { dismissDuplicate, duplicateCandidates } from '../../ops/merge-people'
import { get, human, open } from '../route-primitives'

export const searchRoute = open('search', 'People by anything written about them, with where it was found', ({ actor, query }) => searchPeople(actor, (query.get('q') ?? '').slice(0, 200)))
export const gapsRoute = get('gaps', 'What is unfinished, person by person', ({ actor }) => findGaps(actor, { limit: 200 }).map(({ person, ...r }) => ({ id: person.id, ...r })))
export const duplicateRoutes = [
  human('GET', 'duplicates', 'People who may be the same person', ({ actor }) => duplicateCandidates(actor)),
  human('POST', 'duplicates/dismiss', 'These are two different people', async ({ actor, body }) => { const b = z.object({ a: z.string(), b: z.string() }).parse(await body()); dismissDuplicate(actor, b.a, b.b) }),
]
