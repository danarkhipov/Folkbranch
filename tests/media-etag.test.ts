// A cached copy of an editor's original (with the camera's record) must never be confirmed to a reader.
import sharp from 'sharp'
import { beforeAll, describe, expect, it } from 'vitest'
import { contentRoutes } from '../lib/api/routes/content'
import type { Actor } from '../lib/ops/core'
import { uploadMedia } from '../lib/ops/media'
import { editor, loadFamily, owner, reader } from './fixture-family'

let id: string, living: string
beforeAll(async () => {
  const f = await loadFamily()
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
