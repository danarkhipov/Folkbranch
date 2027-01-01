// Who may do what, written once. The API's routes, the separate handlers under app/api, the operations in lib/ops, the
// agents' tools, the assistant's questions, the review queue of tokens and the buttons on the screens all ask here; and
// docs/ACCESS.md is made from this table (scripts/gen-access-doc.mjs).
//
// What this file answers: may this viewer do this action, and how. Nothing else belongs in it:
// - which people and fields are left out of an answer is decided by the visibility functions (lib/ops/privacy.ts,
//   lib/ops/marker-check.ts, lib/ops/agent-view.ts, lib/genogram.ts, lib/ops/media-read.ts);
// - what depends on a row of the database (the last owner, a view behind a working link, a token's own change, a card
//   someone else has) is checked beside the operation that reads that row.
// Changing a line here changes tests/access/*.txt, which were written down apart from it: read each cell that moves.
import { OpError } from '../op-error'
import type { Role } from '../types'

/**
 * How someone came in: signed in, by a link for viewing, with an API token, as the app's assistant speaking for a person,
 * or by a link that asks for a story.
 */
export type Door = 'session' | 'guest' | 'token' | 'assistant' | 'link'

/**
 * What can go wrong, in one word:
 * read    changes nothing in the archive;
 * send    changes nothing, but hands something to a service outside;
 * write   an ordinary edit, undone with one press;
 * undo    takes changes back (a token: its own only);
 * danger  deletes, or changes many at once;
 * import  brings in a whole file;
 * admin   the owner's own matters: access, links, keys, settings, the server.
 * An ordinary edit that would take something away as a side effect is met as the deletion it is: the operation says so
 * (`takes`, lib/ops/takes-away.ts), looking at what is there.
 */
export type Risk = 'read' | 'send' | 'write' | 'undo' | 'danger' | 'import' | 'admin'

export interface Rule { min: Role; doors: readonly Door[]; risk: Risk; what: string }

const PEOPLE = ['session'] as const
const VIEWERS = ['session', 'guest', 'token', 'assistant'] as const
const SIGNED_IN = ['session', 'token', 'assistant'] as const
const IN_THE_APP = ['session', 'assistant'] as const

