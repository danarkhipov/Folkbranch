// A fictional family, so the app can be tried without real data.
// The structure is lib/demo-data/demo-family.ts, portraits are in scripts/demo-portraits, group scenes in lib/demo-data/demo-art.ts, and the words are lib/demo-data/demo-text.ts.
import { readFile } from 'node:fs/promises'
import { PORTRAIT_YEARS } from './demo-data/demo-portraits'
import { count, sum } from 'drizzle-orm'
import { groupJpeg, groupScene, type Look, type SceneKind } from './demo-data/demo-art'
import { getDb, schema } from './db'
import { demoOn, demoPeople, demoStorageBytes } from './demo-mode'
import localDe from './demo-data/local/de.json'
import localFr from './demo-data/local/fr.json'
import localIt from './demo-data/local/it.json'
import localPt from './demo-data/local/pt-BR.json'
import localPl from './demo-data/local/pl.json'
import localUk from './demo-data/local/uk.json'
import { DEMO_FAMILY } from './demo-data/demo-family'
import type { DemoFamilyData, FactRow, Lang as FamilyLang, PersonRow, PhotoRow, UnionRow } from './demo-data/demo-family-types'
import localA from './demo-data/demo-local-a.json'
import localB from './demo-data/demo-local-b.json'
import localC from './demo-data/demo-local-c.json'
import factsTable from './demo-data/demo-local-facts.json'
import { TEXTS } from './demo-data/demo-text'
import type { Bi, Block, Inline, Texts } from './demo-data/demo-text-types'
import { type Actor, mutate, newId } from './ops/core'
import { addParent, addUnion, insertPerson } from './ops/people'
import { insertPage } from './ops/pages'
import { discardUpload, storeUpload, type StoredUpload } from './ops/media'
import { translate } from './i18n'
import { fullName, type Box, type Lang, type Reliability, type UnionEnd, type UnionKind } from './types'

/** The visible words of a mention: the hand-written case form in Russian, else the nominative full name. The link is the person's id, never this label. */
export const mentionLabel = (x: { as?: string }, lang: Lang, nominative: string): string => ((lang === 'ru' || lang === 'uk' || lang === 'pl') && x.as ? x.as : nominative)

const SUMMARY = { ru: 'Демо-семья', en: 'Demo family', es: 'Familia de ejemplo', ca: 'Família d’exemple' }
/** The Whitlock family in the other languages: the same people, photos and dates, with their own words (lib/demo-data/local). */
type DemoLocal = {
  summary: string
  /** Fact and marker notes, captions, places and tags, by their English. */
  terms: Record<string, string>
  texts: Record<string, LocalText>
  /** Given name, surname, maiden name and nickname, where the language writes them in its own letters. */
  names?: Record<string, string[]>
}
const LOCAL: Partial<Record<Lang, DemoLocal>> = { de: localDe, fr: localFr, it: localIt, 'pt-BR': localPt, pl: localPl, uk: localUk }

type LocalText = { note?: string; pages: { title: string; blocks: Block[] }[] }
const localized: Record<string, Record<'es' | 'ca', LocalText>> = { ...localA, ...localB, ...localC }
const terms: Record<string, Record<'es' | 'ca', string>> = factsTable


/** The kinds the Places screen stores for each level of a place. */
const PLACE_KIND: Record<'country' | 'region' | 'city', string> = { country: 'Страна', region: 'Область', city: 'Город' }

/** How a union ended, in the words the app stores. */
const UNION_END: Record<UnionRow['endKind'], UnionEnd> = { '': '', divorce: 'divorced', death: 'widowed' }

/**
 * The drawn scene of each photo, by its occasion. The occasion is written in both languages; the first row whose
 * pattern matches the two of them together decides. Anything else is drawn in a yard.
 */
export const SCENE_OF_OCCASION: [pattern: RegExp, scene: SceneKind][] = [
  [/wedding|свадьб/, 'wedding'],
  [/portrait|портрет/, 'studio'],
  [/holiday|отдых|каникул|праздник/, 'harbor'],
  [/reunion|встреч|dinner|обед/, 'table'],
  [/house|дом/, 'house'],
  [/school|школ/, 'school'],
  [/station|вокзал|farewell|проводы/, 'station'],
]
export const sceneOf = (photo: PhotoRow): SceneKind => {
  const occasion = `${photo.occasion.en} ${photo.occasion.ru}`.toLowerCase()
  return SCENE_OF_OCCASION.find(([pattern]) => pattern.test(occasion))?.[1] ?? 'yard'
}

