// A key taken away takes what it left waiting with it, whichever way it ends. Its applied edits stay.
import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { getDb, schema } from '../lib/db'
import type { Actor } from '../lib/ops/core'
import { acceptProposal, dispatch, listProposals } from '../lib/ops/proposals'
import { removeUser, setUserRole } from '../lib/ops/settings'
import { actorFromToken, createToken, revokeToken } from '../lib/ops/tokens'
import { listMediaFiles } from '../lib/storage'
import sharp from 'sharp'

const owner: Actor = { userId: 'o', name: 'Owner', role: 'owner', personId: null }
const account = (id: string, role: string) => getDb().insert(schema.user).values({ id, name: id, email: `${id}@example.org`, emailVerified: false, role, createdAt: new Date(), updatedAt: new Date() } as never).run()
const bot = (createdBy = 'o', role: 'editor' | 'reader' = 'editor') => { const made = createToken({ ...owner, userId: createdBy }, { name: `bot-${createdBy}`, role, review: true }); return { id: made.id, actor: actorFromToken(made.token)! } }
const draft = async (a: Actor) => { await dispatch(a, 'create_person', { person: { givenName: 'Черновой', deathDate: '1900' }, notDuplicate: true }); return getDb().select().from(schema.proposals).where(eq(schema.proposals.authorId, a.tokenId!)).all().at(-1)!.id }
const status = (id: string) => getDb().select().from(schema.proposals).where(eq(schema.proposals.id, id)).get()!.status

describe('ending a key', () => {
  it('rejects its waiting draft and nobody else\'s, with the photo it had sent', async () => {
    const one = bot(), two = bot()
    const mine = await draft(one.actor), other = await draft(two.actor)
    const photo = await sharp({ create: { width: 20, height: 20, channels: 3, background: '#345' } }).png().toBuffer()
    await dispatch(one.actor, 'upload_photo', { base64: photo.toString('base64'), filename: 'x.png' })
    expect(await listMediaFiles()).not.toEqual([])
    revokeToken(owner, one.id)
    expect([status(mine), status(other)]).toEqual(['rejected', 'pending'])
    expect(() => acceptProposal(owner, mine)).toThrow('already resolved')
    expect(listProposals(owner).map((p) => p.id)).toContain(other)
    await expect.poll(listMediaFiles).toEqual([])
  })
  it('keeps what a person had already accepted', async () => {
    const one = bot()
    const id = await draft(one.actor)
    acceptProposal(owner, id)
    revokeToken(owner, one.id)
    expect(status(id)).toBe('applied')
  })
  it('happens the same way when its owner becomes a reader or loses access', async () => {
    account('te-boss', 'owner'); account('te-demoted', 'editor'); account('te-gone', 'editor')
    const a = bot('te-demoted'), b = bot('te-gone')
    const one = await draft(a.actor), two = await draft(b.actor)
    setUserRole(owner, 'te-demoted', 'reader')
    removeUser(owner, 'te-gone')
    expect([status(one), status(two)]).toEqual(['rejected', 'rejected'])
  })
})
