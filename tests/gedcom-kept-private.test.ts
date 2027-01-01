// The lines of a file that no field of a card takes may hold anything, so they are for the editors, and an editor may
// show them to readers. Invented people only.
import { describe, expect, it } from 'vitest'
import { getDb, schema } from '../lib/db'
import { decide } from '../lib/access/policy'
import type { Actor } from '../lib/ops/core'
import { buildFamilyFile } from '../lib/ops/family-file'
import { exportGedcom, importGedcom } from '../lib/ops/gedcom'
import { listHistory } from '../lib/ops/history'
import * as pages from '../lib/ops/pages'
import * as people from '../lib/ops/people'
import { searchPeople } from '../lib/ops/people-search'
import { listStories, updateStory } from '../lib/ops/story-content'

const owner: Actor = { userId: 'o', name: 'Owner', role: 'owner', personId: null }
const reader: Actor = { userId: 'r', name: 'Reader', role: 'reader', personId: null }
const guest: Actor = { userId: 'g', name: 'Guest', role: 'reader', personId: null, guest: { viewId: null, only: null } }
const token: Actor = { userId: 't', name: 'Agent', role: 'editor', personId: null, tokenId: 't1', review: true }
const readerToken: Actor = { ...token, role: 'reader' }

const file = `0 HEAD
1 CHAR UTF-8
0 @I1@ INDI
1 NAME Нина /Пробная/
1 SEX F
1 BIRT
2 DATE 1901
1 DEAT
2 DATE 1950
2 CAUS тайнаяпричина
2 ADDR тайныйадрес 1
1 NOTE открытая заметка
0 TRLR`
const WORDS = ['тайнаяпричина', 'тайныйадрес']
const says = (text: string) => WORDS.filter((w) => text.includes(w))
const nina = () => getDb().select().from(schema.persons).all().find((p) => p.givenName === 'Нина')!.id

/** Everything the actor is told about her, by the ways a page reads it. */
const told = (actor: Actor) => JSON.stringify([
  people.getGraph(actor), listStories(actor, nina()), pages.listPages(actor, nina()).map((p) => pages.getPage(actor, p.id)),
  WORDS.map((w) => searchPeople(actor, w)), listHistory(actor),
])

describe('lines kept from a file', () => {
  it('are a story for the editors alone, which search finds only for them', () => {
    importGedcom(owner, file, 'add')
    const [story] = listStories(owner, nina())
    expect(story).toMatchObject({ keepPrivate: true })
    expect(says(story.body)).toEqual(WORDS)
    expect(searchPeople(owner, 'тайнаяпричина')).toHaveLength(1)
    // The note of the file stays what notes are: a biography that readers read.
    expect(told(reader)).toContain('открытая заметка')
  })

  it.each([['a reader', reader], ['a guest of a link', guest]])('are not told to %s', (_, actor) => {
    expect(says(told(actor))).toEqual([])
  })

  it('are not given to a program: a token reads no stories, and finds nothing', () => {
    for (const actor of [token, readerToken]) {
      expect(decide(actor, 'story.read')).toBe('deny')
      expect(says(JSON.stringify([WORDS.map((w) => searchPeople(actor, w)), exportGedcom(actor, false), exportGedcom(actor, true), listHistory(actor), listHistory(actor, 100, nina())]))).toEqual([])
    }
  })

  it('are not in the file for relatives', async () => {
    expect(says((await buildFamilyFile(owner)).html)).toEqual([])
  })

  it('leave with an editor\'s GEDCOM file, and not when the living are hidden or a reader asks', () => {
    for (const version of ['5.5.1', '7.0'] as const) expect(says(exportGedcom(owner, false, version))).toEqual(WORDS)
    expect(says(exportGedcom(owner, true))).toEqual([])
    expect(says(exportGedcom(reader, false))).toEqual([])
  })

  it('come back from that file for the editors alone, and are not repeated in the same archive', () => {
    const out = exportGedcom(owner, false)
    importGedcom(owner, out, 'merge')
    expect(listStories(owner, nina())).toHaveLength(1)
    importGedcom(owner, out, 'replace')
    expect(listStories(owner, nina())).toMatchObject([{ keepPrivate: true }])
    expect(says(told(reader))).toEqual([])
    expect(pages.readablePages(owner).flatMap((p) => says(p.content))).toEqual([])
  })

  it('reach readers when an editor shows them', () => {
    const [s] = listStories(owner, nina())
    updateStory(owner, s.id, { title: s.title, body: s.body, about: s.about, keepPrivate: false, baseUpdatedAt: s.updatedAt })
    expect(says(JSON.stringify(listStories(reader, nina())))).toEqual(WORDS)
    expect(says(exportGedcom(owner, true))).toEqual([])
  })

  it('are not told to a program by the history of an edit', () => {
    const [s] = listStories(owner, nina())
    updateStory(owner, s.id, { title: s.title, body: `${s.body}\n1 _NOTE приписка`, about: s.about, keepPrivate: true, baseUpdatedAt: s.updatedAt })
    expect(says(JSON.stringify(listHistory(owner)))).toEqual(WORDS)
    for (const actor of [token, readerToken, reader]) expect(says(JSON.stringify([listHistory(actor), listHistory(actor, 100, nina())]))).toEqual([])
  })

  it('a very long record is split so that an editor can still save each part', () => {
    importGedcom(owner, `0 HEAD\n0 @I1@ INDI\n1 NAME Длинная /Запись/\n1 DEAT Y\n${Array.from({ length: 400 }, (_, i) => `1 _X ${i} ${'слово '.repeat(20)}`).join('\n')}\n0 TRLR`, 'add')
    const id = getDb().select().from(schema.persons).all().find((p) => p.givenName === 'Длинная')!.id
    const parts = listStories(owner, id)
    expect(parts.length).toBeGreaterThan(1)
    expect(parts.every((s) => s.body.length <= 20_000)).toBe(true)
    expect(parts.map((s) => s.body).join('\n').match(/1 _X /g)).toHaveLength(400)
    expect(parts[0].body).toContain('1 _X 0 ')
  })
})
