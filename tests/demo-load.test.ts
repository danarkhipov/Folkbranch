// The demo family, loaded into an archive in each language: every person, link, photo, place and page arrives as written.
import { statSync } from 'node:fs'
import { beforeAll, describe, expect, it } from 'vitest'
import { BRANCH_TAGS, FRONT_TAG, SERVICE_TAG, checkTexts, lifeOf, loadDemo, membersOf, type DemoIds } from '../lib/demo'
import { getDb, schema } from '../lib/db'
import { DEMO_FAMILY } from '../lib/demo-data/demo-family'
import type { Lang as FamilyLang } from '../lib/demo-data/demo-family-types'
import { TEXTS } from '../lib/demo-data/demo-text'
import type { Block, Inline, Texts } from '../lib/demo-data/demo-text-types'
import type { Actor } from '../lib/ops/core'
import { listPlaces } from '../lib/ops/places'
import { findPlace } from '../lib/places'
import { listMediaFiles, mediaFile } from '../lib/storage'
import type { Lang } from '../lib/types'

const owner: Actor = { userId: 'demo-owner', name: 'Ann', role: 'owner', personId: null }
/** A block as the app stores it. */
/** Every node of a stored page's content, blocks and the inline nodes inside them. */
type Node = { type?: string; text?: string; props?: Record<string, unknown>; content?: unknown }
function nodesOf(content: unknown, out: Node[] = []): Node[] {
  if (Array.isArray(content)) content.forEach((c) => nodesOf(c, out))
  else if (content && typeof content === 'object') {
    const n = content as Node
    out.push(n)
    nodesOf(n.content, out)
  }
  return out
}

/** The tags of a person as stored (a JSON list of labels). */
const loadedRowTags = (json: string) => JSON.parse(json) as string[]
type Stored = { type: string; content?: { type: string; text?: string; props?: Record<string, unknown> }[]; props?: Record<string, unknown> }
const MB = 1024 * 1024
/** A family is drawn and stored in every test that loads one: generous, since a busy machine takes many seconds for it. */
const LOAD_TIMEOUT = 60_000
const KIND = ['Страна', 'Область', 'Город']
const END: Record<string, string> = { '': '', divorce: 'divorced', death: 'widowed' }
const personKeys = new Set(DEMO_FAMILY.people.map((p) => p.key))
const photoIds = new Set((DEMO_FAMILY.photos ?? []).map((p) => p.id))

/** The rows one load wrote, found through the ids it returned. */
function viewOf(ids: DemoIds) {
  const db = getDb()
  const people = new Set(ids.people.values())
  const persons = db.select().from(schema.persons).all().filter((p) => people.has(p.id))
  const photoMedia = new Set(ids.photos.values())
  const media = db.select().from(schema.media).all().filter((m) => photoMedia.has(m.id) || persons.some((p) => p.avatarMediaId === m.id))
  const mediaIds = new Set(media.map((m) => m.id))
  const places = new Set(ids.places.values())
  return {
    persons,
    byKey: (key: string) => persons.find((p) => p.id === ids.people.get(key))!,
    media,
    tags: db.select().from(schema.mediaTags).all().filter((t) => mediaIds.has(t.mediaId)),
    pages: db.select().from(schema.pages).all().filter((p) => people.has(p.personId)),
    unions: db.select().from(schema.unions).all().filter((u) => people.has(u.aId) && people.has(u.bId)),
    parents: db.select().from(schema.parentChild).all().filter((l) => people.has(l.childId)),
    places: db.select().from(schema.places).all().filter((p) => places.has(p.id)),
  }
}

async function load(lang: Lang) {
  getDb() // Opens the archive, which makes its media folder, before the first picture is written.
  const started = performance.now()
  const ids = await loadDemo(owner.userId, owner.name, lang)
  return { ids, ms: performance.now() - started, v: viewOf(ids) }
}

/** Sets environment variables for one call, then puts each back as it was (an undefined value removes the variable). */
async function withEnv<T>(env: Record<string, string | undefined>, fn: () => Promise<T>): Promise<T> {
  const before = Object.fromEntries(Object.keys(env).map((k) => [k, process.env[k]]))
  const set = (values: Record<string, string | undefined>) => {
    for (const [k, v] of Object.entries(values)) {
      if (v === undefined) delete process.env[k]
      else process.env[k] = v
    }
  }
  set(env)
  try {
    return await fn()
  } finally {
    set(before)
  }
}