/** A birth year when the family wrote none and no child gives one: the year is a guess, and the portrait is drawn so. */
const GUESSED_BIRTH = 1950
const LAST_YEAR = 2024
// Square portraits are already framed for the avatar.
const AVATAR_CROP = { x: 0, y: 0, w: 1, h: 1 }

/** How many pictures are drawn at once. */
const DRAWING = 6

/** Runs `fn` over the items, `n` at a time, and returns the results in the order of the items. */
async function inPool<T, R>(items: T[], n: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length)
  let next = 0
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (next < items.length) {
      const i = next++
      out[i] = await fn(items[i])
    }
  }))
  return out
}

const yearOf = (text: string) => {
  const m = /\d{4}/.exec(text)
  return m ? Number(m[0]) : null
}

/** The years a person was alive by the family's dates: the birth year (guessed from a child when unknown) and the last year. */
export function lifeOf(data: DemoFamilyData) {
  const childBirths = new Map<string, number[]>()
  for (const child of data.people) for (const parent of [child.father, child.mother]) {
    const y = yearOf(child.birth)
    if (parent && y) childBirths.set(parent, [...(childBirths.get(parent) ?? []), y])
  }
  return new Map(data.people.map((p): [string, { birth: number; last: number }] => {
    const birth = yearOf(p.birth) ?? (childBirths.has(p.key) ? Math.min(...childBirths.get(p.key)!) - 28 : GUESSED_BIRTH)
    const last = Math.max(birth, yearOf(p.death) ?? LAST_YEAR)
    return [p.key, { birth, last }]
  }))
}

/** Clamps a face box into the photo, so that every tag lies inside [0, 1]. */
function clampBox(f: { x: number; y: number; w: number; h: number }) {
  const x0 = Math.min(1, Math.max(0, f.x)), y0 = Math.min(1, Math.max(0, f.y))
  const x1 = Math.min(1, Math.max(0, f.x + f.w)), y1 = Math.min(1, Math.max(0, f.y + f.h))
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
}

/**
 * The family branch each person is tagged with, by the English birth surname (the maiden name when there is one).
 * A birth surname not listed here gets no branch tag.
 */
export const BRANCH_TAGS: Record<string, Bi<string>> = {
  Whitlock: { en: 'Whitlock', ru: 'Соколовы' },
  Lowell: { en: 'Lowell', ru: 'Лебедевы' },
  Bell: { en: 'Bell', ru: 'Беловы' },
  Harlan: { en: 'Harlan', ru: 'Орловы' },
  Frost: { en: 'Frost', ru: 'Морозовы' },
  McLeod: { en: 'McLeod', ru: 'Келлеры' },
  Kim: { en: 'Kim', ru: 'Ким' },
  Pankov: { en: 'Pankov', ru: 'Панковы' },
  Gorin: { en: 'Gorin', ru: 'Горины' },
  Ivanov: { en: 'Ivanov', ru: 'Ивановы' },
}
/** A service in one of the two world wars is tagged Front; any other military service, Service. */
export const FRONT_TAG: Bi<string> = { en: 'Front', ru: 'Фронт' }
export const SERVICE_TAG: Bi<string> = { en: 'Service', ru: 'Служба' }
const FRONT_YEARS: [from: number, to: number][] = [[1914, 1918], [1941, 1945]]
/** How far a family's word for a document's reliability goes, by how sure the family is of the person's record. */
const RELIABILITY: Record<PersonRow['certainty'], Reliability> = { documented: 'copy', family: 'witness', assumed: 'hearsay' }

/** The tags of one person: the branch and, when there is one, the military service (Front or Service). */
export function tagsOf(p: PersonRow, facts: FactRow[], demo: FamilyLang): string[] {
  const branch = BRANCH_TAGS[p.names.en.maiden || p.names.en.surname]
  const years = facts.filter((f) => f.person === p.key && f.kind === 'Воинская служба').map((f) => yearOf(f.date)).filter((y): y is number => y !== null)
  const front = years.some((y) => FRONT_YEARS.some(([from, to]) => y >= from && y <= to))
  const service = years.length ? (front ? FRONT_TAG : SERVICE_TAG) : null
  return [branch?.[demo], service?.[demo]].filter((t): t is string => !!t)
}

