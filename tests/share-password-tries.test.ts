// Wrong passwords at a link are counted for whoever tried, so one of the family cannot shut the link for the others.
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { POST } from '../app/api/share/route'
import type { Actor } from '../lib/ops/core'
import { createShare, openShare } from '../lib/ops/share'

let asked = new Headers()
vi.mock('next/headers', () => ({ headers: async () => asked }))

const owner: Actor = { userId: 'o', name: 'Owner', role: 'owner', personId: null }
const status = (token: string, password: string, who?: string) => {
  try { openShare(token, password, who); return 200 } catch (e) { return (e as { status: number }).status }
}
let link: () => string
beforeAll(() => { let n = 0; link = () => createShare(owner, { name: `l${n++}`, password: 'right-one' }).token })

describe('a link with a password', () => {
  it('stops one caller after eight wrong tries and still opens for another', () => {
    const token = link()
    for (let i = 0; i < 8; i++) expect(status(token, 'wrong', 'a')).toBe(403)
    expect(status(token, 'right-one', 'a')).toBe(429)
    expect(status(token, 'right-one', 'b')).toBe(200)
  })

  it('has a limit for all callers together, however many names a guesser takes', () => {
    const token = link()
    let i = 0
    while (i < 200 && status(token, 'wrong', `n${i}`) === 403) i++
    expect(i).toBe(100)
    expect(status(token, 'right-one', 'newcomer')).toBe(429)
  }, 60_000)

  it('tells callers apart by a device cookie where no address can be believed', async () => {
    const token = link()
    const post = async (password: string, cookie = '') => {
      asked = new Headers({ 'sec-fetch-site': 'same-origin', ...(cookie ? { cookie } : {}) })
      const res = await POST(new Request('http://localhost/api/share', { method: 'POST', body: JSON.stringify({ token, password }) }))
      return { status: res.status, device: res.headers.getSetCookie().find((c) => c.startsWith('fb_try='))?.split(';')[0] }
    }
    const first = await post('wrong')
    expect(first.device).toBeTruthy()
    for (let i = 0; i < 7; i++) expect((await post('wrong', first.device)).status).toBe(403)
    expect((await post('right-one', first.device)).status).toBe(429)
    expect((await post('right-one')).status).toBe(200)
  })
})
