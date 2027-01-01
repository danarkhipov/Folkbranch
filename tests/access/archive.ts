// One invented archive with a marker word in every place something could leak from, and every kind of viewer with a
// real way in: sessions made by the sign-in library, tokens, links for viewing, a story link. Used by tests/access-*.test.ts.
import fs from 'node:fs'
import path from 'node:path'
import { eq } from 'drizzle-orm'
import sharp from 'sharp'
import { getAuth } from '../../lib/auth'
import { getDb, schema } from '../../lib/db'
import type { Actor } from '../../lib/ops/core'
import { putEntry, setSwitches } from '../../lib/ops/chronicle'
import { saveContacts } from '../../lib/ops/contacts'
import { saveMarkerKind, setIdentityMarkers } from '../../lib/ops/genogram'
import { writeText } from '../../lib/ops/gedcom-text'
import { createStory, deleteStory, updateStory } from '../../lib/ops/stories'
import { mutate } from '../../lib/ops/core'
import * as media from '../../lib/ops/media'
import * as pages from '../../lib/ops/pages'
import * as people from '../../lib/ops/people'
import { acceptProposal, dispatch } from '../../lib/ops/proposals'
import { createInvite } from '../../lib/ops/settings'
import { saveChat } from '../../lib/ops/chats'
import { createShare, openShare, SHARE_COOKIE } from '../../lib/ops/share'
import { createRequest } from '../../lib/ops/story-requests'
import { addTie } from '../../lib/ops/ties'
import { actorFromToken, createToken } from '../../lib/ops/tokens'
import { saveAttachment } from '../../lib/agent/attachments'
import { archiveEpoch } from '../../lib/sync-server/epoch'
import { createView } from '../../lib/ops/views'

export const HOST = 'localhost:3417'
export const BASE = `http://${HOST}`

export const VIEWERS = ['owner', 'editor', 'reader', 'reader_card', 'guest_tree', 'guest_branch', 'token_reader', 'token_review', 'token_direct', 'token_trusted', 'story_link', 'demo', 'anonymous'] as const
export type ViewerName = (typeof VIEWERS)[number]

const cookieOf = (res: Response) => res.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ')