/** The members of a photo, in the order of its `people` list: the drawing takes them in that order (a couple first, in a wedding). */
export function membersOf(photo: PhotoRow, data: DemoFamilyData, life: Map<string, { birth: number; last: number }>): Look[] {
  const year = yearOf(photo.year)!
  const byKey = new Map(data.people.map((p) => [p.key, p]))
  return photo.people.map((key) => ({ key, sex: byKey.get(key)!.sex, age: Math.max(0, year - life.get(key)!.birth), year }))
}

/**
 * Refuses the words before anything is stored: a person, photo or parent page that is not in the family, a page id written
 * twice, a parent that is not an earlier page of the same person.
 */
export function checkTexts(texts: Texts, data: DemoFamilyData) {
  const people = new Set(data.people.map((p) => p.key))
  const photos = new Set((data.photos ?? []).map((p) => p.id))
  for (const [key, text] of Object.entries(texts)) {
    if (!people.has(key)) throw new Error(`the demo text names ${key}, who is not in the family`)
    const earlier = new Set<string>()
    for (const page of text.pages) {
      if (earlier.has(page.id)) throw new Error(`the demo text of ${key} has the page ${page.id} twice`)
      if (page.parent !== undefined && !earlier.has(page.parent)) throw new Error(`the demo text of ${key}: page ${page.id} is under ${page.parent}, which is not an earlier page of ${key}`)
      earlier.add(page.id)
      for (const lang of ['en', 'ru'] as const)
        for (const b of page.blocks[lang]) {
          if ('img' in b && !photos.has(b.img)) throw new Error(`the demo text of ${key} shows photo ${b.img}, which the family does not have`)
          if ('p' in b) for (const x of b.p) if (typeof x !== 'string' && !people.has(x.m)) throw new Error(`the demo text of ${key} mentions ${x.m}, who is not in the family`)
        }
    }
  }
}

const megabytes = (bytes: number) => (bytes / 1048576).toFixed(1)

/** On a demo copy, the family must fit in the people the copy holds. Checked before any picture is drawn. */
function checkDemoPeopleRoom(people: number) {
  if (!demoOn()) return
  const held = getDb().select({ n: count() }).from(schema.persons).get()?.n ?? 0
  if (held + people > demoPeople()) throw new Error(`The demo family has ${people} people, and this demo copy holds ${Math.max(0, demoPeople() - held)} more (up to ${demoPeople()} in all).`)
}

/** On a demo copy, the pictures must fit in the storage the copy has left. Checked before any picture is stored. */
function checkDemoBytesRoom(bytes: number) {
  if (!demoOn()) return
  const used = Number(getDb().select({ n: sum(schema.media.size) }).from(schema.media).get()?.n ?? 0)
  const room = Math.max(0, demoStorageBytes() - used)
  if (bytes > room) throw new Error(`The demo family's pictures take ${megabytes(bytes)} MB, and this demo copy has ${megabytes(room)} MB of room left (up to ${megabytes(demoStorageBytes())} MB in all).`)
}

/** The ids the load gave the family's records, by their keys in DEMO_FAMILY (so a test can find each one). */
export type DemoIds = { people: Map<string, string>; places: Map<string, string>; photos: Map<string, string> }

/**
 * Writes the demo family into this archive, in the language given. Returns the ids of what it wrote.
 * Either all of it is written, or nothing: the limits and the words are checked first, and when the build fails every
 * picture stored so far is removed (the rows are one change, which is not written when it fails).
 */
export async function loadDemo(userId: string, name: string, lang: Lang): Promise<DemoIds> {
  checkTexts(TEXTS, DEMO_FAMILY)
  checkDemoPeopleRoom(DEMO_FAMILY.people.length)
  const stored: string[] = []
  try {
    return await buildDemo(userId, name, lang, stored)
  } catch (e) {
    for (const id of stored) await discardUpload(id)
    throw e
  }
}

