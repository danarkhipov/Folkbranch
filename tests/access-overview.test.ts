// The owner's overview of access and its log: what each line says is what the rules do, someone else is signed out everywhere by the
// owner alone, and the log holds names of accounts and nothing that could open a door or name a relative.
import fs from 'node:fs'
import path from 'node:path'
import { pipeline } from 'node:stream/promises'
import Database from 'better-sqlite3'
import { beforeAll, describe, expect, it } from 'vitest'
import { DATA_DIR, getDb, schema } from '../lib/db'
import { PENDING } from '../lib/db/restore'
import { canOf } from '../lib/ops/access-can'
import { readAccessLog, setAssistantAccess } from '../lib/ops/access-log'
import { accessOverview } from '../lib/ops/access-overview'
import { archiveStream, stageRestore } from '../lib/ops/archive'
import { OpError, type Actor } from '../lib/ops/core'
import * as people from '../lib/ops/people'
import * as settings from '../lib/ops/settings'
import { createShare, listShares, revokeShare } from '../lib/ops/share'
import { closeRequest } from '../lib/ops/stories'
import { createRequest, listRequests } from '../lib/ops/story-requests'
import * as tokens from '../lib/ops/tokens'

const owner: Actor = { userId: 'o', name: 'Хозяйка', role: 'owner', personId: null }
const editor: Actor = { userId: 'e', name: 'Редактор', role: 'editor', personId: null }
const account = (id: string, name: string, role: string, personId: string | null = null) => getDb().insert(schema.user).values({ id, name, email: `${id}@overview.test`, role, personId, createdAt: new Date(), updatedAt: new Date() }).run()
const signIn = (userId: string, n: number, expired = false) => getDb().insert(schema.session).values({ id: `${userId}-${n}`, token: `t-${userId}-${n}`, userId, createdAt: new Date(), updatedAt: new Date(), expiresAt: new Date(Date.now() + (expired ? -1 : 1) * 1e7) }).run()
const acts = () => readAccessLog(owner).map((l) => l.what)
let living: string

beforeAll(() => {
  living = people.createPerson(owner, { givenName: 'Тайная', surname: 'Родственница' }).id
  account('o', 'Хозяйка', 'owner')
  account('e', 'Редактор', 'editor')
  account('r', 'Читатель', 'reader', living)
})

describe('what each line says', () => {
  it('comes from the rules: who sees the living, and what waits for whom', () => {
    const made = (input: object) => tokens.createToken(owner, { name: 'k', role: 'editor', review: false, ...input } as never).id
    const [plain, waits, trusted, reads] = [made({}), made({ review: true }), made({ trustBulk: true }), made({ role: 'reader' })]
    createShare(owner, { name: 'Соседям' })
    createRequest(owner, { personId: living, tellerName: 'Тётя' })
    const o = accessOverview(owner)
    expect(o.people.map((p) => [p.role, p.can.living, p.can.edit, p.can.grants])).toEqual([['owner', true, 'allow', true], ['editor', true, 'allow', false], ['reader', false, 'deny', false]])
    const key = (id: string) => { const { can } = o.keys.find((k) => k.id === id)!; return [can.living, can.edit, can.erase] }
    expect([plain, waits, trusted, reads].map(key)).toEqual([[true, 'allow', 'review'], [true, 'review', 'review'], [true, 'allow', 'allow'], [false, 'deny', 'deny']])
    expect(o.links[0].can).toMatchObject({ reads: true, living: false, edit: 'deny' })
    expect(o.stories[0].can).toMatchObject({ reads: false, living: false })
    expect([o.assistant.can.living, o.assistant.canForReader.living, o.assistant.on, o.assistant.unasked]).toEqual([true, false, false, 3])
  })
  it('a card a reader was never given is not shown as theirs', () => {
    expect(accessOverview(owner).people.find((p) => p.id === 'r')!.personId).toBeNull()
  })
  it('the owner links an account to a living card nobody else has, and a reader then sees that one', () => {
    const [free, gone] = [people.createPerson(owner, { givenName: 'Своя' }).id, people.createPerson(owner, { givenName: 'Умерший', deathDate: '1950' }).id]
    const card = (id: string) => accessOverview(owner).people.find((p) => p.id === id)!.personId
    settings.setUserPerson(owner, 'r', free)
    expect(card('r')).toBe(free)
    expect(readAccessLog(owner)[0]).toMatchObject({ what: 'card_linked', to: 'Читатель' })
    expect(() => settings.setUserPerson(owner, 'e', free)).toThrow(OpError)
    expect(() => settings.setUserPerson(owner, 'e', gone)).toThrow(OpError)
    for (const a of [editor, { ...owner, tokenId: 't' }]) expect(() => settings.setUserPerson(a, 'e', living)).toThrow('forbidden')
    // The mark of the gift is no invitation: nobody is waiting for it, and it opens nothing.
    expect(accessOverview(owner).invites).toEqual([])
    expect(readAccessLog(owner).some((l) => l.what === 'sign_in_link')).toBe(false)
    settings.setUserPerson(owner, 'r', null)
    expect(card('r')).toBeNull()
  })
  it('a call made with a key is decided like its line', () => {
    const { token, id } = tokens.createToken(owner, { name: 'same', role: 'editor', review: false, trustBulk: true })
    expect(canOf(tokens.actorFromToken(token)!)).toEqual(accessOverview(owner).keys.find((k) => k.id === id)!.can)
  })
  it('is the owner’s alone', () => {
    for (const read of [accessOverview, readAccessLog]) for (const a of [editor, { ...editor, role: 'reader' as const }, { ...owner, tokenId: 't' }]) expect(() => read(a)).toThrow('forbidden')
  })
})

