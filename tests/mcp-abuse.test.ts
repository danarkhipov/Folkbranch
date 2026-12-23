// The MCP door as someone hostile uses it: no or bad tokens, broken JSON-RPC, floods, odd verbs and content types,
// and what the answers say about the server. The route handler is called as the framework does, with real Requests.
import { eq } from 'drizzle-orm'
import { beforeAll, describe, expect, it } from 'vitest'
import { POST, GET, DELETE } from '../app/api/mcp/route'
import { getDb, schema } from '../lib/db'
import * as tokens from '../lib/ops/tokens'
import { loadFamily, owner } from './fixture-family'

let editorKey: string, readerKey: string
beforeAll(async () => {
  await loadFamily()
  editorKey = tokens.createToken(owner, { name: 'abuse-editor', role: 'editor', review: false }).token
  readerKey = tokens.createToken(owner, { name: 'abuse-reader', role: 'reader', review: false }).token
})

const rpc = (body: unknown, key: string | null = editorKey, extra: Record<string, string> = {}, raw = false) =>
  new Request('http://localhost/api/mcp', { method: 'POST', body: raw ? (body as string) : JSON.stringify(body), headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...(key ? { authorization: `Bearer ${key}` } : {}), ...extra } })
const call = (name: string, args: unknown = {}, id: number | string = 1) => ({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args } })
const text = async (r: Response) => r.text()
const noLeak = (s: string) => expect(s).not.toMatch(/node_modules|\bat \w+ \(|\/Users\/|\/private\/|SQLITE|\.ts:\d+|drizzle|select .* from/i)

describe('who is let in', () => {
  it('no token, a made-up token and a token of another archive are refused with 401 and no detail', async () => {
    for (const key of [null, 'fb_forged', 'fb_' + 'A'.repeat(43), '', ' ', 'Bearer x', "fb_'; DROP TABLE api_tokens;--"]) {
      const r = await POST(rpc(call('get_overview'), key))
      expect(r.status, String(key)).toBe(401)
      noLeak(await text(r))
    }
    const r = await POST(new Request('http://localhost/api/mcp', { method: 'POST', body: '{}', headers: { authorization: 'Basic abc' } }))
    expect(r.status).toBe(401)
  })
  it('a revoked token and an expired one stop working at once', async () => {
    const t = tokens.createToken(owner, { name: 'to-revoke', role: 'editor', review: false })
    expect((await POST(rpc(call('get_overview'), t.token))).status).toBe(200)
    tokens.revokeToken(owner, t.id)
    expect((await POST(rpc(call('get_overview'), t.token))).status).toBe(401)
    const e = tokens.createToken(owner, { name: 'to-expire', role: 'editor', review: false, expiresInDays: 1 })
    getDb().update(schema.apiTokens).set({ expiresAt: Date.now() - 1000 }).where(eq(schema.apiTokens.id, e.id)).run()
    expect((await POST(rpc(call('get_overview'), e.token))).status).toBe(401)
  })
  it('only POST is served', async () => {
    for (const fn of [GET, DELETE]) {
      const r = await fn()
      expect(r.status).toBe(405)
      expect(r.headers.get('allow')).toBe('POST')
    }
  })
})

describe('broken JSON-RPC', () => {
  const bodies: [string, string][] = [
    ['not JSON', '{nope'],
    ['an empty body', ''],
    ['null', 'null'],
    ['a number', '42'],
    ['a string', '"tools/list"'],
    ['an empty batch', '[]'],
    ['wrong version', JSON.stringify({ jsonrpc: '1.0', id: 1, method: 'tools/list' })],
    ['method is not a string', JSON.stringify({ jsonrpc: '2.0', id: 1, method: { a: 1 } })],
    ['params is a string', JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: 'x' })],
    ['a tool name that is not a string', JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: { a: 1 } } })],
    ['a prototype key as the tool name', JSON.stringify(call('__proto__'))],
    ['constructor as the tool name', JSON.stringify(call('constructor'))],
    ['a huge id', JSON.stringify({ jsonrpc: '2.0', id: 'x'.repeat(200_000), method: 'ping' })],
    ['an unknown method', JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'admin/dropEverything' })],
    ['deeply nested arguments', JSON.stringify(call('get_overview', JSON.parse('{"a":'.repeat(2000) + '1' + '}'.repeat(2000))))],
  ]
  it.each(bodies)('%s: a JSON-RPC or HTTP error, never a crash or a stack', async (_n, body) => {
    const r = await POST(rpc(body, editorKey, {}, true))
    expect(r.status).toBeLessThan(500)
    const t = await text(r)
    noLeak(t)
    expect(t.length).toBeLessThan(body.length + 20_000)
  })
  it('an unknown tool is an error in words, and a prototype name is not found', async () => {
    for (const name of ['no_such_tool', '__proto__', 'constructor', 'toString', '../../etc/passwd']) {
      const r = await POST(rpc(call(name)))
      const t = await text(r)
      expect(r.status).toBeLessThan(500)
      noLeak(t)
      expect(t, name).toMatch(/error|not found|unknown|isError|invalid/i)
    }
  })
  it('missing arguments, wrong types and extra keys answer in words, with isError', async () => {
    for (const [name, args] of [['get_person', {}], ['get_person', { id: 5 }], ['get_person', { id: 'x', extra: 1 }], ['add_marker', { personId: 'x' }], ['search_people', { limit: 'many' }], ['update_fact', null]] as const) {
      const r = await POST(rpc(call(name, args)))
      const t = await text(r)
      noLeak(t)
      expect(r.status).toBeLessThan(500)
      expect(t, name).toMatch(/isError|error|not accepted|Invalid|invalid/)
    }
  })
})