export const POLICY = {
  // Reading
  'tree.read': { min: 'reader', doors: VIEWERS, risk: 'read', what: 'See the family: the chart, cards, pages, photos, places, the map and the chronicle' },
  'archive.survey': { min: 'reader', doors: SIGNED_IN, risk: 'read', what: 'Look over the whole archive: gaps, all photos, statistics, the text and GEDCOM exports, the guide' },
  'history.read': { min: 'reader', doors: SIGNED_IN, risk: 'read', what: 'Read the history of changes' },
  'story.read': { min: 'reader', doors: ['session', 'guest'], risk: 'read', what: 'Read and hear the stories people told' },
  'chart.look': { min: 'reader', doors: ['session', 'guest'], risk: 'read', what: 'See the chart in the look the owner chose' },
  'photo.look': { min: 'reader', doors: ['token', 'assistant'], risk: 'send', what: 'Put a photo or a scan before a model, which sends the picture to its provider' },
  'editors.read': { min: 'editor', doors: SIGNED_IN, risk: 'read', what: 'See what editors work with: possible duplicates, what a merge or an import would do, open story links' },
  'draft.own': { min: 'reader', doors: ['session', 'token'], risk: 'read', what: 'Follow one’s own suggestions and drafts' },
  'app.use': { min: 'reader', doors: IN_THE_APP, risk: 'read', what: 'Use the app’s own screen: what it shows, personal choices, staying in step with the server' },

  // Editing
  'person.edit': { min: 'editor', doors: SIGNED_IN, risk: 'write', what: 'Add people and change their cards: facts, sources, versions' },
  'person.delete_part': { min: 'editor', doors: SIGNED_IN, risk: 'danger', what: 'Take a fact, a source, a version or a label off a card, also by an edit that leaves one out' },
  'person.delete': { min: 'editor', doors: SIGNED_IN, risk: 'danger', what: 'Delete a person' },
  'people.edit': { min: 'editor', doors: SIGNED_IN, risk: 'danger', what: 'Change, link or delete many people at once' },
  'person.merge': { min: 'editor', doors: PEOPLE, risk: 'danger', what: 'Merge two cards of one person, or say they are two people' },
  'relation.edit': { min: 'editor', doors: SIGNED_IN, risk: 'write', what: 'Link relatives and change a link' },
  'relation.delete': { min: 'editor', doors: SIGNED_IN, risk: 'danger', what: 'Remove a link between relatives, or move it to someone else' },
  'genogram.edit': { min: 'editor', doors: SIGNED_IN, risk: 'write', what: 'Work on the genogram: markers, relationship lines, the archive’s own kinds' },
  'genogram.delete': { min: 'editor', doors: SIGNED_IN, risk: 'danger', what: 'Remove a marker, a relationship line or a kind of marker, or draw a line between other people' },
  'page.edit': { min: 'editor', doors: SIGNED_IN, risk: 'write', what: 'Write pages' },
  'page.delete': { min: 'editor', doors: SIGNED_IN, risk: 'danger', what: 'Delete a page, or most of its text' },
  'photo.edit': { min: 'editor', doors: SIGNED_IN, risk: 'write', what: 'Add photos and files, sign them, mark who is on them, choose portraits' },
  'photo.delete': { min: 'editor', doors: SIGNED_IN, risk: 'danger', what: 'Delete a photo, or a mark of who is on it' },
  'place.edit': { min: 'editor', doors: SIGNED_IN, risk: 'write', what: 'Add and change places, and the archives sources are kept in' },
  'place.delete': { min: 'editor', doors: SIGNED_IN, risk: 'danger', what: 'Delete a place, one of its names or an archive, or merge two places' },
  'view.edit': { min: 'editor', doors: SIGNED_IN, risk: 'write', what: 'Save views of the chart and place cards by hand' },
  'view.delete': { min: 'editor', doors: SIGNED_IN, risk: 'danger', what: 'Delete a saved view, or put back all cards placed by hand' },
  'chronicle.edit': { min: 'editor', doors: SIGNED_IN, risk: 'write', what: 'Write entries of the chronicle' },
  'chronicle.delete': { min: 'editor', doors: SIGNED_IN, risk: 'danger', what: 'Delete an entry of the chronicle, or a part of one' },
  'chronicle.form': { min: 'owner', doors: PEOPLE, risk: 'write', what: 'Edit the chronicle in its window on the map' },
  'contact.edit': { min: 'editor', doors: PEOPLE, risk: 'write', what: 'See and change how to reach a living relative' },
  'story.edit': { min: 'editor', doors: PEOPLE, risk: 'write', what: 'Change a story' },
  'story.delete': { min: 'editor', doors: PEOPLE, risk: 'danger', what: 'Delete a story' },
  'history.undo': { min: 'editor', doors: SIGNED_IN, risk: 'undo', what: 'Undo a change; a token, only its own, and what would delete again waits for a person' },
  'history.rollback': { min: 'owner', doors: IN_THE_APP, risk: 'danger', what: 'Take back a change and everything after it' },

  // Bringing in what others wrote
  'story.tell': { min: 'reader', doors: ['session', 'link'], risk: 'write', what: 'Tell a story' },
  'correction.suggest': { min: 'reader', doors: PEOPLE, risk: 'write', what: 'Suggest a correction (a reader does; whoever may edit makes the change)' },
  'story.ask': { min: 'editor', doors: IN_THE_APP, risk: 'danger', what: 'Make a link that asks a relative for a story' },
  'story.unask': { min: 'editor', doors: SIGNED_IN, risk: 'danger', what: 'Close such a link' },
  'draft.review': { min: 'editor', doors: PEOPLE, risk: 'write', what: 'Accept or reject what waits for review' },
  'tree.import': { min: 'editor', doors: SIGNED_IN, risk: 'import', what: 'Import people from text, GEDCOM or a research case' },
  'tree.replace': { min: 'owner', doors: PEOPLE, risk: 'danger', what: 'Replace the whole tree with a file' },

  // The assistant and services outside
  'assistant.use': { min: 'reader', doors: IN_THE_APP, risk: 'read', what: 'Talk to the assistant, where the owner turned it on, and give it files' },
  'chat.own': { min: 'reader', doors: PEOPLE, risk: 'read', what: 'Keep, read and delete one’s own conversations with the assistant: nobody reads another’s' },
  'attachment.save': { min: 'editor', doors: ['assistant'], risk: 'write', what: 'Keep a file from the chat in the archive' },
  'attachment.import': { min: 'editor', doors: ['assistant'], risk: 'import', what: 'Import a GEDCOM file from the chat' },
  'cloud.use': { min: 'editor', doors: PEOPLE, risk: 'send', what: 'Send a recording or a photo to the speech or face service the owner chose' },

  // The owner's own matters
  'card.claim': { min: 'editor', doors: PEOPLE, risk: 'write', what: 'Say which card is one’s own' },
  'access.read': { min: 'owner', doors: IN_THE_APP, risk: 'read', what: 'See who has access and which invitations are open' },
  'access.grant': { min: 'owner', doors: IN_THE_APP, risk: 'admin', what: 'Invite people and change their roles' },
  'access.signout': { min: 'owner', doors: PEOPLE, risk: 'admin', what: 'Sign someone out on all their devices' },
  'access.remove': { min: 'owner', doors: PEOPLE, risk: 'admin', what: 'Close someone’s access' },
  'token.manage': { min: 'owner', doors: PEOPLE, risk: 'admin', what: 'Make, trust and revoke API tokens' },
  'link.manage': { min: 'owner', doors: PEOPLE, risk: 'admin', what: 'Make and close links for viewing' },
  'visibility.edit': { min: 'owner', doors: PEOPLE, risk: 'admin', what: 'Choose what readers see: the chronicle and markers of identity' },
  'settings.edit': { min: 'owner', doors: IN_THE_APP, risk: 'admin', what: 'Change the archive’s name, language, dates and looks, and who may use the assistant' },
  'ai.manage': { min: 'owner', doors: PEOPLE, risk: 'admin', what: 'Choose AI services, their models and keys, and another model for one answer' },
  'archive.download': { min: 'owner', doors: PEOPLE, risk: 'admin', what: 'Download the whole archive, or a family file to send' },
  'server.manage': { min: 'owner', doors: PEOPLE, risk: 'admin', what: 'Run the server: ways of signing in, copies, restoring, updates, the daily summary' },
} as const satisfies Record<string, Rule>

