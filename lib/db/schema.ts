import { blob, index, integer, real, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core'

const ts = (name: string) => integer(name, { mode: 'timestamp_ms' })

// Better Auth tables
export const user = sqliteTable('user', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: integer('email_verified', { mode: 'boolean' }).notNull().default(false),
  image: text('image'),
  createdAt: ts('created_at').notNull(),
  updatedAt: ts('updated_at').notNull(),
  role: text('role').notNull().default('reader'),
  personId: text('person_id'),
})

export const session = sqliteTable('session', {
  id: text('id').primaryKey(),
  expiresAt: ts('expires_at').notNull(),
  token: text('token').notNull().unique(),
  createdAt: ts('created_at').notNull(),
  updatedAt: ts('updated_at').notNull(),
  ipAddress: text('ip_address'),
  userAgent: text('user_agent'),
  userId: text('user_id').notNull().references(() => user.id, { onDelete: 'cascade' }),
})

export const account = sqliteTable('account', {
  id: text('id').primaryKey(),
  accountId: text('account_id').notNull(),
  providerId: text('provider_id').notNull(),
  userId: text('user_id').notNull().references(() => user.id, { onDelete: 'cascade' }),
  accessToken: text('access_token'),
  refreshToken: text('refresh_token'),
  idToken: text('id_token'),
  accessTokenExpiresAt: ts('access_token_expires_at'),
  refreshTokenExpiresAt: ts('refresh_token_expires_at'),
  scope: text('scope'),
  password: text('password'),
  createdAt: ts('created_at').notNull(),
  updatedAt: ts('updated_at').notNull(),
})

export const verification = sqliteTable('verification', {
  id: text('id').primaryKey(),
  identifier: text('identifier').notNull(),
  value: text('value').notNull(),
  expiresAt: ts('expires_at').notNull(),
  createdAt: ts('created_at'),
  updatedAt: ts('updated_at'),
})

// Application tables
export const settings = sqliteTable('settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
})

export const invites = sqliteTable('invites', {
  id: text('id').primaryKey(),
  tokenHash: text('token_hash').notNull().unique(),
  name: text('name').notNull(),
  role: text('role').notNull(),
  personId: text('person_id'),
  // Set when the link signs an existing user back in instead of creating one.
  userId: text('user_id'),
  createdBy: text('created_by').notNull(),
  createdAt: ts('created_at').notNull(),
  expiresAt: ts('expires_at').notNull(),
  usedAt: ts('used_at'),
})

export const persons = sqliteTable('persons', {
  id: text('id').primaryKey(),
  givenName: text('given_name').notNull().default(''),
  surname: text('surname').notNull().default(''),
  maidenName: text('maiden_name').notNull().default(''),
  patronymic: text('patronymic').notNull().default(''),
  otherNames: text('other_names').notNull().default(''),
  sex: text('sex').notNull().default('U'),
  // Dates are free text ("~1876", "1883 or 1886"); the year is only for sorting and display.
  birthDate: text('birth_date').notNull().default(''),
  birthYear: integer('birth_year'),
  birthPlace: text('birth_place').notNull().default(''),
  deathDate: text('death_date').notNull().default(''),
  deathYear: integer('death_year'),
  deathPlace: text('death_place').notNull().default(''),
  // Which record of the Places list the text above means, when the text alone cannot say (two villages of one name).
  // The text stays as written; a link whose place no longer answers to that text is not used (lib/places.ts).
  birthPlaceId: text('birth_place_id'),
  deathPlaceId: text('death_place_id'),
  living: integer('living', { mode: 'boolean' }).notNull().default(true),
  // Kept from readers, guests and read-only agents like the living, whatever the dates say.
  keepPrivate: integer('keep_private', { mode: 'boolean' }).notNull().default(false),
  // Known, not merely unrecorded: the review stops asking, and GEDCOM says NCHI 0 or NMR 0.
  noChildren: integer('no_children', { mode: 'boolean' }).notNull().default(false),
  neverMarried: integer('never_married', { mode: 'boolean' }).notNull().default(false),
  certainty: text('certainty').notNull().default('family'),
  avatarMediaId: text('avatar_media_id'),
  avatarCrop: text('avatar_crop'),
  updatedAt: integer('updated_at').notNull().default(0),
  // Labels that group people ("Соколовы", the Sokolovs; "Фронт", Front), and dated facts (job, move, service).
  tags: text('tags').notNull().default('[]'),
  facts: text('facts').notNull().default('[]'),
  // Where the record comes from: archive, file reference, sheet, link.
  sources: text('sources').notNull().default('[]'),
  // Versions of a value, each with its source and status.
  claims: text('claims').notNull().default('[]'),
  // Genogram markers: [{ id, kind, note, from, to, source, certainty, visibility }]. Kinds: lib/genogram.ts and marker_kinds.
  markers: text('markers').notNull().default('[]'),
}, (t) => [index('persons_birth_place').on(t.birthPlaceId), index('persons_death_place').on(t.deathPlaceId)])

