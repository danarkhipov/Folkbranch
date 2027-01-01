// What a token is sent over REST matches what the tools send it: no sensitive or editors-only marker (docs/AGENT_GUIDE.md),
// even on an editor token, even one a person opened to readers. A signed-in editor still sees every marker. Invented people only.
import { eq } from 'drizzle-orm'
import { beforeAll, describe, expect, it } from 'vitest'
import { getDb, schema } from '../lib/db'
import type { Actor } from '../lib/ops/core'
import { createPerson, graphForPage } from '../lib/ops/people'
import type { Graph, Marker } from '../lib/types'

const owner: Actor = { userId: 'o', name: 'Owner', role: 'owner', personId: null }
const editorToken: Actor = { userId: 'token:ed', name: 'Agent', role: 'editor', personId: null, tokenId: 't-ed' }
const readerToken: Actor = { userId: 'token:ro', name: 'Agent', role: 'reader', personId: null, tokenId: 't-ro' }
const marker = (kind: string, visibility?: 'readers' | 'editors'): Marker => ({ id: `m-${kind}`, kind, ...(visibility ? { visibility } : {}) })
let dead = ''

beforeAll(() => {
  dead = createPerson(owner, { givenName: 'Prokhor', surname: 'Oakfield', birthDate: '1880', deathDate: '1950', living: false }).id
  const markers = [marker('orthodox'), marker('alcohol-misuse', 'readers'), marker('jehovahs-witness', 'readers'), marker('first-higher-education', 'editors')]
  getDb().update(schema.persons).set({ markers: JSON.stringify(markers), updatedAt: Date.now() }).where(eq(schema.persons.id, dead)).run()
})

const kinds = (actor: Actor) => ((JSON.parse(graphForPage(actor).body()) as Graph).persons.find((p) => p.id === dead)?.markers ?? []).map((m) => m.kind).sort()

describe('the graph over REST', () => {
  it('keeps from an editor token the markers the tools keep from a model', () => {
    expect(kinds(editorToken)).toEqual(['orthodox'])
  })
  it('keeps them from a reader token, even those opened to readers', () => {
    expect(kinds(readerToken)).toEqual(['orthodox'])
  })
  it('gives a signed-in editor every marker', () => {
    expect(kinds(owner)).toEqual(['alcohol-misuse', 'first-higher-education', 'jehovahs-witness', 'orthodox'])
  })
  it('does not share a validator between a token and a person', () => {
    expect(graphForPage(editorToken).etag).not.toBe(graphForPage(owner).etag)
  })
})