export type Action = keyof typeof POLICY
export const ruleOf = (action: Action): Rule => POLICY[action]

/** Changes nothing in the archive, whoever does it. */
export const isRead = (action: Action) => ['read', 'send'].includes(ruleOf(action).risk)

/** What this file needs to know of whoever asks. An `Actor` (lib/ops/core.ts) is one, and so is the browser's `me`. */
export interface Viewer {
  role: Role
  guest?: unknown
  tokenId?: string
  /** A token whose edits wait for a person. */
  review?: boolean
  /** A token the owner trusted with deleting and with many at once. */
  trustBulk?: boolean
  assistant?: boolean
  /** The person let the assistant make edits without asking, and some of them are left. */
  unasked?: boolean
  /** Came by a link that asks for a story. */
  link?: boolean
  /** What runs is a draft that a person accepted: written in the agent's name, decided by that person. */
  accepted?: boolean
}

/** Do it, leave it for a person to accept, ask the person in the chat first, or not at all. */
export type Decision = 'allow' | 'review' | 'ask' | 'deny'

const RANK: Record<Role, number> = { reader: 0, editor: 1, owner: 2 }

/** What each risk means for a program with a token, and for the assistant. People act at once; a reader's words wait for review. */
export const FOR_AGENTS: Record<Risk, { token: (v: Viewer) => Decision; assistant: (v: Viewer) => Decision }> = {
  read: { token: () => 'allow', assistant: () => 'allow' },
  send: { token: () => 'allow', assistant: () => 'ask' },
  write: { token: (v) => (v.review ? 'review' : 'allow'), assistant: (v) => (v.unasked ? 'allow' : 'ask') },
  undo: { token: () => 'allow', assistant: () => 'ask' },
  danger: { token: (v) => (v.review || !v.trustBulk ? 'review' : 'allow'), assistant: () => 'ask' },
  import: { token: () => 'review', assistant: () => 'ask' },
  admin: { token: () => 'deny', assistant: () => 'ask' },
}

/** A model reads what this caller gets, and what it writes came from one: a token or the assistant. */
export const isAgent = (v: Viewer) => !!(v.tokenId || v.assistant)

export const doorOf = (v: Viewer): Door => (v.accepted ? 'session' : v.tokenId ? 'token' : v.assistant ? 'assistant' : v.guest ? 'guest' : v.link ? 'link' : 'session')

export function decide(v: Viewer, action: Action): Decision {
  const { min, doors, risk } = ruleOf(action)
  const door = doorOf(v)
  if (!doors.includes(door) || RANK[v.role] < RANK[min]) return 'deny'
  if (door === 'token' || door === 'assistant') return FOR_AGENTS[risk][door](v)
  return risk === 'read' || v.role !== 'reader' ? 'allow' : 'review'
}

export const may = (v: Viewer, action: Action) => decide(v, action) !== 'deny'

/** Refuses who may not do this at all. What is to be queued or asked first is for the entrance to see to (`dispatch`, the assistant). */
export function requireAccess(v: Viewer, action: Action) {
  if (!may(v, action)) throw new OpError(403, 'forbidden')
}