// Tracked tables deliberately have no foreign keys: undo re-creates rows in any order,
// and purgeOrphans() keeps references consistent.
export const parentChild = sqliteTable('parent_child', {
  id: text('id').primaryKey(),
  parentId: text('parent_id').notNull(),
  childId: text('child_id').notNull(),
  kind: text('kind').notNull().default('birth'),
  certainty: text('certainty').notNull().default('family'),
}, (t) => [uniqueIndex('parent_child_pair').on(t.parentId, t.childId), index('parent_child_child').on(t.childId)])

export const unions = sqliteTable('unions', {
  id: text('id').primaryKey(),
  aId: text('a_id').notNull(),
  bId: text('b_id').notNull(),
  kind: text('kind').notNull().default('marriage'),
  startDate: text('start_date').notNull().default(''),
  endDate: text('end_date').notNull().default(''),
  /** Why the union ended: divorced, separated or widowed. Empty with an end date reads as divorced, as older files wrote it. */
  endKind: text('end_kind').notNull().default(''),
  place: text('place').notNull().default(''),
  placeId: text('place_id'),
  certainty: text('certainty').notNull().default('family'),
}, (t) => [uniqueIndex('unions_pair').on(t.aId, t.bId), index('unions_b').on(t.bId)])

export const pages = sqliteTable('pages', {
  id: text('id').primaryKey(),
  personId: text('person_id').notNull(),
  parentPageId: text('parent_page_id'),
  title: text('title').notNull().default(''),
  icon: text('icon').notNull().default(''),
  position: real('position').notNull().default(0),
  content: text('content').notNull().default('[]'),
  updatedAt: integer('updated_at').notNull().default(0),
}, (t) => [index('pages_person').on(t.personId), index('pages_parent').on(t.parentPageId)])

export const media = sqliteTable('media', {
  id: text('id').primaryKey(),
  kind: text('kind').notNull().default('image'),
  filename: text('filename').notNull(),
  originalName: text('original_name').notNull().default(''),
  mime: text('mime').notNull(),
  width: integer('width').notNull().default(0),
  height: integer('height').notNull().default(0),
  size: integer('size').notNull().default(0),
  caption: text('caption').notNull().default(''),
  date: text('date').notNull().default(''),
  place: text('place').notNull().default(''),
  uploadedBy: text('uploaded_by').notNull().default(''),
  createdAt: integer('created_at').notNull().default(0),
}, (t) => [index('media_created').on(t.createdAt)])

// Boxes are fractions of the photo size, so they survive any thumbnail. Null box: person
// is on the photo, but no frame has been drawn yet.
export const mediaTags = sqliteTable('media_tags', {
  id: text('id').primaryKey(),
  mediaId: text('media_id').notNull(),
  // Empty when someone on the photo has no card: a colleague, a neighbour. Then only `label` says who.
  personId: text('person_id'),
  label: text('label'),
  x: real('x'),
  y: real('y'),
  w: real('w'),
  h: real('h'),
}, (t) => [index('media_tags_media').on(t.mediaId), index('media_tags_person').on(t.personId)])