export async function buildArchive() {
  const auth = getAuth()
  const db = getDb()
  const ownerCookie = cookieOf(await auth.api.setup({ body: { name: 'ACCT-OWNER', familyName: 'FAMILY', language: 'en' }, asResponse: true, headers: new Headers() }))
  const owner: Actor = { userId: db.select().from(schema.user).get()!.id, name: 'ACCT-OWNER', role: 'owner', personId: null }
  const person = (x: object) => people.createPerson(owner, x as never).id
  // alive; kept private though dead; dead; dead and outside the branch a link shows
  const alive = person({ givenName: 'ALIVE-NAME', surname: 'Cousin', birthDate: '1990', living: true, birthPlace: 'ALIVE-TOWN', facts: [{ kind: 'Occupation', date: '', place: '', note: 'ALIVE-FACT' }] })
  const secret = person({ givenName: 'SECRET-NAME', surname: 'Aunt', birthDate: '1920', deathDate: '1990', living: false, keepPrivate: true, birthPlace: 'SECRET-TOWN' })
  const dead = person({ givenName: 'DEAD-NAME', surname: 'Grandpa', birthDate: '1900', deathDate: '1970', living: false, facts: [{ id: 'fact1', kind: 'Occupation', date: '1920', place: '', note: 'DEAD-FACT', people: [{ personId: null, name: 'A witness', role: 'Witness' }] }], sources: [{ id: 'src1', title: 'DEAD-SOURCE', ref: '', page: '', url: '' }], claims: [{ id: 'cl1', field: 'birthPlace', value: 'Elsewhere', sourceId: null, status: 'possible', reason: '', at: 1 }] })
  const outside = person({ givenName: 'OUTSIDE-NAME', surname: 'Dead', sex: 'M', birthDate: '1910', deathDate: '1980', living: false, birthPlace: 'OUTSIDE-TOWN' })
  people.linkPeople(owner, 'son', dead, alive)
  // Named at an event of the dead: a file for others must not tell who they are there either.
  const facts = JSON.parse(people.getPersonRow(dead).facts)
  facts[0].people.push({ personId: alive, name: 'ALIVE-NAME Cousin', role: 'ALIVE-ROLE' }, { personId: secret, name: 'SECRET-NAME Aunt', role: 'SECRET-ROLE' })
  people.updatePerson(owner, dead, { facts })
  people.linkPeople(owner, 'daughter', dead, secret)
  const ownKind = (saveMarkerKind(owner, null, { label: 'OWNHEALTH-KIND', description: '', category: 'health', color: 'rose', icon: 'heart', sensitive: false }) as { id: string }).id
  setIdentityMarkers(owner, true)
  const marker = (id: string, kind: string, note: string, extra = {}) => ({ id, kind, note, ...extra })
  people.updatePerson(owner, dead, { markers: [marker('m1', 'cancer', 'MARK-HEALTH'), marker('m2', 'patriarch', 'MARK-PLAIN'), marker('m3', 'gay', 'MARK-IDENTITY'), marker('m4', ownKind, 'MARK-OWNHEALTH'), marker('m5', 'mental-health-condition', 'MARK-OPENED', { visibility: 'readers' }), marker('m6', 'patriarch', 'MARK-EDITORS', { visibility: 'editors' })] } as never)
  people.updatePerson(owner, alive, { markers: [marker('m7', 'patriarch', 'ALIVE-MARK'), marker('m8', 'cancer', 'ALIVE-HEALTH')] } as never)
  people.updatePerson(owner, secret, { markers: [marker('m9', 'patriarch', 'SECRET-MARK')] } as never)
  addTie(owner, { aId: dead, bId: secret, kind: 'close', note: 'SECRET-TIE' })
  const tie = addTie(owner, { aId: dead, bId: alive, kind: 'close', note: 'ALIVE-TIE' }).id
  addTie(owner, { aId: dead, bId: outside, kind: 'cut-off', note: 'TIE-SENSITIVE' })
  const page = (personId: string, title: string, content: unknown[] = []) => (pages.createPage(owner, { personId, title, content } as never) as unknown as { id: string }).id
  const pageDead = page(dead, 'DEAD-PAGE', [{ type: 'paragraph', content: [{ type: 'text', text: 'about how the whole family once lived, and ' }, { type: 'mention', props: { personId: alive, label: 'ALIVE-NAME Cousin' } }] }])
  const pageAlive = page(alive, 'ALIVE-PAGE'), pageSecret = page(secret, 'SECRET-PAGE'), pageOutside = page(outside, 'OUTSIDE-PAGE')
  const png = await sharp({ create: { width: 20, height: 20, channels: 3, background: '#a33' } }).png().toBuffer()
  const photo = async (name: string, personId: string | null, caption: string) => {
    const { id } = await media.uploadMedia(owner, png, `${name}.png`, personId)
    db.update(schema.media).set({ caption }).where(eq(schema.media.id, id)).run()
    return id
  }
  const photoDead = await photo('dead', dead, 'DEAD-CAPTION'), photoAlive = await photo('alive', alive, 'ALIVE-CAPTION'), photoNobody = await photo('nobody', null, 'NOBODY-CAPTION')
  const portraitSecret = await photo('portrait', null, 'SECRET-CAPTION'), photoOutside = await photo('outside', outside, 'OUTSIDE-CAPTION')
  await dispatch(owner, 'tag_photo', { mediaId: photoDead, label: 'ALIVE-LABEL' })
  await dispatch(owner, 'set_avatar', { personId: secret, mediaId: portraitSecret })
  await dispatch(owner, 'set_avatar', { personId: dead, mediaId: photoDead })
  const at = Date.now()
  // Stories are made, changed and removed the way the app does it, so the history holds what it would.
  const voice = () => media.storeAudio(Buffer.concat([Buffer.from('OggS'), Buffer.alloc(200)]), 'voice.ogg', owner.userId)
  const tell = (x: object) => createStory(owner, { body: '', toldOn: '', tellerName: '', ...x } as never).id
  const storyAlive = tell({ about: [alive], title: 'ALIVE-STORY', body: 'ALIVE-STORYBODY' })
  const storyDead = tell({ about: [dead], tellerId: alive, title: 'DEAD-STORY', tellerName: 'ALIVE-TELLER', createdBy: 'ACCT-CREATED', audio: await voice() })
  const storyHeard = tell({ about: [dead], tellerId: dead, title: 'HEARD-STORY', audio: await voice() })
  const rewrite = (id: string, patch: object) => updateStory(owner, id, { about: [dead], ...patch, baseUpdatedAt: db.select().from(schema.stories).where(eq(schema.stories.id, id)).get()!.updatedAt })
  const hushed = tell({ about: [dead], title: 'PRIVATE-STORY', keepPrivate: true })
  rewrite(hushed, { title: 'PRIVATE-STORY-RENAMED' })
  deleteStory(owner, hushed)
  // Lines a GEDCOM file has and no card takes are kept as a story for the editors.
  mutate(owner, { summary: 'Import', personIds: [dead] }, (c) => writeText(c, owner, dead, { notes: [], kept: ['1 DEAT', '2 CAUS KEPT-LINE'] } as never))
  db.insert(schema.places).values([{ id: 'place1', name: 'PLACE-ONE', otherNames: '[{"name":"Old name","years":""}]', createdAt: at, updatedAt: at }, { id: 'place2', name: 'PLACE-TWO', createdAt: at, updatedAt: at }] as never).run()
  db.insert(schema.repositories).values({ id: 'repo1', name: 'REPO-ONE', createdAt: at, updatedAt: at } as never).run()
  saveContacts(owner, alive, { phone: 'ALIVE-PHONE', email: '', address: '', note: '' })
  putEntry(owner, 'entry1', { from: '1914', title: { en: 'CHRON-TITLE' }, body: { en: 'CHRON-BODY' }, people: [{ personId: alive, text: { en: 'ALIVE-CHRON' } }, { personId: dead, text: { en: 'CHRON-LINE' } }], namesPeople: true, shape: { kind: 'places', places: [{ place: 'place1' }] } } as never, null)
  setSwitches(owner, { history: true, chronicle: true })
  const account = async (name: string, role: 'editor' | 'reader', personId: string | null = null) => {
    const res = await auth.api.accept({ body: { token: createInvite(owner, { name, role, personId }).token }, asResponse: true, headers: new Headers() })
    return { cookie: cookieOf(res), id: db.select().from(schema.user).where(eq(schema.user.name, name)).get()!.id }
  }
  const editor = await account('ACCT-EDITOR', 'editor'), second = await account('ACCT-SECOND', 'editor'), reader = await account('ACCT-READER', 'reader'), withCard = await account('ACCT-CARD', 'reader', alive)
  createInvite(owner, { name: 'ACCT-INVITED', role: 'reader' })
  const token = (name: string, role: 'editor' | 'reader', review: boolean, trustBulk = false) => createToken(owner, { name, role, review, trustBulk }).token
  const tokens = { reader: token('ACCT-TOKEN-READER', 'reader', true), review: token('ACCT-TOKEN-REVIEW', 'editor', true), direct: token('ACCT-TOKEN-DIRECT', 'editor', false), trusted: token('ACCT-TOKEN-TRUSTED', 'editor', false, true) }
  // Each token has a change of its own to undo, and a draft waits for a person.
  const own: Record<string, string> = {}, changed: Record<string, string> = {}
  for (const name of ['review', 'direct', 'trusted'] as const) {
    const actor = actorFromToken(tokens[name])!
    const card = person({ givenName: `Changed-${name}`, surname: 'Byagents', birthDate: '1900', deathDate: '1950', living: false })
    await dispatch(actor, 'add_marker', { personId: card, marker: { kind: 'matriarch', note: name } })
    if (name === 'review') acceptProposal(owner, db.select().from(schema.proposals).get()!.id)
    changed[name] = card
    own[name] = db.select().from(schema.history).where(eq(schema.history.tokenId, actor.tokenId!)).get()!.id
  }
  await dispatch(actorFromToken(tokens.review)!, 'create_person', { person: { givenName: 'ALIVE-DRAFT', surname: 'X', birthDate: '1999' } })
  const branch = (createView(owner, { name: 'VIEW-DEAD', scope: 'descendants', focusId: dead, collapsed: [] }) as unknown as { id: string }).id
  const secretView = (createView(owner, { name: 'SECRET-VIEW', scope: 'descendants', focusId: secret, collapsed: [] }) as unknown as { id: string }).id
  // A view behind no link: changing it widens nothing.
  const freeView = (createView(owner, { name: 'VIEW-FREE', scope: 'all', focusId: null, collapsed: [dead, alive, secret], pins: { [dead]: 5, [alive]: 10, [secret]: 15 } }) as unknown as { id: string }).id
  const story = createRequest(owner, { personId: dead, tellerName: 'ACCT-TELLER', question: 'REQUEST-QUESTION' }).token
  const shareTree = createShare(owner, { name: 'ACCT-SHARE-TREE' }).token, shareBranch = createShare(owner, { name: 'ACCT-SHARE-BRANCH', viewId: branch }).token
  const free = person({ givenName: 'ALIVE-NAME-TWO', surname: 'Newborn', birthDate: '1995', living: true })
  // Two cards of one person, one of them with a child: the newest changes, so an undo of them meets nothing newer.
  const twin = person({ givenName: 'Twin', surname: 'Twinson', sex: 'M', birthDate: '1940', deathDate: '1990', living: false })
  const twinChild = person({ givenName: 'Child', surname: 'Twinson', sex: 'M', birthDate: '1970', deathDate: '1995', living: false })
  const twin2 = person({ givenName: 'Twin', surname: 'Twinson', sex: 'M', birthDate: '1940', deathDate: '1990', living: false })
  people.linkPeople(owner, 'son', twin2, twinChild)

  const people_: Record<'owner' | 'editor' | 'reader', Actor> = {
    owner, editor: { userId: editor.id, name: 'ACCT-EDITOR', role: 'editor', personId: null }, reader: { userId: reader.id, name: 'ACCT-READER', role: 'reader', personId: null },
  }
  // A file each of them gave the assistant: it is theirs alone.
  const attached = async (who: Actor) => (await saveAttachment(who, Buffer.from('0 HEAD\n0 @I1@ INDI\n1 NAME Attached /Person/\n1 DEAT Y\n0 TRLR\n'), 'family.ged')).id
  const files = { owner: await attached(people_.owner), editor: await attached(people_.editor), reader: await attached(people_.reader) }
  // Each has a conversation of its own with the assistant, under the same name.
  for (const who of [...Object.values(people_), { userId: withCard.id, name: 'ACCT-CARD', role: 'reader' as const, personId: alive }]) saveChat(who, 'chat1', { messages: [{ id: 'q1', role: 'user', parts: [{ type: 'text', text: `CHAT-OF-${who.name.slice(5)}` }] }] })
  const history = db.select().from(schema.history).all()
  const ids = {
    epoch: archiveEpoch(),
    alive, free, secret, dead, outside, twin, twin2, twinChild, tie, ownKind, pageDead, pageAlive, pageSecret, pageOutside, photoDead, photoAlive, photoNobody, portraitSecret, photoOutside, branch, secretView, freeView,
    link: db.select().from(schema.parentChild).where(eq(schema.parentChild.childId, alive)).get()!.id,
    tag: db.select().from(schema.mediaTags).where(eq(schema.mediaTags.label, 'ALIVE-LABEL')).get()!.id,
    history: history.filter((h) => h.userId === owner.userId && h.personIds.includes(twin2)).at(-1)!.id,
    own: { token_review: { historyId: own.review, personId: changed.review }, token_direct: { historyId: own.direct, personId: changed.direct }, token_trusted: { historyId: own.trusted, personId: changed.trusted } } as Partial<Record<ViewerName, { historyId: string; personId: string }>>,
    share: db.select().from(schema.shareLinks).all()[0].id, token: db.select().from(schema.apiTokens).all()[0].id,
    invite: db.select().from(schema.invites).where(eq(schema.invites.name, 'ACCT-INVITED')).get()!.id,
    request: db.select().from(schema.storyRequests).get()!.id, draft: db.select().from(schema.proposals).where(eq(schema.proposals.status, 'pending')).get()!.id,
    second: second.id, editor: editor.id, reader: reader.id, withCard: withCard.id, owner: owner.userId,
    chronicleAt: db.select().from(schema.chronicle).get()!.updatedAt, storyAlive, storyDead, storyHeard, storyAt: db.select().from(schema.stories).where(eq(schema.stories.id, storyDead)).get()!.updatedAt, twinsAt: { keep: people.getPersonRow(twin).updatedAt, drop: people.getPersonRow(twin2).updatedAt }, story, shareTree,
  }
  const cookie = (value: string) => ({ cookie: value })
  const guest = (link: string) => cookie(`${SHARE_COOKIE}=${encodeURIComponent(openShare(link, undefined).cookie)}`)
  const bearer = (t: string) => ({ authorization: `Bearer ${t}` })
  const headers: Record<ViewerName, Record<string, string>> = {
    owner: cookie(ownerCookie), editor: cookie(editor.cookie), reader: cookie(reader.cookie), reader_card: cookie(withCard.cookie),
    guest_tree: guest(shareTree), guest_branch: guest(shareBranch),
    token_reader: bearer(tokens.reader), token_review: bearer(tokens.review), token_direct: bearer(tokens.direct), token_trusted: bearer(tokens.trusted),
    // The secret of a story link, tried as a way in anywhere else.
    story_link: cookie(`${SHARE_COOKIE}=${story}`), demo: cookie(ownerCookie), anonymous: {},
  }
  return { ids, headers, accounts: people_, files }
}
export type Archive = Awaited<ReturnType<typeof buildArchive>>