describe('signing someone out on all devices', () => {
  it('ends every sign-in of theirs, keeps their access, and touches nobody else', () => {
    signIn('e', 1); signIn('e', 2); signIn('e', 3, true); signIn('r', 1)
    expect(accessOverview(owner).people.map((p) => p.devices)).toEqual([0, 2, 1])
    settings.signOutUser(owner, 'e')
    expect(getDb().select().from(schema.session).all().map((s) => s.userId)).toEqual(['r'])
    expect(accessOverview(owner).people.map((p) => [p.role, p.devices])).toEqual([['owner', 0], ['editor', 0], ['reader', 1]])
    expect(readAccessLog(owner)[0]).toMatchObject({ what: 'signed_out', by: 'Хозяйка', to: 'Редактор' })
  })
  it('is the owner’s in person, and never their own', () => {
    for (const a of [editor, { ...owner, assistant: true }, { ...owner, tokenId: 't' }]) expect(() => settings.signOutUser(a, 'r')).toThrow('forbidden')
    expect(() => settings.signOutUser(owner, 'o')).toThrow(/My account/)
    expect(() => settings.signOutUser(owner, 'nobody')).toThrow('not found')
  })
})

describe('the log', () => {
  it('has a line for each thing given and taken, newest first', () => {
    const from = acts().length
    settings.createInvite(owner, { name: 'Гость', role: 'reader', personId: living })
    settings.revokeInvite(owner, settings.listInvites(owner)[0].id)
    settings.createInvite(owner, { name: 'Редактор', role: 'editor', userId: 'e' })
    settings.setUserRole(owner, 'e', 'reader')
    settings.setUserRole(owner, 'e', 'reader')
    const { id } = tokens.createToken(owner, { name: 'Программа', role: 'editor', review: false })
    tokens.setTokenTrustBulk(owner, id, true)
    tokens.setTokenTrustBulk(owner, id, true)
    tokens.setTokenTrustBulk(owner, id, false)
    tokens.revokeToken(owner, id)
    tokens.revokeToken(owner, id)
    createShare(owner, { name: 'Ссылка' })
    const share = listShares(owner)[0].id
    revokeShare(owner, share); revokeShare(owner, share)
    createRequest(editor, { personId: living, tellerName: 'Дед' })
    closeRequest(editor, listRequests(owner)[0].id)
    setAssistantAccess(owner, { on: true, readers: true })
    setAssistantAccess(owner, { on: true })
    setAssistantAccess(owner, { readers: false })
    settings.removeUser(owner, 'e')
    const lines = readAccessLog(owner)
    expect(lines.slice(0, lines.length - from).map((l) => l.what).reverse()).toEqual(['invited', 'invite_cancelled', 'sign_in_link', 'role', 'key_made', 'key_trusted', 'key_untrusted', 'key_revoked',
      'link_made', 'link_closed', 'story_link_made', 'story_link_closed', 'assistant_on', 'readers_on', 'readers_off', 'removed'])
    expect(lines.find((l) => l.what === 'role')).toMatchObject({ by: 'Хозяйка', to: 'Редактор', from: 'editor', role: 'reader' })
    expect(lines.find((l) => l.what === 'key_revoked')).toMatchObject({ to: 'Программа' })
    expect(lines.find((l) => l.what === 'story_link_closed')).toMatchObject({ by: 'Редактор', to: '' })
  })

  it('stores no secret, no address and no relative’s name', () => {
    const stored = JSON.stringify(getDb().select().from(schema.settings).all().filter((s) => s.key.startsWith('accessLog:')))
    expect(stored).not.toMatch(/Тайная|Родственница|Дед|Тётя|Ссылка|Соседям|overview\.test|fb_|hash/i)
    expect(stored).not.toContain(living)
  })

  it('says what older rows and the server’s command line can say by themselves', () => {
    const db = getDb()
    db.insert(schema.apiTokens).values({ id: 'old', name: 'Старый ключ', tokenHash: 'h-old', role: 'reader', createdBy: 'o', createdAt: 1000, revokedAt: 2000 }).run()
    db.insert(schema.invites).values({ id: 'cli', tokenHash: 'h-cli', name: 'Хозяйка', role: 'owner', userId: 'o', createdBy: 'cli', createdAt: new Date(3000), expiresAt: new Date(4000) }).run()
    expect(readAccessLog(owner).slice(-3)).toEqual([
      { at: 3000, what: 'sign_in_link', by: null, server: true, to: 'Хозяйка', role: 'owner' },
      { at: 2000, what: 'key_revoked', by: null, to: 'Старый ключ' },
      { at: 1000, what: 'key_made', by: 'Хозяйка', to: 'Старый ключ' },
    ])
  })

  it('goes with a copy of the archive and comes back with a restore, with no table or migration of its own', async () => {
    const { stream } = await archiveStream(owner)
    const file = path.join(DATA_DIR, 'copy.zip')
    await pipeline(stream, fs.createWriteStream(file))
    await stageRestore(file)
    const db = new Database(path.join(DATA_DIR, PENDING, 'family.db'), { readonly: true })
    const rows = db.prepare("select key, value from settings where key like 'accessLog:%' order by key").all()
    db.close()
    fs.rmSync(path.join(DATA_DIR, PENDING), { recursive: true })
    expect(rows.length).toBeGreaterThan(20)
    expect(rows).toEqual(getDb().select().from(schema.settings).orderBy(schema.settings.key).all().filter((s) => s.key.startsWith('accessLog:')))
  })
})
