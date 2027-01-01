// The details tab keeps one working row alive without mounting the rest of a large archive.
import { createElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { expect, it } from 'vitest'
import { LifeLine } from '@/components/person-life'
import { FactRow } from '@/components/person-facts'
import { SourceRow } from '@/components/person-sources'
import { AppProvider, type AppCtx } from '@/lib/client'
import { PlaceHint } from '@/components/person-extras'
import { qk } from '@/lib/query-keys'
import type { Person } from '@/lib/types'

const facts = Array.from({ length: 1000 }, (_, i) => ({ id: 'entry-' + i, kind: 'Move', date: '1912', place: '', note: 'Stop ' + i }))
const person = { id: 'p', facts, birthDate: '', deathDate: '', birthPlace: '', deathPlace: '' } as Person

function draw(content: ReactNode, canEdit = true, cards: Person[] = [], client = new QueryClient()) {
  const app = {
    t: (k: string) => k, canEdit, lang: 'en', archiveLang: 'en', dates: { lang: 'en', format: 'auto' },
    byId: new Map(cards.map(p => [p.id, p])), graph: { persons: [person], parentChild: [], unions: [] },
  } as unknown as AppCtx
  return renderToStaticMarkup(createElement(QueryClientProvider, { client }, createElement(AppProvider, { value: app }, content)))
}

it('keeps an edit from outside the current page visible only to the editor', () => {
  const timeline = <LifeLine person={person} active="entry-999" setActive={() => {}} editor={(fact, index) => 'Editing ' + fact.note + ' at ' + index}>{null}</LifeLine>
  const editor = draw(timeline)
  expect(editor).toContain('Editing Stop 999 at 999')
  expect(editor.match(/<li\b/g)).toHaveLength(26)
  expect(editor).toContain('aria-label="Next page"')
  const reader = draw(timeline, false)
  expect(reader).not.toContain('Stop 999')
  expect(reader.match(/<li\b/g)).toHaveLength(25)
})

it('offers named participant actions and a directly editable empty transcription', () => {
  const fact = { ...facts[0], people: [{ role: 'Witness', personId: null, name: 'Anne' }] }
  const html = draw(createElement(FactRow, { person, fact, kinds: [], places: [], onChange: () => {}, onRemove: () => {}, onDone: () => {} }))
  expect(html).toContain('aria-label="Participants"')
  expect(html).toContain('>Anne</textarea>')
  expect(html).toContain('>Choose a card</button>')
  expect(html).toContain('>Remove participant</button>')
  const source = draw(createElement(SourceRow, { source: { title: 'Record', page: '', url: '', ref: '' }, fresh: true, readOnly: false, onChange: () => {}, onRemove: () => {} }))
  expect(source).toContain('aria-label="Transcription"')
  expect(source).not.toContain('<details')
})

it('allows unlinking separately from removal without exposing names protected by a card', () => {
  const linked = (living: boolean, name: string) => {
    const card: Person = { ...person, sex: 'F', id: 'w', givenName: 'Anna', surname: 'Hill', living }
    const fact = { ...facts[0], people: [{ role: 'Witness', personId: card.id, name }] }
    return draw(<FactRow person={person} fact={fact} kinds={[]} places={[]} onChange={() => {}} onRemove={() => {}} onDone={() => {}} />, true, [card])
  }
  const html = linked(false, 'Anne')
  expect(html).toContain('>Unlink their card</button>')
  expect(html).toContain('>Remove participant</button>')
  expect(linked(true, '')).toContain('>Unlink their card</button>')
  const protectedName = linked(true, 'Anne')
  expect(protectedName).not.toContain('>Unlink their card</button>')
  expect(protectedName).toContain('>Change card</button>')
})

it('offers reset only when clearing the saved place would reopen a choice', () => {
  const client = new QueryClient()
  const place = { id: 'a', name: 'Hill', otherNames: [], lat: 31, lon: 44 }
  const hint = <PlaceHint text="Hill" placeId="a" onPick={() => {}} />
  client.setQueryData(qk.places, [place])
  expect(draw(hint, true, [], client)).not.toContain('>Reset</button>')
  client.setQueryData(qk.places, [place, { ...place, id: 'b' }])
  expect(draw(hint, true, [], client)).toContain('>Reset</button>')
  expect(draw(hint, false, [], client)).not.toContain('>Reset</button>')
  client.setQueryData(qk.places, [{ ...place, lat: null }, { ...place, id: 'b' }])
  expect(draw(hint, true, [], client)).toContain('>Reset</button>')
})
