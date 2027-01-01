// What a family tree file is read into: GEDCOM and Gramps XML give the same shape.
import type { Certainty, Fact, MarkerVisibility, PlaceName, Source } from './types'

export interface ImportedPerson {
  xref: string
  givenName: string
  surname: string
  maidenName: string
  patronymic: string
  otherNames: string
  sex: 'M' | 'F' | 'U'
  birthDate: string
  birthPlace: string
  deathDate: string
  deathPlace: string
  dead: boolean
  /** RESN confidential or privacy: the family meant it kept from outsiders. */
  keepPrivate: boolean
  noChildren: boolean
  neverMarried: boolean
  /** Best QUAY among citations of the person's name, birth and death; null when none gives one. */
  quality: number | null
  notes: string[]
  /** Lines of a GEDCOM record that no field takes, as the file wrote them (lib/gedcom-kept.ts). */
  kept?: string[]
  facts: Fact[]
  sources: Source[]
  /** Files the person is linked to (OBJE): their path as written, which the files that come with the tree are matched to. */
  media: { file: string; title: string }[]
  /** Genogram markers (_GENOGRAM): `kind` as the file names it, `label` for a kind this archive may not have. */
  markers: ImportedMarker[]
  /** Relationship lines to other people of the file (_GENOTIE), written on the first person's record. Optional: readers of other formats give none. */
  ties?: ImportedTie[]
}

/** A relationship line as a file gives it: `with` is the other person's xref, resolved once every record is read. */
export interface ImportedTie { kind: string; label: string; with: string; direction?: 'forward' | 'mutual' | 'backward'; note: string; from: string; to: string; source: string; certainty?: Certainty; visibility?: MarkerVisibility }

export interface ImportedMarker { kind: string; label: string; note: string; from: string; to: string; source: string; certainty?: Certainty; visibility?: MarkerVisibility }

export interface Imported {
  version: string
  persons: ImportedPerson[]
  families: { husb?: string; wife?: string; children: { xref: string; adopted: boolean; foster?: boolean; step?: boolean }[]; date: string; end: string; place: string; kind: 'marriage' | 'civil'; hasEvent: boolean; endKind?: 'separated' }[]
  /**
   * Every distinct place text that has a point in the file, once each (the first point given for it wins). A Gramps
   * file gives every place, with or without a point: its own name, kind, the place it is part of and its other names.
   */
  places: ImportedPlace[]
  /** What the file holds that will not come across, when the reader counts it as it parses (Gramps). */
  unread?: { tag: string; count: number }[]
}

export interface ImportedPlace {
  /** The place as events write it: "Village, County, Country". */
  text: string
  lat: number | null
  lon: number | null
  name?: string
  kind?: string
  /** The text of the place it is part of, given earlier in the same list. */
  parent?: string
  otherNames?: PlaceName[]
}