/** What the archive holds: its picture files and its rows. */
async function archiveHolds() {
  const db = getDb()
  return {
    files: (await listMediaFiles()).sort(),
    persons: db.select().from(schema.persons).all().length,
    media: db.select().from(schema.media).all().length,
    pages: db.select().from(schema.pages).all().length,
    places: db.select().from(schema.places).all().length,
  }
}
const EMPTY = { files: [], persons: 0, media: 0, pages: 0, places: 0 }

// This describe runs first in the file, so the archive is still empty when it starts.
describe('the demo limits', () => {
  it('refuses a family larger than the copy holds, before drawing a picture', async () => {
    expect(await archiveHolds()).toEqual(EMPTY)
    await withEnv({ FOLKBRANCH_DEMO: '1', DEMO_PEOPLE: '50' }, () => expect(loadDemo(owner.userId, owner.name, 'en')).rejects.toThrow('82 people'))
    expect(await archiveHolds()).toEqual(EMPTY)
  }, LOAD_TIMEOUT)

  it('refuses pictures beyond the storage the copy has, before storing any', async () => {
    await withEnv({ FOLKBRANCH_DEMO: '1', DEMO_STORAGE_MB: '1' }, () => expect(loadDemo(owner.userId, owner.name, 'en')).rejects.toThrow('room left'))
    expect(await archiveHolds()).toEqual(EMPTY)
  }, LOAD_TIMEOUT)

  it('removes the pictures already stored when a later one is refused, and writes no rows', async () => {
    // Portraits are about 20 KB and the group photos about 90 KB: a 50 KB upload cap lets the portraits in and refuses the photos.
    await withEnv({ FOLKBRANCH_DEMO: '1', DEMO_UPLOAD_MB: '0.05' }, () => expect(loadDemo(owner.userId, owner.name, 'en')).rejects.toThrow('takes files up to'))
    expect(await archiveHolds()).toEqual(EMPTY)
  }, LOAD_TIMEOUT)
})