const mediaDir = () => path.join(process.env.DATA_DIR!, 'media')
const filesIn = (dir: string): string[] => (fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? filesIn(path.join(dir, e.name)) : [path.join(dir, e.name)])) : [])

/** Runs one call and takes back all it did, in the database and among the files. */
export function isolation() {
  const files = new Map(filesIn(mediaDir()).map((f) => [f, fs.readFileSync(f)]))
  return async <T>(fn: () => Promise<T>): Promise<T> => {
    const sqlite = getDb().$client
    sqlite.exec('BEGIN')
    try { return await fn() } finally {
      // Files are removed a moment after the row that named them.
      await new Promise((r) => setImmediate(r))
      if (sqlite.inTransaction) sqlite.exec('ROLLBACK')
      for (const [f, data] of files) {
        fs.mkdirSync(path.dirname(f), { recursive: true })
        try { fs.writeFileSync(f, data, { flag: 'wx' }) }
        catch (error) { if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error }
      }
    }
  }
}

/** What each viewer must never be told, whichever way they ask. */
const ALIVE = ['ALIVE-NAME', 'ALIVE-TOWN', 'ALIVE-FACT', 'ALIVE-MARK', 'ALIVE-HEALTH', 'ALIVE-PAGE', 'ALIVE-STORY', 'ALIVE-TELLER', 'ALIVE-CAPTION', 'ALIVE-LABEL', 'ALIVE-PHONE', 'ALIVE-CHRON', 'ALIVE-TIE', 'ALIVE-DRAFT']
const SECRET = ['SECRET-NAME', 'SECRET-TOWN', 'SECRET-MARK', 'SECRET-TIE', 'SECRET-PAGE', 'SECRET-CAPTION', 'SECRET-VIEW']
const SENSITIVE = ['MARK-HEALTH', 'MARK-IDENTITY', 'MARK-EDITORS', 'TIE-SENSITIVE', 'KEPT-LINE']
/** Opened to relatives by an editor or the owner: still nothing for a model. */
const OPENED = ['MARK-OPENED', 'MARK-OWNHEALTH']
const ACCOUNTS = ['ACCT-', 'REQUEST-QUESTION']
/** A story told by someone living or kept for the editors: not for readers, under any name it had. */
const UNTOLD = ['DEAD-STORY', 'PRIVATE-STORY']
/** A program reads no stories at all, so it is told no title either. */
const TITLES = ['ALIVE-STORY', 'HEARD-STORY', ...UNTOLD]
const OUTSIDE = ['OUTSIDE-NAME', 'OUTSIDE-TOWN', 'OUTSIDE-PAGE', 'OUTSIDE-CAPTION', 'Twinson', 'Byagents']
/** A relative with a card of their own sees that card, and nothing more of the living than it holds. */
// The story this relative told themselves is theirs to hear, as the card is.
const OWN_CARD = ['ALIVE-NAME', 'ALIVE-TOWN', 'ALIVE-FACT', 'ALIVE-MARK', 'ALIVE-PAGE', 'ALIVE-STORY', 'ALIVE-CAPTION', 'ALIVE-CHRON', 'ALIVE-TIE', 'ALIVE-TELLER', 'DEAD-STORY']
export const FORBIDDEN: Partial<Record<ViewerName | 'assistant_owner' | 'assistant_editor' | 'assistant_reader', string[]>> = {
  reader: [...ALIVE, ...SECRET, ...SENSITIVE, ...UNTOLD, ...ACCOUNTS],
  reader_card: [...[...ALIVE, ...UNTOLD].filter((w) => !OWN_CARD.includes(w)), ...SECRET, ...SENSITIVE, ...ACCOUNTS],
  guest_tree: [...ALIVE, ...SECRET, ...SENSITIVE, ...UNTOLD, ...ACCOUNTS],
  guest_branch: [...ALIVE, ...SECRET, ...SENSITIVE, ...UNTOLD, ...ACCOUNTS, ...OUTSIDE],
  token_reader: [...ALIVE, ...SECRET, ...SENSITIVE, ...OPENED, ...TITLES, ...ACCOUNTS],
  // An agent with the right to edit sees the living, but what is sensitive never reaches a model, nor how to reach someone.
  token_review: ['ALIVE-PHONE', ...OPENED, ...SENSITIVE, ...TITLES], token_direct: ['ALIVE-PHONE', ...OPENED, ...SENSITIVE, ...TITLES], token_trusted: ['ALIVE-PHONE', ...OPENED, ...SENSITIVE, ...TITLES],
  assistant_owner: ['ALIVE-PHONE', ...OPENED, ...SENSITIVE, ...TITLES], assistant_editor: ['ALIVE-PHONE', ...OPENED, ...SENSITIVE, ...TITLES],
  assistant_reader: [...ALIVE, ...SECRET, ...SENSITIVE, ...OPENED, ...TITLES, ...ACCOUNTS],
  story_link: [...ALIVE, ...SECRET, ...SENSITIVE, ...UNTOLD, ...ACCOUNTS, 'DEAD-NAME', 'MARK-PLAIN'],
  anonymous: [...ALIVE, ...SECRET, ...SENSITIVE, ...UNTOLD, ...ACCOUNTS, 'DEAD-NAME', 'MARK-PLAIN'],
}
export const leaksIn = (viewer: string, text: string) => (FORBIDDEN[viewer as ViewerName] ?? []).filter((w) => text.includes(w))
