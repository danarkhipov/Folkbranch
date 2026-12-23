// A portrait in several sizes: cut once and kept, the same for everyone who may see the photo and for nobody else.
import fs from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'
import { describe, expect, it } from 'vitest'
import { match } from '../lib/api/route-primitives'
import { familyRoutes } from '../lib/api/routes/family'
import { AVATAR_SIZES, avatarSize, betterSize, sizeFor } from '../lib/avatar-sizes'
import { pastColour, pastPortrait } from '../lib/avatar-tone'
import { MEDIA_DIR } from '../lib/db'
import type { Actor } from '../lib/ops/core'
import * as media from '../lib/ops/media'
import * as people from '../lib/ops/people'

const owner: Actor = { userId: 'o', name: 'Owner', role: 'owner', personId: null }
const reader: Actor = { userId: 'r', name: 'Reader', role: 'reader', personId: null }
const files = () => fs.readdirSync(MEDIA_DIR)
const photo = (side = 700) => sharp({ create: { width: side, height: side, channels: 3, background: '#2060c0' } }).jpeg().toBuffer()

async function withFace(over: Record<string, unknown> = { deathDate: '1950' }, side = 700) {
  const p = people.createPerson(owner, { givenName: 'Лицо', surname: 'Размерная', birthDate: '1900', ...over })
  const m = await media.uploadMedia(owner, await photo(side), 'face.jpg', p.id)
  people.setAvatar(owner, p.id, m.id, { x: 0, y: 0, w: 1, h: 1 })
  return { id: p.id, mediaId: m.id }
}
const ask = async (actor: Actor, id: string, query = '', headers: Record<string, string> = {}) => {
  const { route, params } = match(familyRoutes, 'GET', ['persons', id, 'avatar'])!
  const url = new URL(`http://x/api/v1/persons/${id}/avatar${query}`)
  return await route.handler({ actor, params, query: url.searchParams, req: new Request(url, { headers }), body: async () => ({}) }) as Response
}
const side = async (r: Response) => (await sharp(Buffer.from(await r.arrayBuffer())).metadata()).width