async function buildDemo(userId: string, name: string, lang: Lang, stored: string[]): Promise<DemoIds> {
  const actor: Actor = { userId, name, role: 'owner', personId: null }
  // The Whitlocks share the same photos, dates and places in every language but Russian, which has its own family.
  const locale = lang === 'es' || lang === 'ca' ? lang : null
  const local = LOCAL[lang]
  const label = (value: string) => (locale ? terms[value]?.[locale] : local?.terms[value]) ?? value
  const localText = (key: string): LocalText | undefined => locale ? localized[key][locale] : local?.texts[key]
  const demo: FamilyLang = lang === 'ru' ? 'ru' : 'en'
  const data = DEMO_FAMILY
  const life = lifeOf(data)
  const personByKey = new Map(data.people.map((p) => [p.key, p]))
  const placeByKey = new Map(data.places.map((pl) => [pl.key, pl]))
  const placeName = (key: string) => (key ? label(placeByKey.get(key)!.names[demo].name) : '')
  const namesOf = (p: PersonRow) => {
    const [given, surname, maiden, nick] = local?.names?.[p.key] ?? []
    return given ? { ...p.names[demo], given, surname, maiden: maiden || undefined, nick: nick || undefined } : p.names[demo]
  }
  // The full name the page's language writes: with the patronymic where that language has one.
  const personName = (key: string) => {
    const n = namesOf(personByKey.get(key)!)
    return fullName({ givenName: n.given, surname: n.surname, patronymic: n.patronymic ?? '' }, demo)
  }

  // The pictures are drawn a few at a time, then stored one after another (the app makes an upload's copies one at a time too).
  // The rows are written in one change below.
  const portraitPictures = await inPool(data.people, DRAWING, async (p) => {
    const { birth, last } = life.get(p.key)!
    const year = PORTRAIT_YEARS[p.key]
    if (!Number.isInteger(year) || year < birth || year > last) throw new Error(`Invalid portrait year for ${p.key}`)
    const bytes = await readFile(`scripts/demo-portraits/${p.key}.webp`)
    return { key: p.key, year, name: `${personName(p.key)}.webp`, bytes }
  })
  const photoPictures = await inPool(data.photos ?? [], DRAWING, async (photo) => {
    const members = membersOf(photo, data, life)
    const scene = groupScene(sceneOf(photo), yearOf(photo.year)!, members)
    return { id: photo.id, name: `${photo.id}.jpg`, jpeg: await groupJpeg(scene), faces: scene.faces.map((f) => ({ person: members[f.index].key, box: clampBox(f) })) }
  })
  // The room is known now, before any picture is stored: the storage cap counts the stored bytes, and a picture kept
  // here is not in the archive yet, so the cap cannot see the pictures of this load one by one.
  checkDemoBytesRoom(portraitPictures.reduce((n, pic) => n + pic.bytes.length, 0) + photoPictures.reduce((n, pic) => n + pic.jpeg.length, 0))
  const portraits = new Map<string, { media: StoredUpload; year: number }>()
  for (const { key, year, name, bytes } of portraitPictures) {
    const media = await storeUpload(bytes, name, userId)
    stored.push(media.id)
    portraits.set(key, { media, year })
  }
  const photos = new Map<string, { media: StoredUpload; faces: { person: string; box: Box }[] }>()
  for (const { id, name, jpeg, faces } of photoPictures) {
    const media = await storeUpload(jpeg, name, userId)
    stored.push(media.id)
    photos.set(id, { media, faces })
  }

  // The words, as the app's blocks. A mention needs the person's record, and an image the photo's stored file.
  const inline = (x: Inline, ids: Map<string, string>) => {
    if (typeof x === 'string') return { type: 'text', text: x, styles: {} }
    if (!ids.has(x.m)) throw new Error(`the demo text mentions ${x.m}, who is not in the family`)
    return { type: 'mention', props: { personId: ids.get(x.m)!, label: mentionLabel(x, lang, personName(x.m)) } }
  }
  const mediaOfPhoto = (id: string) => {
    const photo = photos.get(id)
    if (!photo) throw new Error(`the demo text shows photo ${id}, which the family does not have`)
    return photo.media.id
  }
  const block = (b: Block, ids: Map<string, string>) => {
    if ('h' in b) return { type: 'heading', props: { level: 2 }, content: [{ type: 'text', text: b.h, styles: {} }] }
    if ('p' in b) return { type: 'paragraph', content: b.p.map((x) => inline(x, ids)) }
    if ('q' in b) return { type: 'quote', content: [{ type: 'text', text: b.q, styles: {} }] }
    return { type: 'image', props: { url: `/api/v1/media/${mediaOfPhoto(b.img)}/file?size=medium`, caption: b.caption ?? '', previewWidth: 520 } }
  }

  return mutate(actor, { summary: local?.summary ?? SUMMARY[locale ?? demo] }, (c) => {
    // Places the way the Places screen saves them, so the cards' words find their points on the map.
    const placeIds = new Map<string, string>()
    for (const pl of data.places) {
      const id = newId()
      const names = pl.names[demo]
      c.insert('places', { id, name: label(names.name), kind: PLACE_KIND[pl.kind], parentId: pl.parent ? placeIds.get(pl.parent)! : null, otherNames: JSON.stringify(names.other ? [{ name: names.other.name, years: names.other.years }] : []), lat: names.lat, lon: names.lon, note: '', updatedAt: Date.now() })
      placeIds.set(pl.key, id)
    }

    const ids = new Map<string, string>()
    for (const p of data.people) {
      const n = namesOf(p)
      const facts = data.facts.filter((f) => f.person === p.key).map((f) => ({ kind: translate(lang, f.kind), date: f.date, place: placeName(f.place), note: label(f.note[demo]) }))
      // The nickname goes in the field the app shows as "nickname, baptismal name". The person's note is kept as a source of the record.
      const note = TEXTS[p.key]?.note
      const sources = note ? [{ id: newId(), title: localText(p.key)?.note ?? note[demo], ref: '', page: '', url: '', reliability: RELIABILITY[p.certainty] }] : []
      const id = insertPerson(c, {
        givenName: n.given, surname: n.surname, maidenName: n.maiden ?? '', patronymic: n.patronymic ?? '', otherNames: n.nick ?? '', sex: p.sex,
        birthDate: p.birth, birthPlace: placeName(p.birthPlace), deathDate: p.death, deathPlace: placeName(p.deathPlace), certainty: p.certainty, facts,
        tags: tagsOf(p, data.facts, demo).map(label), sources,
        markers: (data.markers ?? []).filter((m) => m.person === p.key).map((m) => ({ id: newId(), kind: m.kind, ...(m.from ? { from: m.from } : {}), ...(m.to ? { to: m.to } : {}), ...(m.note[demo] ? { note: label(m.note[demo]) } : {}) })),
      })
      ids.set(p.key, id)
    }
    // A child of adoptive parents is linked with that kind; the link is as sure as the child's record.
    for (const p of data.people)
      for (const parent of [p.father, p.mother])
        if (parent) addParent(c, ids.get(parent)!, ids.get(p.key)!, p.parentKind, p.certainty)
    for (const u of data.unions)
      addUnion(c, ids.get(u.a)!, ids.get(u.b)!, (u.kind === 'partners' ? 'civil' : 'marriage') as UnionKind, u.date, u.endDate, placeName(u.place), undefined, UNION_END[u.endKind])

    // Each portrait is a picture of its person, the way an upload of a card's picture is stored, and the avatar.
    for (const p of data.people) {
      const { media, year } = portraits.get(p.key)!
      c.insert('media', { ...media, date: String(year) })
      c.insert('mediaTags', { id: newId(), mediaId: media.id, personId: ids.get(p.key)! })
      c.update('persons', ids.get(p.key)!, { avatarMediaId: media.id, avatarCrop: JSON.stringify(AVATAR_CROP), updatedAt: Date.now() })
    }

    // Each photo with its caption, date and place, and a tag for each face the drawing found.
    for (const photo of data.photos ?? []) {
      const { media, faces } = photos.get(photo.id)!
      c.insert('media', { ...media, caption: label(photo.caption[demo]), date: photo.year, place: placeName(photo.place) })
      for (const f of faces) c.insert('mediaTags', { id: newId(), mediaId: media.id, personId: ids.get(f.person)!, ...f.box })
    }

    // The words: each person's pages, the biography first. A parent page is written before the pages under it.
    for (const [key, text] of Object.entries(TEXTS)) {
      const personId = ids.get(key)
      if (!personId) throw new Error(`the demo text names ${key}, who is not in the family`)
      const pageIds = new Map<string, string>()
      text.pages.forEach((page, i) => {
        const translation = localText(key)?.pages[i]
        const id = insertPage(c, {
          personId,
          title: translation ? translation.title : page.title[demo],
          icon: page.icon,
          parentPageId: page.parent ? pageIds.get(page.parent)! : null,
          position: i + 1,
          content: (translation ? translation.blocks : page.blocks[demo]).map((b) => block(b, ids)),
        })
        pageIds.set(page.id, id)
      })
    }
    return { people: ids, places: placeIds, photos: new Map([...photos].map(([id, p]) => [id, p.media.id])) }
  })
}
