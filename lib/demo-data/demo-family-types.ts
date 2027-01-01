// The demo family as plain tables, one language-neutral row per fact of the family.
// Only types: lib/demo-data/demo-family.ts imports this file as `import type`, so plain node can load the data.
// Dates are text: 'YYYY', 'YYYY-MM' or 'YYYY-MM-DD', with a leading '~' when approximate; '' means unknown (or, for a death, living).
// Place keys and person keys are the links; the Russian and English versions share them and differ only in the names.

/** The two archive languages the demo ships in. */
export type Lang = 'en' | 'ru'

/** The fact kinds, under the Russian keys the app stores. */
export type FactKind = 'Профессия' | 'Образование' | 'Место жительства' | 'Воинская служба'

/** One place. The same key is the same place in both languages; its parent is another place key, '' for a country. */
export type PlaceRow = {
  /** Stable id used by people, unions, facts and photos. */
  key: string
  /** The level: a country, a region inside it, or a city inside a region (or directly in a country). */
  kind: 'country' | 'region' | 'city'
  /** Key of the place this one sits in; '' for a country. A parent comes before its children in the list. */
  parent: string
  /** The words of the place in each language, with its point on the map. */
  names: Record<Lang, PlaceName>
}

/** A place's name in one language. */
export type PlaceName = {
  /** The name the reader sees. */
  name: string
  /** Latitude of the point on the map, null when there is none. */
  lat: number | null
  /** Longitude of the point on the map, null when there is none. */
  lon: number | null
  /** A former or other name, with the years it was used (for example Kalinin for Tver, 1931–1990). */
  other?: { name: string; years: string }
}

/** One person's name in one language. */
export type PersonNames = {
  /** The given name (always required). */
  given: string
  /** The patronymic (Russian only; English has none). */
  patronymic?: string
  /** The surname as it is carried now (the husband's for a married woman). */
  surname: string
  /** The birth surname of a woman (her father's surname, when known). */
  maiden?: string
  /** A nickname, which may stand in for a missing surname. */
  nick?: string
}

/** One person. Links are keys; a parent link is the same in both languages. */
export type PersonRow = {
  /** Stable id used by every link in the tables. */
  key: string
  /** The sex, which decides the endings of the Russian names and whether a parent is father or mother. */
  sex: 'M' | 'F'
  /** Birth date text, '' when unknown. */
  birth: string
  /** Death date text, '' when the person is living. */
  death: string
  /** Key of the place of birth, '' when unknown. */
  birthPlace: string
  /** Key of the place of death, '' when unknown or living. */
  deathPlace: string
  /** Key of the father, when known. */
  father?: string
  /** Key of the mother, when known. */
  mother?: string
  /** 'birth' for a birth child; 'adopted' when the parents took the child in. */
  parentKind: 'birth' | 'adopted'
  /** How sure the family is of the parent links: documented, told by the family, or assumed. */
  certainty: 'documented' | 'family' | 'assumed'
  /** The names in each language. */
  names: Record<Lang, PersonNames>
}

/** A marriage or a partnership between two people. */
export type UnionRow = {
  /** Key of one partner. */
  a: string
  /** Key of the other partner. */
  b: string
  /** 'marriage' for a marriage, 'partners' for living together without one. */
  kind: 'marriage' | 'partners'
  /** Start date text ('' when unknown). */
  date: string
  /** Key of the place of the start, '' when unknown. */
  place: string
  /** End date text; '' when the union has no end recorded. */
  endDate: string
  /** How it ended: 'divorce', 'death' of a partner, or '' when it did not end. */
  endKind: 'divorce' | 'death' | ''
}

/** One event of a life: a job, an education, a residence or a military service. */
export type FactRow = {
  /** Key of the person. */
  person: string
  /** The kind, under the stored Russian key. */
  kind: FactKind
  /** Date text ('' when unknown). */
  date: string
  /** Key of the place, '' when unknown. */
  place: string
  /** The words of the event in each language ('' when there is nothing to say). */
  note: Record<Lang, string>
}

/** A genogram marker on one person: a catalogue id from lib/genogram-catalogue.ts, with years and a note in each language. */
export type MarkerRow = {
  /** Key of the person. */
  person: string
  /** A catalogue marker id. */
  kind: string
  from?: string
  to?: string
  /** What the marker says about this person, in each language ('' when nothing). */
  note: Record<Lang, string>
}

/** A photo of the family (optional; a later wave fills it). */
export type PhotoRow = {
  /** Stable id of the photo. */
  id: string
  /** The year it was taken, as text. */
  year: string
  /** Key of the place it was taken, '' when unknown. */
  place: string
  /** What was happening, in each language. */
  occasion: Record<Lang, string>
  /** The caption in each language. */
  caption: Record<Lang, string>
  /** Keys of the people shown. */
  people: string[]
}

/** The whole demo family. */
export type DemoFamilyData = {
  /** Key of the person the tree starts from; everyone must be reachable from it. */
  root: string
  /** Every place, parents before children. */
  places: PlaceRow[]
  /** Every person. */
  people: PersonRow[]
  /** Every marriage or partnership. */
  unions: UnionRow[]
  /** Every event of every life. */
  facts: FactRow[]
  /** Photos, when there are any. */
  photos?: PhotoRow[]
  /** Genogram markers: roles, history and losses, a few on purpose so the demo shows them. */
  markers?: MarkerRow[]
}
