// What the live channel says about a change: its kind, never ids or names (docs/ARCHITECTURE.md). This is the one table of
// what an open tab reads again for each kind. A new query key goes into `REFRESH` or `LOCAL`: tests/live-kinds.test.ts
// fails for one that is in neither, and for a write that names no kind. Used by the server and the browser.
import { qk } from './query-keys'

export const CHANGE_KINDS = ['family', 'pages', 'media', 'stories', 'places', 'contacts', 'chronicle', 'markers', 'views', 'look', 'proposals', 'access', 'settings'] as const
export type ChangeKind = (typeof CHANGE_KINDS)[number]

/** A key that starts others stands for them all: `history` also covers one person's history. */
type Keys = readonly (readonly string[])[]
const search = ['search'] as const
const chronicleShapes = ['chronicle-shape'] as const

export const REFRESH: Record<ChangeKind, Keys> = {
  // People, parents, couples and relationship lines.
  family: [qk.graph, qk.access, qk.history, qk.gaps, qk.duplicates, qk.merge, search, qk.placeGuesses],
  pages: [qk.graph, qk.history, qk.pages, ['page']],
  media: [qk.history, qk.media, ['photo']],
  stories: [qk.history, qk.stories, qk.storyRequests, qk.access],
  places: [qk.history, qk.places, qk.repositories, qk.placeGuesses],
  contacts: [qk.history, qk.contacts],
  chronicle: [qk.history, qk.chronicle, chronicleShapes],
  // The archive's own marker and line kinds, and whether identity is offered: what a reader is shown depends on them.
  markers: [qk.graph, qk.history, qk.markerKinds, qk.tieKinds, qk.genogram],
  views: [qk.history, qk.views, qk.access],
  look: [qk.chartLook],
  proposals: [qk.proposals],
  // Accounts, invitations, viewing links and keys: all on the one overview (its log too). A claimed card changes what its reader sees.
  access: [qk.graph, qk.access, qk.tokens, qk.setup],
  settings: [qk.settings, qk.access, qk.setup, qk.genogram, qk.signInMethods, qk.stats, qk.faces, qk.faceCloudInfo, qk.stt, qk.sttInfo, qk.fullBackup, qk.backups,
    qk.aiSettings, qk.aiKeys, qk.aiCustom, qk.aiUsage, qk.assistantChoices, qk.provider, qk.providerModels, qk.providerBalance],
}

/** Keys no change made in the archive refreshes, and why. */
export const LOCAL: Record<string, string> = {
  'link-address': 'where the server is reached from outside, set on the server itself',
  'sync-config': "the server's own switch, fixed while it runs",
  update: 'whether a newer release exists, asked of the outside world',
  'demo-ai': "the public demo's count for this visitor",
  'my-accounts': 'the sign-in library keeps them: this account reads them when it changes them',
  'my-email': 'the sign-in library keeps it: this account reads it when it changes it',
}

export const isChangeKind = (x: unknown): x is ChangeKind => (CHANGE_KINDS as readonly unknown[]).includes(x)

/** The keys to read again after changes of these kinds; with none named, or one this page does not know (a newer server), every key in the table. */
export function keysFor(kinds?: readonly unknown[] | null): Keys {
  const named = kinds?.length && kinds.every(isChangeKind) ? (kinds as ChangeKind[]) : CHANGE_KINDS
  return [...new Map(named.flatMap((k) => REFRESH[k]).map((key) => [key.join('\u0000'), key])).values()]
}
