import { readFileSync } from 'node:fs'
import path from 'node:path'
import { expect, it } from 'vitest'
import { LANGS } from '../lib/languages'
import { MARKERS } from '../lib/genogram'
import { matchPeople } from '../lib/person-search'
import { healthIndex } from '../lib/health'
import { createPerson, getGraph, updatePerson } from '../lib/ops/people'
import { saveMarkerKind } from '../lib/ops/genogram'
import { exportGedcom } from '../lib/ops/gedcom'
import { toolsFor } from '../lib/ops/tools'
import type { Actor } from '../lib/ops/core'

const owner: Actor = { userId: 'o', name: 'Owner', role: 'owner', personId: null }
const reader: Actor = { userId: 'r', name: 'Reader', role: 'reader', personId: null }

it('indexes all health kinds and keeps 15 in the short menu', () => {
  const health = MARKERS.filter((m) => m.category === 'health')
  expect(health).toHaveLength(64)
  expect(health.every((m) => m.sensitive)).toBe(true)
  expect([...healthIndex.keys()].sort()).toEqual(health.map((m) => m.id).sort())
  expect([...healthIndex.values()].filter((m) => m.primary)).toHaveLength(15)
})

it('keeps health private by default on cards, agent reads and GEDCOM, including archive kinds', async () => {
  const { id } = createPerson(owner, { givenName: 'Ada', surname: 'Dale', living: false, deathDate: '1970' })
  const own = saveMarkerKind(owner, null, { label: 'Custom illness', category: 'health', sensitive: true }).id
  const markers = ['patriarch', 'asthma', 'diabetes', own].map((kind, i) => ({ id: 'm' + i, kind }))
  updatePerson(owner, id, { markers })
  for (const a of [reader, { ...reader, guest: { only: null, viewId: null } }]) {
    expect(getGraph(a).persons.find((p) => p.id === id)?.markers).toEqual(markers.slice(0, 1))
    expect(exportGedcom(a, false, '7.0', true)).not.toMatch(/asthma|diabetes|Custom illness/)
  }
  for (const surface of ['assistant', 'mcp'] as const) {
    const actor = surface === 'assistant' ? { ...reader, assistant: true } : { ...reader, tokenId: 'ro' }
    const tool = toolsFor(actor, surface).find((t) => t.name === 'get_person')!
    expect(await tool.run(actor, { id })).toMatchObject({ person: { markers: [markers[0]] } })
  }
  for (const hide of [true, false]) {
    const file = exportGedcom(owner, hide)
    expect(file).toContain('TYPE patriarch')
    expect(file).not.toMatch(/asthma|diabetes|Custom illness/)
    const included = exportGedcom(owner, hide, '7.0', true)
    for (const m of markers) expect(included).toContain('TYPE ' + m.kind)
  }
})

it.each([
  ['ocd', 'obsessive-compulsive disorder'],
  ['ocd', 'transtorno obsessivo-compulsivo'],
  ['ocd', 'disturbo ossessivo compulsivo'],
  ['adhd', 'Aufmerksamkeitsdefizit-Hyperaktivitätsstörung'],
  ['adhd', 'disturbo da deficit di attenzione e iperattività'],
  ['ocd', 'zaburzenie obsesyjno-kompulsyjne'],
  ['cancer', 'онкологічне захворювання'],
  ['stroke', 'ACV'],
  ['stroke', 'derrame'],
  ['stroke', 'udar mózgu'],
  ['hypertension', 'артериальная гипертензия'],
])('finds %s by %s', (id, query) => {
  const items = Array.from(healthIndex, ([id, { search }]) => ({ id, search }))
  expect(matchPeople(items, query).map(item => item.id)).toContain(id)
})

it('names every health kind in every language, and its hint opens with that name', () => {
  const health = MARKERS.filter((m) => m.category === 'health')
  const extra = health.length - [...healthIndex.values()].filter((m) => m.primary).length
  for (const lang of LANGS) {
    const table = JSON.parse(readFileSync(path.join(__dirname, '..', 'locales', `${lang}.json`), 'utf8')) as Record<string, string>
    const read = (key: string) => (lang === 'en' ? key : table[key])
    // The menu says how many more kinds the search finds: the number must be the real one, in every language.
    expect(read('49 more via search'), lang).toContain(String(extra))
    for (const m of health) {
      expect(read(m.label), `${lang} ${m.id}`).toBeTruthy()
      expect(read(m.description), `${lang} ${m.id}`).toBeTruthy()
      if (m.description.startsWith(m.label + '. ')) expect(read(m.description).startsWith(read(m.label) + '. '), `${lang} ${m.id}`).toBe(true)
    }
  }
})