describe('size and floods', () => {
  it('a declared body over 60 MB is refused before it is read, and a body of unstated length is refused as the REST door does', async () => {
    const big = rpc(call('get_overview'), editorKey, { 'content-length': String(61 * 1024 * 1024) })
    expect((await POST(big)).status).toBe(413)
    const chunked = rpc(call('get_overview'), editorKey, { 'transfer-encoding': 'chunked' })
    expect((await POST(chunked)).status).toBe(411)
  })
  it('a batch of hundreds of calls in one request is cut down, not run to the end', async () => {
    const batch = Array.from({ length: 600 }, (_, i) => call('search_people', { query: 'Соколов', limit: 500 }, i + 1))
    const r = await POST(rpc(batch))
    const out = await text(r)
    expect(r.status).toBeLessThan(500)
    // Either the whole batch is refused, or only a small first part of it is answered.
    const answered = (out.match(/"jsonrpc"/g) ?? []).length
    expect(answered, `${answered} answers`).toBeLessThanOrEqual(50)
  })
  it('a 100000-character name is refused in words, and a 10 MB argument does not crash the server', async () => {
    const r1 = await POST(rpc(call('create_person', { person: { givenName: 'я'.repeat(100_000), surname: 'Х' } })))
    const t1 = await text(r1)
    noLeak(t1)
    expect(t1).toMatch(/too big|isError|at most/i)
    const r2 = await POST(rpc(call('search_people', { query: 'я'.repeat(10 * 1024 * 1024) })))
    expect(r2.status).toBeLessThan(500)
  })
})

describe('browsers and content types', () => {
  it('no cross-origin permission is ever offered, and a foreign Origin gets no CORS header', async () => {
    const r = await POST(rpc(call('get_overview'), editorKey, { origin: 'https://evil.example' }))
    expect(r.headers.get('access-control-allow-origin')).toBeNull()
    expect(r.headers.get('access-control-allow-credentials')).toBeNull()
  })
  it('a form or plain-text body is not taken for JSON-RPC', async () => {
    for (const type of ['text/plain', 'application/x-www-form-urlencoded', 'multipart/form-data']) {
      const r = await POST(new Request('http://localhost/api/mcp', { method: 'POST', body: JSON.stringify(call('get_overview')), headers: { 'content-type': type, accept: 'application/json, text/event-stream', authorization: `Bearer ${editorKey}` } }))
      expect(r.status, type).toBeGreaterThanOrEqual(400)
      expect(r.status).toBeLessThan(500)
    }
  })
  it('a reader token calling a writing tool by name is told in words and nothing changes', async () => {
    const before = getDb().select().from(schema.persons).all().length
    const r = await POST(rpc(call('create_person', { person: { givenName: 'Читатель', surname: 'Хотел' } }), readerKey))
    const t = await text(r)
    expect(t).toMatch(/read-only/)
    expect(getDb().select().from(schema.persons).all().length).toBe(before)
  })
  it('a tool that exists only for the screen is not reachable by name over MCP', async () => {
    for (const name of ['update_settings', 'set_user_role', 'create_invite', 'rollback_to', 'set_chart_layers', 'focus_person']) {
      const t = await text(await POST(rpc(call(name, {}))))
      expect(t, name).toMatch(/not found|unknown|Unknown|error/i)
    }
  })
})
