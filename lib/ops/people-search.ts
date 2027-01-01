// What the search looks through for each person, seen as this person is allowed to see it.
import { factWords } from '../fact-kinds'
import { searchStamp, getDb, schema } from '../db'
import { blocksToMarkdown } from '../markdown'
import { buildIndex, search, type SearchDoc, type SearchField, type SearchIndex, type SearchResult } from '../search/engine'
import { normal } from '../search/words'
import { placeWords } from '../places'
import { personName, shownTags, type Lang, type Person, type Place, type Sex } from '../types'
import { listPlaces } from './places'
import { archiveLang, say, tell, viewerLangNow } from './app-config'
import { isAgent, seesOnlyPublic, type Actor } from './core'
import { searchableMedia } from './media-read'
import { iterateReadablePages } from './pages'
import { getGraph } from './people'
import { listStories } from './story-content'

/** A web address is full of letters and numbers nobody means: "1" would find every page with a link. */
const noLinks = (text: string) => text.replace(/\b(?:https?:\/\/|www\.)\S+/gi, ' ').replace(/\s+/g, ' ').trim()
const plain = (markdown: string) => noLinks(markdown.replace(/!?\[([^\]]*)\]\([^)]*\)/g, (_, label: string) => label).replace(/[#*_`>]+/g, ' ')).replace(/(^|\s)@/g, '$1').replace(/\s+/g, ' ').trim()

function personFields(p: Person, places: Place[]): SearchField[] {
  const field = (key: string, label: string, raw: string, weight: number, target?: string, refId?: string): SearchField[] => {
    const text = noLinks(raw)
    return text ? [{ key, label: tell(label), text, tab: 'details', weight, target, refId }] : []
  }
  const shown = new Set([p.givenName, p.surname, p.patronymic, p.maidenName, p.birthDate, p.birthPlace, p.deathDate, p.deathPlace].map(normal))
  return [
    ...field('givenName', 'Given name', p.givenName, 1),
    ...field('surname', 'Surname', p.surname, 1),
    ...field('patronymic', 'Patronymic', p.patronymic, 0.9, 'f-patronymic'),
    ...field('maidenName', 'Maiden name', p.maidenName, 0.9),
    ...field('otherNames', 'Other names', p.otherNames, 0.85),
    ...field('birthDate', 'Birth', p.birthDate, 0.95, 'f-birth-date'),
    ...field('birthPlace', 'Birthplace', p.birthPlace, 0.8, 'f-birth-place'),
    ...field('deathDate', 'Death', p.deathDate, 0.95, 'f-death-date'),
    ...field('deathPlace', 'Place of death', p.deathPlace, 0.8, 'f-death-place'),
    ...field('tags', 'Groups', shownTags(p.tags).join(', '), 0.75),
    // Older and other names of the places, and what they belonged to: "Тверь" finds someone born in "Калинин".
    ...field('place', 'Place', [...new Set([p.birthPlace, p.deathPlace, ...p.facts.map((f) => f.place)].map((x) => placeWords(x, places)).join(' ').split(' '))].join(' '), 0.6, 'f-birth-place'),
    ...p.facts.flatMap((f) => field('fact', 'Facts', [f.kind, f.date, f.place, factWords(f)].filter(Boolean).join(', '), 0.7)),
    ...p.sources.flatMap((s) => field('source', 'Sources_plural', [s.title, s.ref, s.page].filter(Boolean).join(', '), 0.55, 'f-sources')),
    ...p.claims.flatMap((c) => field('claim', 'Another version', [shown.has(normal(c.value)) ? '' : c.value, c.reason].filter(Boolean).join(', '), 0.5)),
  ]
}

function buildDocs(actor: Actor): SearchDoc[] {
  const people = getGraph(actor).persons.filter((p) => !p.hidden)
  const places = listPlaces(actor)
  const docs = new Map(people.map((p): [string, SearchDoc] => [p.id, { id: p.id, fields: personFields(p, places) }]))
  for (const page of iterateReadablePages(actor)) {
    const doc = docs.get(page.personId)
    if (!doc) continue
    if (page.title) doc.fields.push({ key: 'pageTitle', label: tell('Biography'), text: page.title, tab: 'pages', weight: 0.6, refId: page.id, pageIcon: page.icon })
    // The Markdown's own mark is for programs: a person reading a snippet gets the word in the archive's language.
    const text = plain(blocksToMarkdown(JSON.parse(page.content)).replace(/\[not verified\]\(unverified:\)/g, () => say('not verified')))
    if (text) doc.fields.push({ key: 'page', label: tell('Biography'), text, tab: 'pages', weight: 0.5, refId: page.id, pageIcon: page.icon })
  }
  for (const m of searchableMedia(actor)) {
    const text = noLinks([m.caption, m.date, m.place].filter(Boolean).join(', '))
    if (!text) continue
    for (const personId of m.personIds) docs.get(personId ?? '')?.fields.push({ key: 'photo', label: tell('Photos_short'), text, tab: 'photos', weight: 0.5, refId: m.id })
  }
  // Someone's own words stay among people, as they do in the card.
  if (!isAgent(actor)) {
    const sp = schema.storyPeople
    const about = new Set(getDb().select({ id: sp.personId, role: sp.role }).from(sp).all().filter((r) => r.role === 'about').map((r) => r.id))
    for (const id of about) {
      const doc = docs.get(id)
      if (!doc) continue
      for (const s of listStories(actor, id)) {
        const text = noLinks([s.title, s.body, s.tellerName, s.toldOn].filter(Boolean).join('. '))
        if (text) doc.fields.push({ key: 'story', label: tell('Stories'), text, tab: 'stories', weight: 0.5, refId: s.id })
      }
    }
  }
  return [...docs.values()]
}

/** `names` is asked about only by "whose wife" questions, and is a second index in memory: it is made when first asked. */
interface Indexes { index: SearchIndex; names: () => SearchIndex }
const shared = globalThis as unknown as { __folkbranchSearch?: Indexes & { stamp: string } }
const NAME_KEYS = new Set(['givenName', 'surname', 'patronymic', 'maidenName', 'otherNames'])

/** Readers and links see less, so only the full view is kept between searches. */
function indexFor(actor: Actor): Indexes {
  const stamp = searchStamp()
  const full = !seesOnlyPublic(actor) && !actor.guest && !isAgent(actor)
  // The field labels read in the viewer's language, so a kept index belongs to one language too.
  const key = stamp && `${stamp}:${viewerLangNow()}`
  if (full && key && shared.__folkbranchSearch?.stamp === key) return shared.__folkbranchSearch
  const docs = buildDocs(actor)
  let names: SearchIndex | undefined
  const indexes = { index: buildIndex(docs), names: () => (names ??= buildIndex(docs.map((d) => ({ id: d.id, fields: d.fields.filter((f) => NAME_KEYS.has(f.key)) })))) }
  if (full && key) shared.__folkbranchSearch = { stamp: key, ...indexes }
  return indexes
}

type Who = (id: string) => string[]
const ROLES: [RegExp, 'parents' | 'children' | 'spouses' | 'siblings' | 'grandchildren' | 'grandparents', Sex | null, string][] = [
  [/^(жен[аыуе]|женой|супруга|супруги|wife)$/, 'spouses', 'F', 'wife'], [/^(муж|мужа|мужу|мужем|супруг|husband)$/, 'spouses', 'M', 'husband'],
  [/^(мать|матери|матерью|мама|мамы|маме|mother)$/, 'parents', 'F', 'mother'], [/^(отец|отца|отцу|отцом|папа|папы|father)$/, 'parents', 'M', 'father'], [/^(родители|родителей|родителя|родитель|parents)$/, 'parents', null, 'parent'],
  [/^(сын|сына|сыну|сыном|сыновья|son)$/, 'children', 'M', 'son'], [/^(дочь|дочери|дочка|дочки|дочерью|daughter)$/, 'children', 'F', 'daughter'], [/^(дети|детей|ребенок|ребенка|children)$/, 'children', null, 'child'],
  [/^(брат|брата|брату|братом|brother)$/, 'siblings', 'M', 'brother'], [/^(сестра|сестры|сестре|сестру|sister)$/, 'siblings', 'F', 'sister'],
  [/^(внучка|внучки|granddaughter)$/, 'grandchildren', 'F', 'granddaughter'], [/^(внук|внука|grandson)$/, 'grandchildren', 'M', 'grandson'],
  [/^(бабушка|бабушки|бабка|grandmother)$/, 'grandparents', 'F', 'grandmother'], [/^(дед|деда|дедушка|дедушки|grandfather)$/, 'grandparents', 'M', 'grandfather'],
]

/** The same relatives in Spanish and Catalan, as normal() leaves the words (germà as germa). Only an archive in either language reads them. */
const ROLES_ES_CA: typeof ROLES = [
  [/^(esposa|mujer|dona|muller)$/, 'spouses', 'F', 'wife'], [/^(esposo|marido|marit|espos|home)$/, 'spouses', 'M', 'husband'],
  [/^(madre|mare)$/, 'parents', 'F', 'mother'], [/^(padre|pare)$/, 'parents', 'M', 'father'], [/^(padres|pares)$/, 'parents', null, 'parent'],
  [/^(hijo|fill)$/, 'children', 'M', 'son'], [/^(hija|filla)$/, 'children', 'F', 'daughter'], [/^(hijos|fills)$/, 'children', null, 'child'],
  [/^(hermano|germa)$/, 'siblings', 'M', 'brother'], [/^(hermana|germana)$/, 'siblings', 'F', 'sister'],
  [/^(nieta|neta)$/, 'grandchildren', 'F', 'granddaughter'], [/^(nieto|net)$/, 'grandchildren', 'M', 'grandson'],
  [/^(abuela|avia)$/, 'grandparents', 'F', 'grandmother'], [/^(abuelo|avi)$/, 'grandparents', 'M', 'grandfather'],
]
/** "la esposa de Iván", "l'avi d'en Joan": [article] relative, de / del / d', [personal article] name. */
const OF_NAME = /^(?:(?:el|la|los|las|els|les)\s+|l')?(\p{L}+)\s+(?:del?\s+|d')(?:(?:en|na|el|la)\s+|l')?(.+)$/u

/** A language's relative words and, where the relative comes first, the shape of "wife of Ivan". Words are matched lower-cased
 *  but with their accents: in Portuguese only the accent tells a grandmother (avó) from a grandfather (avô). */
interface Asking { roles: typeof ROLES; of?: RegExp; lastRole?: boolean }
const role = (words: string, kind: (typeof ROLES)[number][1], sex: Sex | null, word: string): (typeof ROLES)[number] => [new RegExp(`^(${words})$`, 'u'), kind, sex, word]
const RELATIVES = (w: Record<'wife' | 'husband' | 'mother' | 'father' | 'parents' | 'son' | 'daughter' | 'children' | 'brother' | 'sister' | 'granddaughter' | 'grandson' | 'grandmother' | 'grandfather', string>): typeof ROLES => [
  role(w.wife, 'spouses', 'F', 'wife'), role(w.husband, 'spouses', 'M', 'husband'),
  role(w.mother, 'parents', 'F', 'mother'), role(w.father, 'parents', 'M', 'father'), role(w.parents, 'parents', null, 'parent'),
  role(w.son, 'children', 'M', 'son'), role(w.daughter, 'children', 'F', 'daughter'), role(w.children, 'children', null, 'child'),
  role(w.brother, 'siblings', 'M', 'brother'), role(w.sister, 'siblings', 'F', 'sister'),
  role(w.granddaughter, 'grandchildren', 'F', 'granddaughter'), role(w.grandson, 'grandchildren', 'M', 'grandson'),
  role(w.grandmother, 'grandparents', 'F', 'grandmother'), role(w.grandfather, 'grandparents', 'M', 'grandfather'),
]
/** Only an archive in the language reads its words, so a name never turns into a question in another. */
const ASKING: Partial<Record<Lang, Asking>> = {
  es: { roles: ROLES_ES_CA, of: OF_NAME },
  ca: { roles: ROLES_ES_CA, of: OF_NAME },
  uk: { roles: RELATIVES({ wife: 'дружина|дружину|дружини|жінка|жінку', husband: 'чоловік|чоловіка|чоловіку', mother: 'мати|матір|мама|мами|маму|матері', father: 'батько|батька|тато|тата', parents: 'батьки|батьків', son: 'син|сина|сини', daughter: 'донька|доньки|дочка|дочки|доньку|дочку', children: 'діти|дітей|дитина', brother: 'брат|брата', sister: 'сестра|сестри|сестру', granddaughter: 'онука|онуки|внучка|внучки', grandson: 'онук|онука|внук|внука', grandmother: 'бабуся|бабусі|баба|бабу', grandfather: 'дід|діда|дідусь|дідуся' }) },
  pl: { roles: RELATIVES({ wife: 'żona|żony|żonę|zona', husband: 'mąż|męża|maz', mother: 'matka|matki|mama|mamy', father: 'ojciec|ojca|tata|taty', parents: 'rodzice|rodziców', son: 'syn|syna|synowie', daughter: 'córka|córki|córkę|corka', children: 'dzieci|dziecko', brother: 'brat|brata', sister: 'siostra|siostry|siostrę', granddaughter: 'wnuczka|wnuczki', grandson: 'wnuk|wnuka', grandmother: 'babcia|babci|babka', grandfather: 'dziadek|dziadka' }) },
  de: { roles: RELATIVES({ wife: 'frau|ehefrau|gattin', husband: 'mann|ehemann|gatte', mother: 'mutter|mama', father: 'vater|papa', parents: 'eltern', son: 'sohn|söhne', daughter: 'tochter|töchter', children: 'kinder|kind', brother: 'bruder|brüder', sister: 'schwester|schwestern', granddaughter: 'enkelin|enkeltochter', grandson: 'enkel|enkelsohn', grandmother: 'großmutter|grossmutter|oma', grandfather: 'großvater|grossvater|opa' }), of: /^(?:(?:der|die|das)\s+)?([\p{L}-]+)\s+(?:von|des|der)\s+(?:(?:dem|der)\s+)?(.+)$/u, lastRole: true },
  fr: { roles: RELATIVES({ wife: 'femme|épouse|epouse', husband: 'mari|époux|epoux', mother: 'mère|mere|maman', father: 'père|pere|papa', parents: 'parents', son: 'fils', daughter: 'fille|filles', children: 'enfants|enfant', brother: 'frère|frere|frères', sister: 'sœur|soeur|sœurs', granddaughter: 'petite-fille', grandson: 'petit-fils', grandmother: 'grand-mère|grand-mere', grandfather: 'grand-père|grand-pere' }), of: /^(?:(?:le|la|les)\s+|l')?([\p{L}-]+)\s+(?:de\s+la\s+|de\s+l'|d'|de\s+|du\s+)(.+)$/u },
  it: { roles: RELATIVES({ wife: 'moglie', husband: 'marito', mother: 'madre|mamma', father: 'padre|papà|papa', parents: 'genitori', son: 'figlio', daughter: 'figlia', children: 'figli|figlie', brother: 'fratello', sister: 'sorella', granddaughter: 'nipote', grandson: 'nipote', grandmother: 'nonna', grandfather: 'nonno' }), of: /^(?:(?:il|la|lo|i|le|gli)\s+|l')?([\p{L}-]+)\s+(?:di\s+|del(?:la|lo)?\s+|dell'|d')(.+)$/u },
  'pt-BR': { roles: RELATIVES({ wife: 'esposa|mulher', husband: 'marido|esposo', mother: 'mãe|mae|mamãe', father: 'pai|papai', parents: 'pais', son: 'filho', daughter: 'filha', children: 'filhos|filhas', brother: 'irmão|irmao', sister: 'irmã|irma', granddaughter: 'neta', grandson: 'neto', grandmother: 'avó', grandfather: 'avô' }), of: /^(?:(?:o|a|os|as)\s+)?([\p{L}-]+)\s+(?:de\s+|do\s+|da\s+|d')(.+)$/u },
}

/** "жена Ивана" / "Ivan's wife": the relative's word and the rest, the name. Russian and English are read in any archive. */
function relationIn(query: string): { roles: (typeof ROLES)[number][]; name: string } | null {
  const raw = query.normalize('NFC').toLowerCase().replace(/’/g, "'").trim().replace(/\s+/g, ' ')
  const words = raw.split(' ')
  if (words.length < 2) return null
  const without = (i: number) => normal(words.filter((_, j) => j !== i).join(' '))
  const at = words.findIndex((w) => ROLES.some(([re]) => re.test(normal(w))))
  if (at >= 0) return { roles: [ROLES.find(([re]) => re.test(normal(words[at])))!], name: without(at) }
  const asking = ASKING[archiveLang()]
  if (!asking) return null
  const es = asking.roles === ROLES_ES_CA
  const named = (word: string) => asking.roles.filter(([re]) => re.test(es ? normal(word) : word))
  if (asking.of) {
    const m = (es ? normal(raw) : raw).match(asking.of)
    const roles = m ? named(m[1]) : []
    if (m && roles.length) return { roles, name: normal(m[2]) }
    // German also says "Ivans Frau": the name in its genitive, the relative last.
    const last = named(words[words.length - 1])
    return asking.lastRole && last.length ? { roles: last, name: without(words.length - 1) } : null
  }
  const found = words.findIndex((w) => named(w).length)
  return found >= 0 ? { roles: named(words[found]), name: without(found) } : null
}

/** The name as typed, then as its nominative may read: Polish and German decline names in Latin letters, where the search's
 *  own case endings (Cyrillic) do not reach, and Ukrainian changes a vowel inside some given names when declined. */
function nameForms(name: string): string[] {
  const lang = archiveLang()
  const forms = (word: string): string[] => {
    if (lang === 'de') return /(s|')$/.test(word) ? [word.replace(/'?s$|'$/, '')] : []
    if (lang === 'uk') return /о[бвгджзклмнпрстфхцчшщ]а$/.test(word) ? [word.replace(/о(.)а$/, 'і$1')] : []
    if (lang !== 'pl') return []
    const rules: [RegExp, string][] = [[/skiego$/, 'ski'], [/ckiego$/, 'cki'], [/skiej$/, 'ska'], [/ckiej$/, 'cka'], [/ego$/, 'y'], [/ii$/, 'ia'], [/ji$/, 'ja'], [/ej$/, 'a'], [/ka$/, 'ek'], [/ła$/, 'eł'], [/y$/, 'a'], [/i$/, 'a'], [/i$/, 'ia'], [/a$/, '']]
    return rules.filter(([re]) => re.test(word)).map(([re, to]) => word.replace(re, to))
  }
  let out = ['']
  for (const word of name.split(' ')) out = out.flatMap((head) => [word, ...forms(word)].map((w) => `${head} ${w}`.trim())).slice(0, 40)
  return out
}

/** "жена Ивана": finds Ivan, then answers with his wife. */
function byRelation(actor: Actor, names: Indexes['names'], query: string): SearchResult[] {
  const asked = relationIn(query)
  if (!asked) return []
  for (const name of nameForms(asked.name)) {
    const sure = search(names(), name, 10, archiveLang()).filter((r) => !r.partial)
    const found = sure.length ? relativesOf(actor, sure, asked.roles) : []
    if (found.length) return found
  }
  return []
}

/** The relatives of those found, in the roles the word names ("nipote" is a grandchild of either sex). */
function relativesOf(actor: Actor, sure: SearchResult[], roles: (typeof ROLES)[number][]): SearchResult[] {
  const g = getGraph(actor)
  const people = new Map(g.persons.filter((p) => !p.hidden).map((p) => [p.id, p]))
  const parents: Who = (id) => g.parentChild.filter((l) => l.childId === id).map((l) => l.parentId)
  const children: Who = (id) => g.parentChild.filter((l) => l.parentId === id).map((l) => l.childId)
  const related: Record<(typeof ROLES)[number][1], Who> = {
    parents, children,
    spouses: (id) => g.unions.flatMap((u) => (u.aId === id ? [u.bId] : u.bId === id ? [u.aId] : [])),
    siblings: (id) => parents(id).flatMap(children).filter((c) => c !== id),
    grandchildren: (id) => children(id).flatMap(children),
    grandparents: (id) => parents(id).flatMap(parents),
  }
  const out = new Map<string, SearchResult>()
  for (const base of sure) {
    const baseName = personName(people.get(base.personId)!)
    for (const [, kind, sex, word] of roles) {
      for (const id of related[kind](base.personId)) {
        const p = people.get(id)
        if (!p || (sex && p.sex !== sex) || out.has(id)) continue
        const text = `${tell(word)}: ${baseName}`
        out.set(id, { personId: id, score: 3 + base.score, partial: false, terms: [baseName], matches: [{ key: 'relation', label: tell('Family'), tab: 'family', text, ranges: [[0, text.length]] }] })
      }
    }
  }
  return [...out.values()]
}

export function searchPeople(actor: Actor, query: string, limit = 30): SearchResult[] {
  const { index, names } = indexFor(actor)
  const related = byRelation(actor, names, query)
  const found = search(index, query, limit, archiveLang())
  if (!related.length) return found
  // The answer to "whose wife" comes alone, with only what really has all the words after it.
  const seen = new Set(related.map((r) => r.personId))
  return [...related, ...found.filter((r) => !r.partial && !seen.has(r.personId))].slice(0, limit)
}

