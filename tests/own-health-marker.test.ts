// The health and violence categories say their markers are hidden from readers: a kind the family makes there is too,
// unless an editor opens one on a card. Invented people only.
import { describe, expect, it } from 'vitest'
import type { Actor } from '../lib/ops/core'
import { listMarkerKinds, saveMarkerKind } from '../lib/ops/genogram'
import { createPerson, getGraph, updatePerson } from '../lib/ops/people'
import { markerKinds, MARKER_CATEGORIES } from '../lib/genogram'

const owner: Actor = { userId: 'o', name: 'Owner', role: 'owner', personId: null }
const reader: Actor = { userId: 'r', name: 'Reader', role: 'reader', personId: null }
const readToken: Actor = { userId: 'token:ro', name: 'Agent', role: 'reader', personId: null, tokenId: 't-ro', review: false }

describe('a marker of the family\'s own in a category that is hidden from readers', () => {
  it.each(['health', 'safety'])('%s: stays with editors even when its own switch is off, until a card opens it', (category) => {
    const person = createPerson(owner, { givenName: 'Prokhor', surname: 'Oakfield', birthDate: '1880', deathDate: '1950', living: false }).id
    const kind = saveMarkerKind(owner, null, { label: `Own ${category}`, category, sensitive: false }).id
    saveMarkerKind(owner, kind, { sensitive: false })
    expect(markerKinds(listMarkerKinds(owner)).find((k) => k.id === kind)).toMatchObject({ sensitive: true })
    updatePerson(owner, person, { markers: [{ id: 'm1', kind }] })
    const seen = (actor: Actor) => getGraph(actor).persons.find((p) => p.id === person)!.markers?.map((m) => m.kind) ?? []
    for (const actor of [reader, readToken]) {
      expect(seen(actor)).toEqual([])
      expect(listMarkerKinds(actor).map((k) => k.id)).not.toContain(kind)
    }
    updatePerson(owner, person, { markers: [{ id: 'm1', kind, visibility: 'readers' }] })
    expect(seen(reader)).toEqual([kind])
    expect(listMarkerKinds(reader).map((k) => k.id)).toContain(kind)
  })

  it('is what those categories say about themselves', () => {
    expect(MARKER_CATEGORIES.filter((c) => c.sensitive).map((c) => c.id)).toEqual(['health', 'safety'])
    for (const c of MARKER_CATEGORIES.filter((c) => c.sensitive)) expect(c.description).toMatch(/hidden from readers by default/i)
  })
})
