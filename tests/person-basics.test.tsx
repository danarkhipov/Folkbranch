import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { expect, it } from 'vitest'
import { AppProvider, type AppCtx } from '../lib/client'
import { translate } from '../lib/i18n'
import type { ClaimField, Person } from '../lib/types'
import { Basics } from '../components/person-basics'
import { Versions } from '../components/person-versions'
import { useCardWriter } from '../components/use-card-writer'

function Card() {
  const person = { sex: 'F', birthDate: '1900', birthYear: 1900, birthPlace: 'Paris', deathDate: '1982', deathYear: 1982, deathPlace: 'Riga',
    maidenName: 'Rose', otherNames: '', claims: [], sources: [], tags: [], facts: [] } as unknown as Person
  const card = useCardWriter(person, async () => {})
  const version = (field: ClaimField) => createElement(Versions, { person, field, current: card.current, change: card.change, attach: card.attachSource })
  return createElement(Basics, { person, card, version, places: [] })
}

function render(canEdit: boolean) {
  const ctx = { t: (key: string) => translate('en', key), lang: 'en', dates: { lang: 'en' }, canEdit, graph: { persons: [], parentChild: [], unions: [] } } as unknown as AppCtx
  return renderToStaticMarkup(createElement(QueryClientProvider, { client: new QueryClient() }, createElement(AppProvider, { value: ctx }, createElement(Card))))
}

it('exposes editable dates and distinguishes the two place fields without their example text', () => {
  const html = render(true)
  expect(html).toContain('id="f-birth-date"')
  expect(html).toContain('aria-label="Birthplace"')
  expect(html).toContain('aria-label="Place of death"')
  expect(html).toContain('aria-label="Versions · Birthplace')
})

it('keeps the dates, place and age readable without edit controls for readers', () => {
  const html = render(false)
  expect(html).toContain('1900')
  expect(html).toContain('Riga')
  expect(html).toContain('82 years')
  expect(html).not.toMatch(/<textarea|role="radiogroup"|role="combobox"/)
})