export const history = sqliteTable('history', {
  id: text('id').primaryKey(),
  at: integer('at').notNull(),
  userId: text('user_id').notNull().default(''),
  actorName: text('actor_name').notNull().default(''),
  summary: text('summary').notNull(),
  personIds: text('person_ids').notNull().default('[]'),
  changes: text('changes').notNull().default('[]'),
  key: text('key'),
  undoOf: text('undo_of'),
  undoneAt: integer('undone_at'),
  tokenId: text('token_id'),
}, (t) => [index('history_at').on(t.at)])

export const apiTokens = sqliteTable('api_tokens', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  tokenHash: text('token_hash').notNull().unique(),
  // 'reader' sees what a reader sees; 'editor' can propose or make changes.
  role: text('role').notNull(),
  // Writes wait in the review queue unless the owner turned this off.
  review: integer('review', { mode: 'boolean' }).notNull().default(true),
  createdBy: text('created_by').notNull(),
  createdAt: integer('created_at').notNull(),
  lastUsedAt: integer('last_used_at'),
  revokedAt: integer('revoked_at'),
  // A token for one job can end by itself. Null means it lasts until revoked.
  expiresAt: integer('expires_at'),
})

// One open draft per author collects its operations until a person accepts or rejects it. The author is an API token
// or a reader suggesting a correction.
export const proposals = sqliteTable('proposals', {
  id: text('id').primaryKey(),
  authorId: text('author_id').notNull(),
  authorKind: text('author_kind').notNull().default('token'),
  authorName: text('author_name').notNull(),
  status: text('status').notNull().default('pending'),
  ops: text('ops').notNull().default('[]'),
  idMap: text('id_map').notNull().default('{}'),
  error: text('error'),
  createdAt: integer('created_at').notNull(),
  resolvedAt: integer('resolved_at'),
  resolvedBy: text('resolved_by'),
  historyId: text('history_id'),
}, (t) => [index('proposals_status').on(t.status)])

// Which part of the family to show and how. Nothing here is a fact about the family, so it is not in the history.
// The row with the id `main` holds hand placements for the chart with nothing filtered.
export const views = sqliteTable('views', {
  id: text('id').primaryKey(),
  name: text('name').notNull().default(''),
  scope: text('scope').notNull().default('all'),
  focusId: text('focus_id'),
  collapsed: text('collapsed').notNull().default('[]'),
  pins: text('pins').notNull().default('{}'),
  createdBy: text('created_by').notNull().default(''),
  updatedAt: integer('updated_at').notNull().default(0),
})

// The chronicle: what was going on around the family, written by its agents.
export const chronicle = sqliteTable('chronicle', {
  id: text('id').primaryKey(),
  key: text('key').notNull().unique(),
  fromYear: real('from_year').notNull(),
  toYear: real('to_year').notNull(),
  dateFrom: text('date_from').notNull(),
  dateTo: text('date_to').notNull().default(''),
  lead: integer('lead').notNull().default(0),
  namesPeople: integer('names_people').notNull().default(0),
  title: text('title').notNull(),
  body: text('body').notNull().default('{}'),
  link: text('link').notNull().default('{}'),
  shape: text('shape'),
  shapeKind: text('shape_kind'),
  people: text('people').notNull().default('[]'),
  createdBy: text('created_by').notNull().default(''),
  updatedBy: text('updated_by').notNull().default(''),
  createdAt: integer('created_at').notNull().default(0),
  updatedAt: integer('updated_at').notNull().default(0),
}, (t) => [index('chronicle_years').on(t.fromYear)])

// A link to look at the family without an account. Sees what a reader sees, and with a view, only the people in it.
export const shareLinks = sqliteTable('share_links', {
  id: text('id').primaryKey(),
  tokenHash: text('token_hash').notNull().unique(),
  name: text('name').notNull(),
  viewId: text('view_id'),
  passwordHash: text('password_hash'),
  createdBy: text('created_by').notNull(),
  createdAt: integer('created_at').notNull(),
  // Null means it lasts until closed.
  expiresAt: integer('expires_at'),
  revokedAt: integer('revoked_at'),
  opens: integer('opens').notNull().default(0),
})

