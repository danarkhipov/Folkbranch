// A cached copy of an editor's original (with the camera's record) must never be confirmed to a reader.
import sharp from 'sharp'
import { beforeAll, describe, expect, it } from 'vitest'
import { contentRoutes } from '../lib/api/routes/content'
import type { Actor } from '../lib/ops/core'
import { familyRoutes } from '../lib/api/routes/family'
import { getGraph, setAvatar } from '../lib/ops/people'
import { listHistory } from '../lib/ops/history'
import { addTag, updateMedia, uploadMedia } from '../lib/ops/media'
import { editor, loadFamily, owner, reader } from './fixture-family'

let id: string, living: string, ivanId: string, livingId: string
beforeAll(async () => {
  const f = await loadFamily()
  ivanId = f.ivan.id
  livingId = f.living.id
  const jpeg = await sharp({ create: { width: 40, height: 40, channels: 3, background: '#a33' } }).jpeg().withExif({ IFD0: { Copyright: 'GPS-secret' } }).toBuffer()
  id = (await uploadMedia(owner, jpeg, 'камера.jpg', f.ivan.id)).id
  living = (await uploadMedia(owner, jpeg, 'живая.jpg', f.living.id)).id
})

const route = contentRoutes.find((r) => r.method === 'GET' && r.path === 'media/:id/file')!
const get = (actor: Actor, mid: string, headers: Record<string, string> = {}, size = 'orig') =>
  route.handler({ actor, params: { id: mid }, query: new URLSearchParams({ size }), req: new Request('http://x/', { headers }), body: async () => ({}) }) as Promise<Response>

describe('GET media/:id/file', () => {
  it('does not confirm an editor’s cached original to a reader', async () => {
    const mine = await get(editor, id)
    expect(Buffer.from(await mine.arrayBuffer()).includes(Buffer.from('GPS-secret'))).toBe(true)
    const etag = mine.headers.get('etag')!
    const theirs = await get(reader, id, { 'if-none-match': etag })
    expect(theirs.status).toBe(200)
    expect(theirs.headers.get('etag')).not.toBe(etag)
    expect(Buffer.from(await theirs.arrayBuffer()).includes(Buffer.from('GPS-secret'))).toBe(false)
  })
  it('a reader’s own copy is still confirmed with a 304, and so is an editor’s', async () => {
    for (const who of [reader, editor]) {
      const first = await get(who, id)
      expect((await get(who, id, { 'if-none-match': first.headers.get('etag')! })).status).toBe(304)
    }
  })
  it('refuses a photo of a living person before anything else, even with a matching tag', async () => {
    const ok = await get(owner, living)
    await expect(get(reader, living, { 'if-none-match': ok.headers.get('etag')! })).rejects.toMatchObject({ status: 404 })
  })
})

it('does not expose untagged photos through a branch link even when everyone is visible', async () => {
  const only = new Set(getGraph(owner).persons.map((p) => p.id))
  const guest = { ...reader, personId: livingId, guest: { viewId: 'branch', only } }
  const jpeg = await sharp({ create: { width: 20, height: 20, channels: 3, background: '#333' } }).jpeg().toBuffer()
  const loose = await uploadMedia(owner, jpeg, 'loose.jpg', null)
  await expect(get(guest, loose.id, {}, 'thumb')).rejects.toMatchObject({ status: 404 })
})

it('rechecks the people in an avatar before reusing a cached photo', async () => {
  const route = familyRoutes.find((r) => r.method === 'GET' && r.path === 'persons/:id/avatar')!
  const avatar = (actor: Actor, headers: Record<string, string> = {}) => route.handler({
    actor, params: { id: ivanId }, query: new URLSearchParams(), req: new Request('http://x/', { headers }), body: async () => ({}),
  }) as Promise<Response>
  const jpeg = await sharp({ create: { width: 20, height: 20, channels: 3, background: '#333' } }).jpeg().toBuffer()
  const photo = await uploadMedia(owner, jpeg, 'family.jpg', ivanId)
  setAvatar(owner, ivanId, photo.id, null)
  const first = await avatar(reader)
  expect(first.status).toBe(200)
  addTag(owner, photo.id, { personId: livingId }, null)
  await expect(avatar(reader, { 'if-none-match': first.headers.get('etag')! })).rejects.toMatchObject({ status: 404 })
  await expect(avatar({ ...reader, guest: { viewId: 'branch', only: new Set([ivanId]) } })).rejects.toMatchObject({ status: 404 })
  expect((await avatar(editor)).status).toBe(200)
})

it('gives the chart seen from afar a 64 px face, under its own tag and the same privacy', async () => {
  const route = familyRoutes.find((r) => r.method === 'GET' && r.path === 'persons/:id/avatar')!
  const avatar = (actor: Actor, size = '', headers: Record<string, string> = {}) => route.handler({
    actor, params: { id: ivanId }, query: new URLSearchParams(size ? { s: size } : {}), req: new Request('http://x/', { headers }), body: async () => ({}),
  }) as Promise<Response>
  const jpeg = await sharp({ create: { width: 400, height: 300, channels: 3, background: '#575' } }).jpeg().toBuffer()
  const photo = await uploadMedia(owner, jpeg, 'face.jpg', ivanId)
  setAvatar(owner, ivanId, photo.id, null)
  const width = async (r: Response) => (await sharp(Buffer.from(await r.arrayBuffer())).metadata()).width
  const full = await avatar(owner), small = await avatar(owner, '64')
  const tags = [full.headers.get('etag')!, small.headers.get('etag')!]
  expect(await width(full)).toBe(192)
  expect(await width(small)).toBe(64)
  expect(tags[0]).not.toBe(tags[1])
  expect((await avatar(owner, '64', { 'if-none-match': tags[1] })).status).toBe(304)
  expect((await avatar(owner, '64', { 'if-none-match': tags[0] })).status).toBe(200)
  await expect(avatar({ ...reader, guest: { viewId: 'branch', only: new Set([livingId]) } }, '64')).rejects.toMatchObject({ status: 404 })
})

it('indexes photo edits under each person in the picture without showing private changes to readers', async () => {
  const jpeg = await sharp({ create: { width: 50, height: 40, channels: 3, background: '#332' } }).jpeg().toBuffer()
  const photo = await uploadMedia(owner, jpeg, 'group.jpg', ivanId)
  addTag(owner, photo.id, { personId: livingId }, null)
  updateMedia(owner, photo.id, { place: 'Riga' })
  const change = listHistory(owner)[0]
  expect(change.details).toContainEqual(expect.objectContaining({ after: 'Riga' }))
  for (const person of [ivanId, livingId]) expect(listHistory(owner, 100, person).map(e => e.id)).toContain(change.id)
  expect(listHistory(reader, 100, ivanId).map(e => e.id)).not.toContain(change.id)
})
