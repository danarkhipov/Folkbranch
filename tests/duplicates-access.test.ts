// The table says possible duplicates are for editors and their programs (`editors.read`, docs/ACCESS.md). The REST route
// asks the same as the operation behind it; saying two people are two stays a person's.
import { describe, expect, it, vi } from 'vitest'
import type { Actor } from '../lib/ops/core'
import { createPerson } from '../lib/ops/people'
import { createToken } from '../lib/ops/tokens'

const st = vi.hoisted(() => ({ headers: new Headers() }))
vi.mock('next/headers', () => ({ headers: async () => st.headers }))

const owner: Actor = { userId: 'o', name: 'Owner', role: 'owner', personId: null }

async function call(method: 'GET' | 'POST', path: string, role: 'editor' | 'reader', body?: unknown) {
  const rest = await import('../app/api/v1/[...path]/route')
  const { token } = createToken(owner, { name: `${role}-${method}-${path}`, role, review: false })
  st.headers = new Headers({ authorization: `Bearer ${token}`, host: 'localhost', 'content-type': 'application/json' })
  const req = new Request(`http://localhost/api/v1/${path}`, { method, headers: st.headers, body: body ? JSON.stringify(body) : undefined })
  const res = await rest[method](req, { params: Promise.resolve({ path: path.split('/') }) })
  return { status: res.status, body: await res.json().catch(() => null) }
}

describe('duplicates over REST', () => {
  it('are read by an editor’s token, as find_duplicates does, and by no reader', async () => {
    const twin = () => createPerson(owner, { givenName: 'Twin', surname: 'Twinson', birthDate: '1900', living: false } as never)
    twin(); twin()
    const read = await call('GET', 'duplicates', 'editor')
    expect(read.status).toBe(200)
    expect(read.body).toHaveLength(1)
    expect((await call('GET', 'duplicates', 'reader')).status).toBe(403)
    const [{ a, b }] = read.body
    expect((await call('POST', 'duplicates/dismiss', 'editor', { a: a.id, b: b.id })).status).toBe(403)
  })
})