// A link that asks one person to tell about someone: no account, no looking at the archive, only recording.
export const storyRequests = sqliteTable('story_requests', {
  id: text('id').primaryKey(),
  tokenHash: text('token_hash').notNull().unique(),
  personId: text('person_id').notNull(),
  tellerName: text('teller_name').notNull().default(''),
  question: text('question').notNull().default(''),
  createdBy: text('created_by').notNull(),
  createdAt: integer('created_at').notNull(),
  expiresAt: integer('expires_at'),
  revokedAt: integer('revoked_at'),
  received: integer('received').notNull().default(0),
})

// What someone told, in their words, with or without their voice. Never a fact: a fact can cite a story as its source.
export const stories = sqliteTable('stories', {
  id: text('id').primaryKey(),
  title: text('title').notNull().default(''),
  body: text('body').notNull().default(''),
  // Who told it, when they have no card or lost it. With a card, `story_people` says who.
  tellerName: text('teller_name').notNull().default(''),
  toldOn: text('told_on').notNull().default(''),
  mediaId: text('media_id'),
  durationSec: integer('duration_sec'),
  // For the editors only: a reader never learns it exists.
  keepPrivate: integer('keep_private', { mode: 'boolean' }).notNull().default(false),
  createdBy: text('created_by').notNull().default(''),
  createdAt: integer('created_at').notNull().default(0),
  updatedAt: integer('updated_at').notNull().default(0),
})

// `about`: whom the story is about, at least one. `teller`: who told it, at most one.
export const storyPeople = sqliteTable('story_people', {
  id: text('id').primaryKey(),
  storyId: text('story_id').notNull(),
  personId: text('person_id').notNull(),
  role: text('role').notNull().default('about'),
}, (t) => [index('story_people_story').on(t.storyId), index('story_people_person').on(t.personId)])

// A place once, with what it belonged to and the names it went by: a village in a volost in a uyezd in a guberniya.
// Cards keep their places as written; this says what those words mean.
export const places = sqliteTable('places', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  kind: text('kind').notNull().default(''),
  parentId: text('parent_id'),
  // Other and older names, with the years they were used: [{ name, years }].
  otherNames: text('other_names').notNull().default('[]'),
  lat: real('lat'),
  lon: real('lon'),
  note: text('note').notNull().default(''),
  updatedAt: integer('updated_at').notNull().default(0),
}, (t) => [index('places_parent').on(t.parentId)])

// Where sources are kept: an archive, a library, a family's own box.
export const repositories = sqliteTable('repositories', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  address: text('address').notNull().default(''),
  url: text('url').notNull().default(''),
  note: text('note').notNull().default(''),
  updatedAt: integer('updated_at').notNull().default(0),
})

// The archive's own genogram marker kinds, and catalogue kinds it hides from the picker (builtin = 1, id = catalogue id).
// Data about the family's way of describing itself: in history and undo, in every archive copy.
export const markerKinds = sqliteTable('marker_kinds', {
  id: text('id').primaryKey(),
  builtin: integer('builtin', { mode: 'boolean' }).notNull().default(false),
  label: text('label').notNull().default(''),
  description: text('description').notNull().default(''),
  // A catalogue category id, or the name of a category of the archive's own.
  category: text('category').notNull().default(''),
  color: text('color').notNull().default(''),
  icon: text('icon').notNull().default(''),
  // An icon the editor uploaded instead (PNG, SVG or WebP as a data URL, lib/marker-image.ts); drawn over `icon` when set.
  image: text('image'),
  sensitive: integer('sensitive', { mode: 'boolean' }).notNull().default(false),
  hidden: integer('hidden', { mode: 'boolean' }).notNull().default(false),
  position: integer('position').notNull().default(0),
  updatedAt: integer('updated_at').notNull().default(0),
  // `person` for marker kinds; `tie` for relationship kinds: a hidden catalogue one (`tie:<id>`), and later the archive's own.
  scope: text('scope').notNull().default('person'),
})