describe('the demo family, loaded', () => {
  for (const lang of ['ru', 'en'] as Lang[]) {
    describe(`in ${lang}`, () => {
      const demo: FamilyLang = lang === 'ru' ? 'ru' : 'en'
      let loaded: Awaited<ReturnType<typeof load>>
      beforeAll(async () => { loaded = await load(lang) }, LOAD_TIMEOUT)

      it('writes every person of the family, once', () => {
        expect(loaded.v.persons).toHaveLength(DEMO_FAMILY.people.length)
        expect(loaded.ids.people.size).toBe(DEMO_FAMILY.people.length)
      })

      it('gives every person a portrait, set as the avatar', () => {
        for (const p of loaded.v.persons) {
          expect(p.avatarMediaId, p.givenName).toBeTruthy()
          const m = loaded.v.media.find((x) => x.id === p.avatarMediaId)
          expect(m?.kind, p.givenName).toBe('image')
          expect(statSync(mediaFile(m!.filename)).size).toBeGreaterThan(0)
        }
      })

      it('links every parent and every union of the family', () => {
        const { ids, v } = loaded
        for (const p of DEMO_FAMILY.people)
          for (const parent of [p.father, p.mother].filter(Boolean) as string[]) {
            const link = v.parents.find((l) => l.parentId === ids.people.get(parent) && l.childId === ids.people.get(p.key))
            expect(link, `${parent} -> ${p.key}`).toMatchObject({ kind: p.parentKind, certainty: p.certainty })
          }
        for (const u of DEMO_FAMILY.unions) {
          const pair = [ids.people.get(u.a), ids.people.get(u.b)].sort().join()
          const row = v.unions.find((x) => [x.aId, x.bId].sort().join() === pair)
          expect(row, `${u.a} & ${u.b}`).toBeTruthy()
          expect(row).toMatchObject({ startDate: u.date, endDate: u.endDate, endKind: END[u.endKind] })
        }
      })

      it('tags every person of every photo, with the boxes inside the picture', () => {
        const { ids, v } = loaded
        for (const photo of DEMO_FAMILY.photos ?? []) {
          const mediaId = ids.photos.get(photo.id)!
          expect(v.media.find((x) => x.id === mediaId), photo.id).toMatchObject({ caption: photo.caption[demo], date: photo.year })
          const tags = v.tags.filter((t) => t.mediaId === mediaId)
          expect(new Set(tags.map((t) => t.personId)), photo.id).toEqual(new Set(photo.people.map((k) => ids.people.get(k))))
          for (const t of tags) {
            expect(t.x! >= 0 && t.y! >= 0 && t.w! >= 0 && t.h! >= 0, photo.id).toBe(true)
            expect(t.x! + t.w! <= 1 + 1e-9 && t.y! + t.h! <= 1 + 1e-9, photo.id).toBe(true)
          }
        }
      })

      it('stores every place of a person, a fact and a photo as a place record', () => {
        const { v } = loaded
        const names = new Set(v.places.map((p) => p.name))
        for (const p of DEMO_FAMILY.places) expect(names.has(p.names[demo].name), p.key).toBe(true)
        for (const row of v.places) expect(KIND, row.name).toContain(row.kind)
        const keys = new Set([
          ...DEMO_FAMILY.people.flatMap((p) => [p.birthPlace, p.deathPlace]),
          ...DEMO_FAMILY.facts.map((f) => f.place),
          ...(DEMO_FAMILY.photos ?? []).map((f) => f.place),
        ].filter(Boolean))
        const places = listPlaces(owner)
        for (const key of keys) {
          const text = DEMO_FAMILY.places.find((p) => p.key === key)!.names[demo].name
          expect(findPlace(text, places), text).toBeTruthy()
        }
      })

      it('gives Russian people their patronymics, and English people none', () => {
        for (const p of DEMO_FAMILY.people) {
          const row = loaded.v.byKey(p.key)
          expect(row.patronymic, p.key).toBe(demo === 'ru' ? (p.names.ru.patronymic ?? '') : '')
          expect(row.maidenName, p.key).toBe(p.names[demo].maiden ?? '')
          expect(row.otherNames, p.key).toBe(p.names[demo].nick ?? '')
        }
      })

      it('tags each person with the family branch by birth surname, and with the military service', () => {
        const allowed = new Set([...Object.values(BRANCH_TAGS).map((t) => t[demo]), FRONT_TAG[demo], SERVICE_TAG[demo]])
        for (const p of DEMO_FAMILY.people) {
          const tags = loadedRowTags(loaded.v.byKey(p.key).tags)
          for (const t of tags) expect(allowed.has(t), `${p.key} tag ${t}`).toBe(true)
          const branch = BRANCH_TAGS[p.names.en.maiden || p.names.en.surname]
          if (branch) expect(tags, p.key).toContain(branch[demo])
          else expect(tags.filter((t) => Object.values(BRANCH_TAGS).some((b) => b[demo] === t)), p.key).toEqual([])
        }
        // nik served in 1915, in the Front years; iva in 1939, which is Service. Both are Whitlocks by birth.
        expect(loadedRowTags(loaded.v.byKey('nik').tags)).toEqual([BRANCH_TAGS.Whitlock[demo], FRONT_TAG[demo]])
        expect(loadedRowTags(loaded.v.byKey('iva').tags)).toEqual([BRANCH_TAGS.Whitlock[demo], SERVICE_TAG[demo]])
        // ana was born a Tikhonov, which has no branch.
        expect(loadedRowTags(loaded.v.byKey('ana').tags)).not.toContain(BRANCH_TAGS.Whitlock[demo])
      })

      it('keeps each note of the words as a source of the person, with its reliability', () => {
        for (const p of DEMO_FAMILY.people) {
          const sources = JSON.parse(loaded.v.byKey(p.key).sources) as { title: string; reliability?: string; ref: string; page: string; url: string }[]
          const note = TEXTS[p.key]?.note
          if (!note) { expect(sources, p.key).toEqual([]); continue }
          expect(sources, p.key).toHaveLength(1)
          expect(sources[0], p.key).toMatchObject({ title: note[demo], ref: '', page: '', url: '' })
          expect(sources[0].reliability, p.key).toBeTruthy()
        }
      })

      it('writes the facts of each life, with their places and words in the language', () => {
        for (const p of DEMO_FAMILY.people) {
          const stored = JSON.parse(loaded.v.byKey(p.key).facts) as { date: string; place: string; note: string }[]
          const facts = DEMO_FAMILY.facts.filter((f) => f.person === p.key)
          expect(stored.length, p.key).toBe(facts.length)
          for (const f of facts) {
            const row = stored.find((x) => x.date === f.date && x.note === f.note[demo])
            expect(row, `${p.key} ${f.date}`).toBeTruthy()
            expect(row!.place, `${p.key} ${f.date}`).toBe(DEMO_FAMILY.places.find((pl) => pl.key === f.place)?.names[demo].name ?? '')
          }
        }
      })

      it('writes every page of the words, with their parents, mentions and photos as the app stores them', () => {
        const { ids, v } = loaded
        for (const [key, text] of Object.entries(TEXTS)) {
          const personId = ids.people.get(key)!
          const pages = v.pages.filter((p) => p.personId === personId)
          expect(pages, key).toHaveLength(text.pages.length)
          const rowOf = new Map<string, string>()
          for (const [at, page] of text.pages.entries()) {
            const row = pages.find((p) => p.title === page.title[demo] && p.icon === page.icon)
            expect(row, `${key} ${page.id}`).toBeTruthy()
            rowOf.set(page.id, row!.id)
            expect(row!.parentPageId ?? undefined, `${key} ${page.id}`).toBe(page.parent ? rowOf.get(page.parent) : at === 0 ? undefined : rowOf.get(text.pages[0].id))
            const stored = JSON.parse(row!.content) as Stored[]
            expect(stored.length, `${key} ${page.id}`).toBe(page.blocks[demo].length)
            page.blocks[demo].forEach((b, i) => {
              const where = `${key} ${page.id} block ${i}`
              const s = stored[i]
              if ('h' in b) expect(s, where).toMatchObject({ type: 'heading', content: [{ text: b.h }] })
              else if ('q' in b) expect(s, where).toMatchObject({ type: 'quote', content: [{ text: b.q }] })
              else if ('p' in b) {
                expect(s.type, where).toBe('paragraph')
                b.p.forEach((x, j) => {
                  const c = s.content![j]
                  if (typeof x === 'string') expect(c, where).toMatchObject({ type: 'text', text: x })
                  else expect(c, where).toMatchObject({ type: 'mention', props: { personId: ids.people.get(x.m) } })
                })
              } else expect(s, where).toMatchObject({ type: 'image', props: { url: `/api/v1/media/${ids.photos.get(b.img)}/file?size=medium` } })
            })
          }
        }
      })

      it('keeps all the media of one copy under 12 MB', () => {
        let bytes = 0
        for (const m of loaded.v.media) {
          bytes += m.size
          for (const name of [`${m.id}.medium.webp`, `${m.id}.thumb.webp`]) {
            try { bytes += statSync(mediaFile(name)).size } catch { /* a copy that was not made */ }
          }
        }
        expect(bytes, `${(bytes / MB).toFixed(2)} MB`).toBeLessThan(12 * MB)
      })

      it('gives every person a stored biography page, first in the archive', () => {
        const { ids, v } = loaded
        for (const p of DEMO_FAMILY.people) {
          const personId = ids.people.get(p.key)!
          const pages = v.pages.filter((x) => x.personId === personId).sort((a, b) => a.position - b.position)
          expect(pages.length, p.key).toBeGreaterThan(0)
          const bio = TEXTS[p.key]!.pages[0]
          expect(pages[0], p.key).toMatchObject({ title: bio.title[demo], icon: bio.icon, parentPageId: null })
        }
      })

      it('mentions only stored people, shows only stored photos, and puts each child page under a parent of the same person', () => {
        const { v } = loaded
        const people = new Set(v.persons.map((x) => x.id))
        const media = new Set(getDb().select().from(schema.media).all().map((m) => m.id))
        for (const page of v.pages) {
          for (const n of nodesOf(JSON.parse(page.content))) {
            if (n.type === 'mention') {
              expect(people.has(String(n.props?.personId)), `${page.title}: mention of ${String(n.props?.personId)}`).toBe(true)
              expect(String(n.props?.label ?? ''), `${page.title}: mention label`).not.toBe('')
            }
            if (n.type === 'image') {
              const url = String(n.props?.url ?? '')
              const id = /^\/api\/v1\/media\/([^/]+)\/file\?size=medium$/.exec(url)?.[1]
              expect(id !== undefined && media.has(id), `${page.title}: image ${url}`).toBe(true)
            }
          }
          if (page.parentPageId) {
            const parent = v.pages.find((x) => x.id === page.parentPageId)
            expect(parent, `${page.title}: parent`).toBeTruthy()
            expect(parent!.personId, `${page.title}: parent of another person`).toBe(page.personId)
          }
        }
      })

      // Measured: the loader (loadDemo: 82 people, 92 images, once per demo copy) takes about 3.5-5.7 s alone and up to
      // 7.3 s in a loaded full run. The budget is 12 s: above that noise, and still far below what a regression to
      // something much slower would take.
      it('loads in under twelve seconds', () => {
        console.info(`demo family in ${lang}: loaded in ${Math.round(loaded.ms)} ms`)
        expect(loaded.ms, `${Math.round(loaded.ms)} ms`).toBeLessThan(12000)
      })
    })
  }
})

