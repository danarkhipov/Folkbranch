// A key left in a loop is stopped for the rest of its minute; guesses at the code of an empty install run out.
import { beforeAll, describe, expect, it, vi } from 'vitest'

process.env.API_PER_MINUTE = '3'
process.env.BETTER_AUTH_SECRET = 's'.repeat(64)
const st = vi.hoisted(() => ({ hdrs: new Headers() }))
vi.mock('next/headers', () => ({ headers: async () => st.hdrs, cookies: async () => ({ get: () => undefined }) }))

const owner = { userId: 'o', name: 'Owner', role: 'owner' as const, personId: null }
const get = (key: string) => {
  st.hdrs = new Headers({ host: 'localhost:3000', authorization: `Bearer ${key}` })
  return new Request('http://localhost:3000/api/v1/me', { headers: st.hdrs })
}
let keys: string[] = []
let ask: (key: string) => Promise<Response>
let mcp: (key: string, calls: number) => Promise<Response>

beforeAll(async () => {
  const { createToken } = await import('../lib/ops/tokens')
  keys = ['a', 'b', 'c'].map((name) => createToken(owner, { name, role: 'reader', review: true }).token)
  const rest = await import('../app/api/v1/[...path]/route')
  ask = (key) => rest.GET(get(key), { params: Promise.resolve({ path: ['me'] }) })
  const { POST } = await import('../app/api/mcp/route')
  mcp = (key, calls) => POST(new Request('http://localhost:3000/api/mcp', { method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: JSON.stringify(Array.from({ length: calls }, (_, id) => ({ jsonrpc: '2.0', id, method: 'tools/call', params: { name: 'get_overview', arguments: {} } }))) }))
})

describe('requests with a key', () => {
  it('stop at the key\'s share, and only that key\'s', async () => {
    for (let i = 0; i < 3; i++) expect((await ask(keys[0])).status).toBe(200)
    const stopped = await ask(keys[0])
    expect(stopped.status).toBe(429)
    expect(stopped.headers.get('retry-after')).toBe('60')
    expect((await ask(keys[1])).status).toBe(200)
  })
  it('count every call one MCP request holds', async () => {
    await mcp(keys[2], 5)
    expect((await mcp(keys[2], 1)).status).toBe(429)
  })
})

describe('an empty install', () => {
  it('takes only so many wrong setup codes', async () => {
    const { setupTries } = await import('../lib/api/rate')
    const h = new Headers()
    for (let i = 0; i < 100; i++) { expect(setupTries(h).spent).toBe(false); setupTries(h).wrong() }
    expect(setupTries(h).spent).toBe(true)
  })
})