// A relationship line between two people beyond kinship (lib/genogram-ties.ts): close, cut off, in conflict. Any two
// people, several over time, so a row each rather than a list on a card or a union. B towards A is stored as A towards B.
export const ties = sqliteTable('ties', {
  id: text('id').primaryKey(),
  aId: text('a_id').notNull(),
  bId: text('b_id').notNull(),
  kind: text('kind').notNull(),
  // `forward` (from a to b) or `mutual`.
  direction: text('direction').notNull().default('mutual'),
  note: text('note').notNull().default(''),
  // Years or dates as written, like a marker's.
  dateFrom: text('date_from').notNull().default(''),
  dateTo: text('date_to').notNull().default(''),
  source: text('source').notNull().default(''),
  // '' is unset; otherwise documented, family or assumed.
  certainty: text('certainty').notNull().default(''),
  // '' follows the kind; `readers` or `editors` is an editor's choice for this one tie.
  visibility: text('visibility').notNull().default(''),
  createdAt: integer('created_at').notNull().default(0),
  updatedAt: integer('updated_at').notNull().default(0),
}, (t) => [index('ties_a').on(t.aId), index('ties_b').on(t.bId)])

// How to reach a living relative. Apart from the card, so no graph, export, file or agent ever carries it.
export const contacts = sqliteTable('contacts', {
  id: text('id').primaryKey(),
  personId: text('person_id').notNull(),
  phone: text('phone').notNull().default(''),
  email: text('email').notNull().default(''),
  address: text('address').notNull().default(''),
  note: text('note').notNull().default(''),
}, (t) => [uniqueIndex('contacts_person').on(t.personId)])

// Changes to what stored values mean (not to the tables): one row per data migration that has run, with a short summary.
// The schema migrations record themselves in __drizzle_migrations; this is the same record for lib/db/data-migrations.ts.
export const dataMigrations = sqliteTable('data_migrations', {
  id: text('id').primaryKey(),
  appliedAt: integer('applied_at').notNull(),
  summary: text('summary').notNull().default('{}'),
})

// The sync engine (lib/sync-server): each change a page of the app sent that was applied, so a change sent twice (an answer lost
// on the way, a tab that came back online) is answered from here instead of being made again. Not data about the family: not
// in history; old rows are cleared after 30 days (tidyDatabase).
export const syncReceipts = sqliteTable('sync_receipts', {
  // The id the page gave the change.
  id: text('id').primaryKey(),
  userId: text('user_id').notNull(),
  at: integer('at').notNull(),
  // The answer, as JSON, once known (a stop between the change and this leaves it null: the change is still known as made).
  result: text('result'),
  // A record the change made under a name the page chose (tmp_...), and the id it got.
  tempId: text('temp_id'),
  realId: text('real_id'),
}, (t) => [index('sync_receipts_at').on(t.at), index('sync_receipts_temp').on(t.userId, t.tempId)])

// The shared editing state (Yjs) of a page's text. Derived from `pages.content`, which stays the page: every version and every
// copy reads the JSON there. A missing or broken row is made again from it. `epoch` changes when the state is made anew, so
// a browser holding an older state knows it cannot be merged into this one.
export const pageYdocs = sqliteTable('page_ydocs', {
  pageId: text('page_id').primaryKey(),
  epoch: text('epoch').notNull(),
  state: blob('state', { mode: 'buffer' }).notNull(),
  // A fingerprint of the `pages.content` this state was last written to (or made from): a write by any other way shows as a difference.
  jsonHash: text('json_hash').notNull(),
  updatedAt: integer('updated_at').notNull().default(0),
})

// Edits to a page's shared state accepted since it was last written to `page_ydocs` and the page: kept on disk before the editor
// is told they are saved, merged into the state and cleared in the same transaction that writes the page's text.
export const pageYupdates = sqliteTable('page_yupdates', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  pageId: text('page_id').notNull(),
  epoch: text('epoch').notNull(),
  update: blob('update', { mode: 'buffer' }).notNull(),
  userId: text('user_id').notNull(),
  at: integer('at').notNull(),
}, (t) => [index('page_yupdates_page').on(t.pageId, t.id)])
