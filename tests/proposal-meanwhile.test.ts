// An agent's draft accepted after someone changed the same card: lists merge, and a value changed meanwhile is not
// written over in silence. The draft stays, with the reason, for a person to decide.
import { eq } from 'drizzle-orm'
import { beforeAll, describe, expect, it } from 'vitest'
import type { Actor } from '../lib/ops/core'
import { getDb, schema } from '../lib/db'
import * as pages from '../lib/ops/pages'
import { getPersonRow, updatePerson } from '../lib/ops/people'
import { acceptProposal, dispatch, listProposals } from '../lib/ops/proposals'
import { loadFamily, owner } from './fixture-family'

const agent: Actor = { userId: 'u-owner', name: 'Агент', role: 'editor', personId: null, tokenId: 'tok-review', review: true } as Actor
const para = (text: string) => ({ type: 'paragraph', content: [{ type: 'text', text, styles: {} }] })
let f: Awaited<ReturnType<typeof loadFamily>>
beforeAll(async () => { f = await loadFamily() })
const draft = (id: string) => listProposals(owner).find((d) => d.id === id) as { id: string; error?: string | null } | undefined
const queue = async (a: Actor, args: unknown) => ((await dispatch(a, 'update_person', args)) as { proposalId: string }).proposalId

describe('a draft accepted after the card changed', () => {
  it('a value changed meanwhile stays, and the draft waits with a reason', async () => {
    updatePerson(owner, f.ivan.id, { deathPlace: 'Вологда' })
    const id = await queue(agent, { id: f.ivan.id, patch: { deathPlace: 'Соль' } })
    updatePerson(owner, f.ivan.id, { deathPlace: 'Тотьма' })
    expect(() => acceptProposal(owner, id)).toThrow()
    expect(getPersonRow(f.ivan.id).deathPlace).toBe('Тотьма')
    expect(draft(id)?.error).toBeTruthy()
  })
  it('with nothing changed meanwhile, it applies', async () => {
    const id = await queue({ ...agent, tokenId: 'tok-two' } as Actor, { id: f.pyotr.id, patch: { deathPlace: 'Ярославль' } })
    acceptProposal(owner, id)
    expect(getPersonRow(f.pyotr.id).deathPlace).toBe('Ярославль')
  })
  it('facts added by both are all kept', async () => {
    const id = await queue({ ...agent, tokenId: 'tok-three' } as Actor, { id: f.maria.id, patch: { facts: [{ kind: 'Служба', date: '1941', place: '', note: '', source: '' }] } })
    updatePerson(owner, f.maria.id, { facts: [{ kind: 'Награда', date: '1945', place: '', note: '', source: '' }] }, { facts: [] })
    acceptProposal(owner, id)
    const kinds = (JSON.parse(String(getPersonRow(f.maria.id).facts)) as { kind: string }[]).map((x) => x.kind)
    expect(kinds).toEqual(expect.arrayContaining(['Служба', 'Награда']))
  })
})

describe('a page\'s new text in a draft', () => {
  const page = () => pages.createPage(owner, { personId: f.ivan.id, title: 'Жизнь', content: [para('Как было.')] }).id
  const now = (id: string) => getDb().select().from(schema.pages).where(eq(schema.pages.id, id)).get()!
  const ask = async (token: string, args: Record<string, unknown>) => ((await dispatch({ ...agent, tokenId: token } as Actor, 'update_page', args)) as { proposalId: string }).proposalId
  it('is refused once the page has changed, and the draft waits with a reason', async () => {
    const id = page(), d = await ask('tok-p1', { id, content: [para('Как предлагает программа.')] })
    pages.updatePage(owner, id, { content: [para('Как было.'), para('Дописал владелец.')] })
    expect(() => acceptProposal(owner, d)).toThrow(/changed since/)
    expect(now(id).content).toContain('Дописал владелец.')
    expect(draft(d)?.error).toBeTruthy()
  })
  it('several changes of one page in one draft still go in together', async () => {
    const id = page()
    await ask('tok-p2', { id, content: [para('Первая правка.')] })
    const d = await ask('tok-p2', { id, title: 'Детство', content: [para('Первая правка.'), para('Вторая.')] })
    acceptProposal(owner, d)
    expect(now(id)).toMatchObject({ title: 'Детство', content: expect.stringContaining('Вторая.') })
  })
  it('a draft of an earlier version, which did not note what it saw, goes by when it was made', async () => {
    const id = page(), other = page(), d = await ask('tok-p3', { id, title: 'Новое имя' }), e = await ask('tok-p4', { id: other, title: 'Новое имя' })
    for (const x of [d, e]) {
      const ops = JSON.parse(getDb().select().from(schema.proposals).where(eq(schema.proposals.id, x)).get()!.ops).map((o: Record<string, unknown>) => ({ ...o, seenAt: undefined }))
      getDb().update(schema.proposals).set({ ops: JSON.stringify(ops), createdAt: Date.now() + 5 }).where(eq(schema.proposals.id, x)).run()
    }
    acceptProposal(owner, d)
    expect(now(id).title).toBe('Новое имя')
    getDb().update(schema.pages).set({ title: 'Имя владельца', updatedAt: Date.now() + 1000 }).where(eq(schema.pages.id, other)).run()
    expect(() => acceptProposal(owner, e)).toThrow(/changed since/)
    expect(now(other).title).toBe('Имя владельца')
  })
})

describe('the accepted drafts of a token', () => {
  it('a call with no temporary id does not read the accepted drafts', async () => {
    getDb().insert(schema.proposals).values({ id: 'broken', authorId: 'tok-broken', authorKind: 'token', authorName: 'x', status: 'applied', idMap: '{', createdAt: 1 }).run()
    await expect(queue({ ...agent, tokenId: 'tok-broken' } as Actor, { id: f.ivan.id, patch: { birthPlace: 'Вологда' } })).resolves.toBeTruthy()
  })
})
