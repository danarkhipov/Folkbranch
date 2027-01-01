import { expect, it } from 'vitest'
import { getAuth } from '../lib/auth'
import { graphForPage, graphTag } from '../lib/ops/people'
import { archiveEpoch } from '../lib/sync-server/epoch'

it('keeps the first graph valid when sync starts before the live connection opens', async () => {
  const origin = 'http://localhost:3417'
  const setup = await getAuth().handler(new Request(origin + '/api/auth/family/setup', {
    method: 'POST', headers: { origin, 'content-type': 'application/json' },
    body: JSON.stringify({ name: 'Ann', familyName: 'Woods', language: 'en' }),
  }))
  expect(setup.status).toBe(200)
  const owner = { userId: 'owner', name: 'Ann', role: 'owner' as const, personId: null }
  const { etag } = graphForPage(owner)
  expect(etag).toBeTruthy()
  expect(archiveEpoch()).toBeTruthy()
  expect(graphTag(owner)).toBe(etag)
})
