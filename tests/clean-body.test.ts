// Characters that turn text round or hide in it are taken out at every door, not only where the shared operations pass.
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { getDb, schema } from '../lib/db'
import { cleanBody } from '../lib/ops/clean-text'
import { storeUpload } from '../lib/ops/media'
import { TOOLS } from '../lib/ops/tools'
import { getSetting } from '../lib/ops/settings'

const ORIGIN = 'http://localhost:3417'
let hdrs = new Headers()
vi.mock('next/headers', () => ({ headers: async () => hdrs, cookies: async () => ({ get: () => undefined }) }))
vi.mock('../lib/api-auth', () => ({ hasBearer: () => false, guestActor: () => null, getActor: async () => ({ userId: 'o', name: 'O', role: 'owner', personId: null }) }))

const TRICK = 'Ту\u202Eла\u200B'
let route: typeof import('../app/api/v1/[...path]/route')
beforeAll(async () => { route = await import('../app/api/v1/[...path]/route') })
async function send(method: 'POST' | 'PUT' | 'PATCH', path: string, body: unknown) {
  hdrs = new Headers({ origin: ORIGIN, host: 'localhost:3417', 'content-type': 'application/json' })
  const res = await route[method](new Request(`${ORIGIN}/api/v1/${path}`, { method, headers: hdrs, body: JSON.stringify(body) }), { params: Promise.resolve({ path: path.split('/') }) })
  expect(res.status, await res.clone().text()).toBeLessThan(300)
  return res.json()
}
const HIDDEN = /[\u202E\u200B]/

describe('text a person sends', () => {
  it('is cleaned in places, archives, the family name, marker kinds and names of invitations', async () => {
    await send('POST', 'places', { name: TRICK, otherNames: [{ name: `Другая${TRICK}` }] })
    await send('POST', 'repositories', { name: TRICK })
    await send('PATCH', 'settings', { familyName: TRICK })
    await send('POST', 'invites', { name: TRICK, role: 'reader' })
    const db = getDb()
    const all = JSON.stringify([db.select().from(schema.places).all(), db.select().from(schema.repositories).all(), db.select().from(schema.invites).all(), getSetting('familyName')])
    expect(all).toContain('ДругаяТула')
    expect(all).not.toMatch(HIDDEN)
  })
  it('is cleaned in a file\'s name and in what the assistant writes to the settings', async () => {
    expect((await storeUpload(Buffer.from('text'), `отчёт${TRICK}.txt`, 'u')).originalName).toBe('отчётТула.txt')
    await TOOLS.find((t) => t.name === 'update_settings')!.run({ userId: 'o', name: 'O', role: 'owner', personId: null, assistant: true }, { familyName: TRICK })
    expect(getSetting('familyName')).toBe('Тула')
  })
  it('a password stays as typed: it has to match where it is asked for again', () => {
    expect(cleanBody({ name: TRICK, password: 'a\u200Bb' })).toEqual({ name: 'Тула', password: 'a\u200Bb' })
  })
})