describe('the demo words', () => {
  it('refuses words the archive could not hold, before anything is stored', () => {
    const bad = (texts: unknown) => checkTexts(texts as Texts, DEMO_FAMILY)
    const page = (id: string, parent?: string) => ({ id, parent, icon: 'lucide:book-open', title: { en: 'x', ru: 'x' }, blocks: { en: [], ru: [] } })
    const withBlock = (block: unknown) => ({ ser: { pages: [{ ...page('a'), blocks: { en: [block], ru: [] } }] } })
    expect(() => bad({ ser: { pages: [page('a'), page('b', 'missing')] } })).toThrow('under missing')
    expect(() => bad({ ser: { pages: [page('b', 'a'), page('a')] } })).toThrow('not an earlier page')
    expect(() => bad({ ser: { pages: [page('a'), page('a')] } })).toThrow('twice')
    expect(() => bad({ nobody: { pages: [page('a')] } })).toThrow('nobody')
    expect(() => bad(withBlock({ p: [{ m: 'nobody' }] }))).toThrow('mentions nobody')
    expect(() => bad(withBlock({ img: 'ph99' }))).toThrow('ph99')
    expect(() => checkTexts(TEXTS, DEMO_FAMILY)).not.toThrow()
  })

  it('gives the photo members to the drawing in the order of the photo, with a wedding couple first', () => {
    const life = lifeOf(DEMO_FAMILY)
    for (const photo of DEMO_FAMILY.photos ?? []) {
      expect(membersOf(photo, DEMO_FAMILY, life).map((m) => m.key), photo.id).toEqual(photo.people)
      if (photo.occasion.en === 'wedding') {
        const [a, b] = photo.people
        expect(DEMO_FAMILY.unions.some((u) => (u.a === a && u.b === b) || (u.a === b && u.b === a)), `${photo.id} couple`).toBe(true)
      }
    }
  })

  it('belong to people of the family', () => {
    for (const key of Object.keys(TEXTS)) expect(personKeys.has(key), key).toBe(true)
  })

  it('mention people of the family, show photos of the family, and point back only to earlier pages', () => {
    for (const [key, text] of Object.entries(TEXTS)) {
      const earlier = new Set<string>()
      for (const page of text.pages) {
        expect(page.parent === undefined || earlier.has(page.parent), `${key} ${page.id}`).toBe(true)
        earlier.add(page.id)
        for (const lang of ['en', 'ru'] as const)
          for (const b of page.blocks[lang] as Block[]) {
            if ('img' in b) expect(photoIds.has(b.img), `${key} shows ${b.img}`).toBe(true)
            if ('p' in b) for (const x of b.p as Inline[]) if (typeof x !== 'string') expect(personKeys.has(x.m), `${key} mentions ${x.m}`).toBe(true)
          }
      }
    }
  })

  it('every person has a biography page, first in the words, in both languages', () => {
    for (const p of DEMO_FAMILY.people) {
      const bio = TEXTS[p.key]?.pages[0]
      expect(bio, `${p.key} has no text`).toBeTruthy()
      expect(bio!.title.en, `${p.key} title en`).not.toBe('')
      expect(bio!.title.ru, `${p.key} title ru`).not.toBe('')
      expect(bio!.blocks.en.length, `${p.key} blocks en`).toBeGreaterThan(0)
      expect(bio!.blocks.ru.length, `${p.key} blocks ru`).toBeGreaterThan(0)
    }
  })
})

// Last in the file: it adds an English family to an archive that already holds both, so it must not run before them.
describe('the demo limits under the default caps', () => {
  it('loads a demo copy with the default people and storage limits', async () => {
    const before = (await archiveHolds()).persons
    await withEnv({ FOLKBRANCH_DEMO: '1', DEMO_PEOPLE: undefined, DEMO_STORAGE_MB: undefined, DEMO_UPLOAD_MB: undefined }, () => loadDemo(owner.userId, owner.name, 'en'))
    expect((await archiveHolds()).persons - before).toBe(DEMO_FAMILY.people.length)
  }, LOAD_TIMEOUT)
})