describe('the sizes of a portrait', () => {
  it('each is served as asked, in WebP, checked with the server every time', async () => {
    const { id } = await withFace()
    for (const s of AVATAR_SIZES) {
      const r = await ask(owner, id, `?s=${s}`)
      expect(r.headers.get('content-type')).toBe('image/webp')
      expect(r.headers.get('cache-control')).toBe('private, no-cache')
      expect(await side(r)).toBe(s)
    }
    expect(await side(await ask(owner, id))).toBe(192)
  })

  it('are cut once: the next answer comes from the disk, and a copy the browser has is confirmed with nothing sent', async () => {
    const { id, mediaId } = await withFace()
    const first = await ask(owner, id, '?s=64')
    const kept = files().filter((f) => f.startsWith(`${mediaId}.avatar.`))
    expect(kept.length).toBe(AVATAR_SIZES.length)
    const file = path.join(MEDIA_DIR, kept.find((f) => f.endsWith('.64.webp'))!)
    const mark = await sharp({ create: { width: 64, height: 64, channels: 3, background: '#fff' } }).webp().toBuffer()
    fs.writeFileSync(file, mark)
    expect(Buffer.from(await (await ask(owner, id, '?s=64')).arrayBuffer()).equals(mark)).toBe(true)
    const etag = first.headers.get('etag')!
    expect((await ask(owner, id, '?s=64', { 'if-none-match': etag })).status).toBe(304)
    // Another size is another picture: the copy of 64 does not stand for it.
    expect((await ask(owner, id, '?s=128', { 'if-none-match': etag })).status).toBe(200)
  })

  it('many asking at once get the same picture, and no half-written file is left', async () => {
    const { id, mediaId } = await withFace()
    const all = await Promise.all(Array.from({ length: 12 }, (_, i) => ask(owner, id, `?s=${AVATAR_SIZES[i % 5]}`)))
    expect(all.every((r) => r.status === 200)).toBe(true)
    expect(files().filter((f) => f.startsWith(mediaId) && f.endsWith('.part'))).toEqual([])
  })

  it('a small photo is not blown up', async () => {
    const { id } = await withFace(undefined, 90)
    expect(await side(await ask(owner, id, '?s=32'))).toBe(32)
    expect(await side(await ask(owner, id, '?s=512'))).toBe(90)
  })

  it('a browser without WebP gets JPEG; one that says nothing gets WebP', async () => {
    const { id } = await withFace()
    const type = async (accept: string) => (await ask(owner, id, '?s=64', { accept })).headers.get('content-type')
    expect(await type('image/png,image/svg+xml,image/*;q=0.8,*/*;q=0.5')).toBe('image/jpeg')
    expect(await type('image/avif,image/webp,image/apng,*/*;q=0.8')).toBe('image/webp')
    expect(await type('*/*')).toBe('image/webp')
  })

  it('a living person\'s portrait reaches no reader, in any size or tone, even once it is cut', async () => {
    const { id } = await withFace({ birthDate: '1995' })
    const queries = ['', ...AVATAR_SIZES.map((s) => `?s=${s}`), ...AVATAR_SIZES.map((s) => `?s=${s}&tone=past`)]
    let etag = ''
    for (const q of queries) { const r = await ask(owner, id, q); expect(r.status).toBe(200); etag = r.headers.get('etag')! }
    for (const q of queries) await expect(ask(reader, id, q)).rejects.toMatchObject({ status: 404 })
    await expect(ask(reader, id, queries.at(-1)!, { 'if-none-match': etag })).rejects.toMatchObject({ status: 404 })
    const dead = await withFace()
    expect((await ask(reader, dead.id, '?s=64')).status).toBe(200)
  })

  it('what is asked for never becomes part of a file name', async () => {
    const { id } = await withFace()
    await ask(owner, id)
    const before = files().sort()
    for (const s of ['../../../etc/passwd', '..%2f..%2fx', '64/../../x', '64\0', '48', '99999', '-1', '']) {
      expect(await side(await ask(owner, id, `?s=${encodeURIComponent(s)}`))).toBe(192)
    }
    for (const tone of ['../x', 'PAST', 'x']) expect(await side(await ask(owner, id, `?tone=${encodeURIComponent(tone)}`))).toBe(192)
    expect(files().sort()).toEqual(before)
    for (const bad of ['../../x', '..', `${id}/../x`]) await expect(ask(owner, bad, '?s=64')).rejects.toMatchObject({ status: 404 })
  })
})

describe('which size the chart asks for', () => {
  it('the smallest that is sharp enough, with room for a little more zoom', () => {
    expect([10, 32, 36, 37, 73, 74, 147, 148, 2000].map(sizeFor)).toEqual([32, 32, 32, 64, 64, 128, 128, 256, 512])
    expect(avatarSize('64')).toBe(64)
    expect(avatarSize('65')).toBeUndefined()
  })
  it('never a smaller one than what is there', () => {
    expect(betterSize(30, undefined)).toBe(32)
    expect(betterSize(30, 256)).toBeNull()
    expect(betterSize(140, 128)).toBeNull()
    expect(betterSize(160, 128)).toBe(256)
  })
})

describe('the colours of the past', () => {
  it('are what the CSS filter drew', () => {
    // By the formulas of Filter Effects for saturate(.5) sepia(.15): grey keeps its lightness and warms a little.
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(pastColour('#808080').slice(i, i + 2), 16))
    expect(r).toBeGreaterThanOrEqual(g)
    expect(g).toBeGreaterThan(b)
    expect(Math.abs(g - 128)).toBeLessThan(8)
  })
  it('the photo is toned on the server the same way as the drawn portrait in the page', async () => {
    const { id } = await withFace()
    const { data } = await sharp(Buffer.from(await (await ask(owner, id, '?s=32&tone=past')).arrayBuffer())).raw().toBuffer({ resolveWithObject: true })
    const want = [1, 3, 5].map((i) => parseInt(pastColour('#2060c0').slice(i, i + 2), 16))
    for (let i = 0; i < 3; i++) expect(Math.abs(data[i] - want[i])).toBeLessThan(6)
  })
  it('only whole colours of a drawing are changed, not those with an alpha of their own', () => {
    expect(pastPortrait('data:x,fill%3D%22%23ff0000%22 %2300000028')).toBe(`data:x,fill%3D%22${encodeURIComponent(pastColour('#ff0000'))}%22 %2300000028`)
  })
})
