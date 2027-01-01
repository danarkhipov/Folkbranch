import { z } from 'zod'
import { findGaps } from '../../ops/gaps'
import { searchPeople } from '../../ops/people-search'
import { dismissDuplicate, duplicateCandidates } from '../../ops/merge-people'
import { route } from '../route-primitives'

export const searchRoute = route('GET', 'search', 'tree.read', 'People by anything written about them, with where it was found', ({ actor, query }) => searchPeople(actor, (query.get('q') ?? '').slice(0, 200)))
export const gapsRoute = route('GET', 'gaps', 'archive.survey', 'What is unfinished, person by person', ({ actor }) => findGaps(actor, { limit: 200 }).map(({ person, ...r }) => ({ id: person.id, ...r })))
export const duplicateRoutes = [
  route('GET', 'duplicates', 'editors.read', 'People who may be the same person', ({ actor }) => duplicateCandidates(actor)),
  route('POST', 'duplicates/dismiss', 'person.merge', 'These are two different people', async ({ actor, body }) => { const b = z.object({ a: z.string(), b: z.string() }).parse(await body()); dismissDuplicate(actor, b.a, b.b) }),
]
