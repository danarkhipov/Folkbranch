/* eslint-disable @typescript-eslint/no-explicit-any -- handlers and tools are called as a table, whatever each one takes */
// Who gets what answer: every route of /api/v1, every separate handler under app/api and every agent tool, asked by every
// kind of viewer, against the answers committed in tests/access/*.txt. Those files are the owner's list of who may do what,
// kept apart from the code that decides it: read each changed cell before you accept it with `vitest -u`. The rules written
// out below hold whatever the files say. How the calls are made: tests/access/calls.ts and archive.ts.
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { MockLanguageModelV4 } from 'ai/test'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { accessRoutes } from '../lib/api/routes/access'
import { chatRoutes } from '../lib/api/routes/chats'
import { chronicleRoutes } from '../lib/api/routes/chronicle'
import { contentRoutes } from '../lib/api/routes/content'
import { exchangeRoutes } from '../lib/api/routes/exchange'
import { faceRoutes } from '../lib/api/routes/faces'
import { familyRoutes } from '../lib/api/routes/family'
import { speechRoutes } from '../lib/api/routes/speech'
import { syncRoutes } from '../lib/api/routes/sync'
import { assistantActor, assistantTools, buildAgent } from '../lib/agent/agent'
import { getDb } from '../lib/db'
import { setSetting } from '../lib/ops/settings'
import { SYNC_OPS } from '../lib/sync-server/push'
import { TOOLS } from '../lib/ops/tools'
import { buildArchive, isolation, leaksIn, VIEWERS, type Archive, type ViewerName } from './access/archive'
import { pathOf, PIXEL, request, routeRequest, syncBatch, syncChanges, THIS_PAGE, toolArgs, toolVariants } from './access/calls'

const st = vi.hoisted(() => ({ headers: new Headers() }))
vi.mock('next/headers', () => ({ headers: async () => st.headers }))

const ROUTES = [...familyRoutes, ...contentRoutes, ...exchangeRoutes, ...accessRoutes, ...speechRoutes, ...faceRoutes, ...chronicleRoutes, ...syncRoutes, ...chatRoutes]
const TOKENS = ['token_reader', 'token_review', 'token_direct', 'token_trusted'] as const
const ASSISTANTS = ['owner', 'editor', 'reader'] as const

let a: Archive
let apart: ReturnType<typeof isolation>
let rest: any
beforeAll(async () => {
  // A provider is set so that the assistant's door is open to those it is meant for; nothing here calls it, or anything else outside.
  process.env.ANTHROPIC_API_KEY = 'test'
  vi.stubGlobal('fetch', async () => { throw new Error('no network in this test') })
  vi.spyOn(console, 'error').mockImplementation(() => {})
  rest = await import('../app/api/v1/[...path]/route')
  a = await buildArchive()
  setSetting('assistantEnabled', '1')
  setSetting('assistantForReaders', '1')
  apart = isolation()
}, 60_000)
afterAll(() => { delete process.env.ANTHROPIC_API_KEY; delete process.env.FOLKBRANCH_DEMO; vi.unstubAllGlobals(); vi.restoreAllMocks() })

/** One call by one viewer, and nothing left of it afterwards but what `after` read. */
async function ask(viewer: ViewerName, req: Request, call: (req: Request) => Promise<Response> | Response, after?: () => void, run = apart) {
  if (viewer === 'demo') process.env.FOLKBRANCH_DEMO = '1'
  try {
    return await run(async () => {
      setSetting('language', 'en')
      st.headers = req.headers
      const res = await call(req)
      const stream = res.headers.get('content-type')?.includes('event-stream')
      if (stream) await res.body?.cancel()
      const text = stream ? '' : Buffer.from(await res.arrayBuffer()).toString('utf8')
      after?.()
      return { status: res.status, text }
    })
  } finally { delete process.env.FOLKBRANCH_DEMO }
}
const callRoute = (viewer: ViewerName, r: { method: string; path: string }, after?: () => void, at?: string, query?: string) => {
  const url = at ?? pathOf(r, a.ids)
  return ask(viewer, routeRequest(r, a.ids, a.headers[viewer], url, query), (req) => rest[r.method](req, { params: Promise.resolve({ path: url.split('/') }) }), after)
}

/** Rows and columns as text a person can read in a diff: the widths are fixed, so a changed cell changes its own line only. */
function table(columns: readonly string[], rows: [string, string[]][]) {
  const line = (name: string, cells: readonly string[]) => (name.padEnd(38) + cells.map((c, i) => c.padEnd(columns[i].length + 2)).join('')).trimEnd()
  return [line('', columns), ...rows.map(([name, cells]) => line(name, cells))].join('\n') + '\n'
}

// ── What the archive holds, to see whether a call wrote ─────────────────────────────────────────────────────
const RECORDS = ['persons', 'parent_child', 'unions', 'ties', 'pages', 'media', 'media_tags', 'stories', 'story_people', 'places', 'repositories', 'contacts', 'chronicle', 'marker_kinds', 'views', 'duplicate_dismissals', 'history'] as const
const ACCESS = ['api_tokens', 'invites', 'share_links', 'story_requests'] as const
const known = (names: readonly string[]) => names.filter((n) => getDb().$client.prepare("select 1 from sqlite_master where type = 'table' and name = ?").get(n))
const contents = (names: readonly string[]) => createHash('sha1').update(JSON.stringify(known(names).map((n) => getDb().$client.prepare(`select * from ${n}`).all()))).digest('hex')
/** What a person may keep of their own without changing the archive: watched one by one, and written down below. */
const BESIDE = ['assistant_chats', 'proposals', 'settings', 'user'] as const
// Not the language, which this file sets before every call, nor the counts of what was used.
const besideNow = () => BESIDE.map((n) => (n === 'settings' ? createHash('sha1').update(JSON.stringify(getDb().$client.prepare("select * from settings where key <> 'language' and key not like 'stats.%' and key not like 'aiUsage:%' order by key").all())).digest('hex') : contents([n])))
/** Rows that let someone in. When a token was last used is not one of the things it hands out. */
const doors = () => JSON.stringify(known(ACCESS).map((n) => getDb().$client.prepare(`select id from ${n}`).all()))

/** What each viewer's writes changed, filled by the sweep of the routes and of the tools. */
const wrote: { who: string; what: string; records: boolean; doors: boolean; beside: string[]; status: string }[] = []

describe('who may call what', () => {
  it('every route of the API answers each viewer as the committed table says', async () => {
    const before = { records: contents(RECORDS), doors: doors(), beside: besideNow() }
    const rows: [string, string[]][] = []
    for (const r of ROUTES) {
      const cells: string[] = []
      for (const viewer of VIEWERS) {
        let records = false, opened = false, beside: string[] = []
        const { status } = await callRoute(viewer, r, () => { records = contents(RECORDS) !== before.records; opened = doors() !== before.doors; beside = BESIDE.filter((_, i) => besideNow()[i] !== before.beside[i]) })
        cells.push(String(status))
        wrote.push({ who: viewer, what: `${r.method} ${r.path}`, records, doors: opened, beside, status: String(status) })
      }
      rows.push([`${r.method} ${r.path}`, cells])
    }
    expect(contents(RECORDS)).toBe(before.records)
    await expect(table(VIEWERS, rows)).toMatchFileSnapshot('access/routes.txt')
  }, 240_000)

  it('every change in a page’s batch is refused to a reader and made for whoever may make it', async () => {
    const before = contents(RECORDS)
    expect(Object.keys(syncChanges(a.ids)).sort(), 'a new kind of change: say what it looks like in tests/access/calls.ts').toEqual(Object.keys(SYNC_OPS).sort())
    for (const viewer of ['owner', 'editor', 'reader', 'reader_card'] as const) for (const name of Object.keys(SYNC_OPS)) {
      let wrote = false
      const { status, text } = await ask(viewer, request('POST', 'api/v1/sync/push', a.headers[viewer], syncBatch(a.ids, name), THIS_PAGE), (req) => rest.POST(req, { params: Promise.resolve({ path: ['sync', 'push'] }) }), () => { wrote = contents(RECORDS) !== before })
      const [answer] = JSON.parse(text).results
      const may = !viewer.startsWith('reader')
      expect([status, answer.status, answer.httpStatus, wrote], `${name} by ${viewer}: ${text}`).toEqual(may ? [200, 'applied', undefined, true] : [200, 'rejected', 403, false])
    }
  }, 60_000)

  /** Each file under app/api that is not the API above, with one call for each thing it does. */
  const HANDLERS: Record<string, [string, () => { req: (who: Record<string, string>) => Request; call: (req: Request, m: any) => any }][]> = (() => {
    const plain = (method: string, url: () => string, body?: () => unknown, extra?: Record<string, string>, params: () => object = () => ({})) => () => ({ req: (who: Record<string, string>) => request(method, url(), who, body?.(), extra), call: (req: Request, m: any) => m[method](req, { params: Promise.resolve(params()) }) })
    const file = () => { const f = new FormData(); f.set('file', new File([PIXEL], 'x.png', { type: 'image/png' })); return f }
    const voice = () => { const f = new FormData(); f.set('audio', new File([new Uint8Array(Buffer.concat([Buffer.from('OggS'), Buffer.alloc(200)]))], 'x.ogg', { type: 'audio/ogg' })); return f }
    return {
      'archive/route.ts': [['GET archive', plain('GET', () => 'api/archive')], ['GET archive?estimate', plain('GET', () => 'api/archive?estimate=1')], ['POST archive', plain('POST', () => 'api/archive')]],
      'family-file/route.ts': [['GET family-file', plain('GET', () => 'api/family-file')]],
      // An empty question is a bad one: those let in are told so, and no model is asked.
      'agent/route.ts': [['POST agent', plain('POST', () => 'api/agent', () => ({}))]],
      'agent/files/route.ts': [['POST agent/files', plain('POST', () => 'api/agent/files', file)]],
      'agent/files/[id]/route.ts': [['GET agent/files/:id', plain('GET', () => 'api/agent/files/none', undefined, undefined, () => ({ id: 'none' }))]],
      'mcp/route.ts': [['POST mcp', plain('POST', () => 'api/mcp', () => ({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }), { accept: 'application/json, text/event-stream' })], ['GET mcp', plain('GET', () => 'api/mcp')], ['DELETE mcp', plain('DELETE', () => 'api/mcp')]],
      'events/route.ts': [['GET events', plain('GET', () => 'api/events')]],
      'share/route.ts': [['POST share', plain('POST', () => 'api/share', () => ({ token: a.ids.shareTree }))]],
      'tell/[token]/route.ts': [['POST tell/:token', plain('POST', () => `api/tell/${a.ids.story}`, voice, undefined, () => ({ token: a.ids.story }))], ['POST tell/:wrong', plain('POST', () => 'api/tell/wrong', voice, undefined, () => ({ token: 'wrong' }))]],
      'health/route.ts': [['GET health', plain('GET', () => 'api/health')]],
      'version/route.ts': [['GET version', plain('GET', () => 'api/version')]],
      'auth/[...all]/route.ts': [['GET auth/get-session', plain('GET', () => 'api/auth/get-session')], ['POST auth/sign-out', plain('POST', () => 'api/auth/sign-out', () => ({}))]],
      'demo/session/route.ts': [['POST demo/session', plain('POST', () => 'api/demo/session')]],
      'demo/usage/route.ts': [['GET demo/usage', plain('GET', () => 'api/demo/usage')], ['POST demo/usage', plain('POST', () => 'api/demo/usage', () => ({ aiOffDay: '2020-01-01' }))]],
    }
  })()

  it('every separate handler does too, and none is missing here', async () => {
    const api = path.join(__dirname, '../app/api')
    const files = (fs.readdirSync(api, { recursive: true }) as string[]).filter((f) => f.endsWith('route.ts') && !f.startsWith('v1')).sort()
    expect(Object.keys(HANDLERS).sort(), 'a new handler under app/api: say how it is called, and read what it answers to whom').toEqual(files)
    const rows: [string, string[]][] = []
    for (const [name, calls] of Object.entries(HANDLERS)) {
      const m = await import(/* @vite-ignore */ path.join(api, name))
      const methods = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'].filter((v) => v in m)
      expect([...new Set(calls.map(([label]) => label.split(' ')[0]))].sort(), `${name}: a method it answers has no call here`).toEqual(methods.sort())
      for (const [label, make] of calls) {
        const cells: string[] = []
        for (const viewer of VIEWERS) {
          const { req, call } = make()
          const { status, text } = await ask(viewer, req(a.headers[viewer]), (r) => call(r, m), undefined, label === 'GET archive' ? (fn) => fn() : apart)
          cells.push(String(status))
          if (label !== 'POST tell/:token') expect(leaksIn(viewer, text.replaceAll(/"name":"ACCT-(READER|CARD)"/g, '')), `${label} to ${viewer}`).toEqual([])
        }
        rows.push([label, cells])
      }
    }
    await expect(table(VIEWERS, rows)).toMatchFileSnapshot('access/handlers.txt')
  }, 120_000)

  it('every agent tool does too: offered or not, asked about or not, done, queued or refused', async () => {
    const before = { records: contents(RECORDS), doors: doors(), beside: besideNow() }
    const mcp = await import('../app/api/mcp/route')
    const say = async (viewer: ViewerName, method: string, params: object, after?: () => void) => {
      const { text } = await ask(viewer, request('POST', 'api/mcp', a.headers[viewer], { jsonrpc: '2.0', id: 1, method, params }, { accept: 'application/json, text/event-stream' }), (r) => mcp.POST(r), after)
      return JSON.parse(text).result as any
    }
    // Refused for who asked. Anything else that went wrong is a call this table makes badly, and would hide a missing refusal.
    const REFUSED = /^This key is (read-only: writing needs|not allowed to use this tool)|Tool \S+ not found|^forbidden$|^only the owner replaces the whole tree/
    const outcome = (failed: boolean, text: string) => (failed ? (/server error/.test(text) ? 'ERROR' : REFUSED.test(text) ? 'refused' : `failed: ${text.slice(0, 60)}`) : text.includes('"pending_review"') ? 'review' : 'done')
    const offered: Record<string, Set<string>> = {}
    for (const viewer of TOKENS) offered[viewer] = new Set((await say(viewer, 'tools/list', {})).tools.map((t: any) => t.name))
    const rows: [string, string[]][] = []
    // The same tool can ask for more than one thing.
    const calls = TOOLS.flatMap(({ name }) => [{ name, label: name, more: {} as object }, ...(toolVariants(a.ids)[name] ?? []).map(([how, more]) => ({ name, label: `${name}, ${how}`, more }))])
    for (const { name, label, more } of calls) {
      const cells: string[] = []
      for (const viewer of TOKENS) {
        const args = { ...toolArgs(a.ids, a.ids.own[viewer])[name], ...more }
        expect(Object.keys(toolArgs(a.ids)), `${name}: add its arguments to tests/access/calls.ts`).toContain(name)
        let records = false, opened = false, beside: string[] = []
        const r = await say(viewer, 'tools/call', { name, arguments: args }, () => { records = contents(RECORDS) !== before.records; opened = doors() !== before.doors; beside = BESIDE.filter((_, i) => besideNow()[i] !== before.beside[i]) })
        const text = (r.content as any[]).map((c) => c.text ?? '').join('')
        const got = outcome(!!r.isError, text)
        cells.push(offered[viewer].has(name) ? got : '-')
        if (!offered[viewer].has(name)) expect(got, `${name} is not offered to ${viewer}, and still answers`).toBe('refused')
        wrote.push({ who: viewer, what: name, records, doors: opened, beside, status: got })
      }
      for (const role of ASSISTANTS) {
        const person = a.accounts[role]
        const tool = (assistantTools(assistantActor(person)) as any)[name]
        if (!tool) { cells.push('-'); continue }
        const args = { ...toolArgs(a.ids, undefined, a.files[role])[name], ...more }
        const asked = async (trustWrites: boolean) => { const s = await (buildAgent(person, { model: new MockLanguageModelV4(), trustWrites }) as any).settings.toolApproval({ toolCall: { toolCallId: `c-${name}`, toolName: name, input: args } }); return typeof s === 'string' ? s : s?.type }
        const [first, allowed] = [await asked(false), await asked(true)]
        const approval = first === 'denied' ? 'never' : first === 'not-applicable' ? 'at once' : allowed === 'not-applicable' ? 'asks' : 'always asks'
        let records = false, opened = false, beside: string[] = []
        const got = await apart(async () => {
          setSetting('language', 'en')
          const at = { records: contents(RECORDS), doors: doors(), beside: besideNow() }
          try {
            const out = await tool.execute(args, {})
            let last = out
            if (out?.[Symbol.asyncIterator]) for await (const x of out) last = x
            return outcome(false, JSON.stringify(last) ?? '')
          } catch (e) { return outcome(true, (e as Error).message) }
          // Read before the call is taken back.
          finally { records = contents(RECORDS) !== at.records; opened = doors() !== at.doors; beside = BESIDE.filter((_, i) => besideNow()[i] !== at.beside[i]) }
        })
        cells.push(`${approval}, ${got}`)
        wrote.push({ who: `assistant_${role}`, what: name, records, doors: opened, beside, status: got })
      }
      rows.push([label, cells])
    }
    await expect(table([...TOKENS, ...ASSISTANTS.map((r) => `assistant_of_${r}`)], rows)).toMatchFileSnapshot('access/tools.txt')
    // A tool nobody could use here would hide who may use it. This one needs an owner on the Import screen.
    const never = rows.filter(([, cells]) => !cells.some((c) => c.endsWith('done'))).map(([name]) => name)
    expect(never).toEqual(['import_gedcom, replacing the tree'])
  }, 240_000)
})

describe('whatever the tables say', () => {
  const by = (who: string[]) => wrote.filter((w) => who.includes(w.who))
  const named = (list: typeof wrote) => list.map((w) => `${w.who}: ${w.what} (${w.status})`)
  it('the sweeps above ran', () => expect(wrote.length).toBeGreaterThan(ROUTES.length * VIEWERS.length + TOOLS.length))
  it('a reader, a guest, a reader’s token, a story link and a stranger never write a record', () => {
    expect(named(by(['reader', 'reader_card', 'guest_tree', 'guest_branch', 'token_reader', 'story_link', 'anonymous', 'assistant_reader']).filter((w) => w.records || w.doors))).toEqual([])
  })
  it('the assistants were seen to write, so their silence elsewhere means something', () => {
    expect(by(['assistant_owner']).filter((w) => w.records).length).toBeGreaterThan(20)
  })
  it('beside the records, those who change nothing write only what is written down here', async () => {
    const lines = by(['reader', 'reader_card', 'guest_tree', 'guest_branch', 'token_reader', 'story_link', 'anonymous', 'assistant_reader']).filter((w) => w.beside.length).map((w) => `${w.who.padEnd(17)}${w.what}: ${w.beside.join(', ')}`)
    await expect(lines.sort().join('\n') + '\n').toMatchFileSnapshot('access/own-writes.txt')
  })
  it('a token whose edits go to review writes nothing until a person accepts, but may take back its own accepted change', () => {
    expect(named(by(['token_review']).filter((w) => w.records))).toEqual(['token_review: undo (done)', 'token_review: undo_person (done)'])
  })
  it('nobody but a signed-in person ever makes a token, an invitation or a link for viewing', () => {
    const makers = /^POST (tokens|invites|shares)$/
    for (const w of wrote.filter((x) => makers.test(x.what))) if (!['owner'].includes(w.who)) expect([401, 403], `${w.who}: ${w.what}`).toContain(Number(w.status))
  })
  it('a guest, a story link and a stranger reach no way in the archive but reading', () => {
    for (const w of by(['guest_tree', 'guest_branch', 'story_link', 'anonymous']).filter((x) => /^(POST|PUT|PATCH|DELETE) /.test(x.what))) expect(['401', '403'], `${w.who}: ${w.what}`).toContain(w.status)
  })
  it('a token never reaches people with access, keys, settings, backups, sign-in or updates', () => {
    const closed = /^[A-Z]+ (tokens|invites|shares|users|settings|ai|ai-settings|assistant|sign-in-methods|backups|update|stats|setup|transcription|transcribe|faces|stories|story-requests|persons\/:id\/(contacts|stories)|merge|proposals\/:id|sync)(\/|$)/
    // What a merge would do is a read for editors, as the operation and the assistant's tool have it; the merge itself stays shut.
    const allowed = named(by([...TOKENS]).filter((w) => closed.test(w.what) && w.what !== 'GET merge/preview' && !['401', '403', '404'].includes(w.status)))
    expect(allowed).toEqual([])
  })
  it('only an owner changes who may do what', () => {
    const owners = /^(POST|PUT|PATCH|DELETE) (tokens|invites|shares|users|settings|ai|ai-settings|assistant\/provider|sign-in-methods|backups|update|genogram|chart-look|chronicle)(\/:(id|service)|\/keys|\/custom|\/keys\/:service|\/custom\/.*|\/full|\/now)?$/
    const others = wrote.filter((w) => owners.test(w.what) && !['owner', 'demo'].includes(w.who) && !['401', '403'].includes(w.status))
    expect(named(others)).toEqual([])
  })
})

describe('no answer tells a viewer what they may not know', () => {
  it('a file made with the living left out holds nobody a reader may not see, whoever makes it', async () => {
    const { actorFromToken } = await import('../lib/ops/tokens')
    for (const actor of [assistantActor(a.accounts.owner), assistantActor(a.accounts.editor), assistantActor(a.accounts.reader), actorFromToken(a.headers.token_direct.authorization.slice(7))!]) for (const name of ['export_text', 'export_gedcom']) {
      const tool = TOOLS.find((t) => t.name === name)!
      const file = JSON.stringify(await tool.run(actor, tool.input.parse({})))
      expect(file, name).toContain('DEAD-NAME')
      expect(file.match(/(ALIVE|SECRET)-(NAME|TOWN|ROLE)[A-Z-]*/g), `${name} for ${actor.name}`).toBeNull()
    }
  })
  const texts = () => [...new Set(Object.values(a.ids).filter((v): v is string => typeof v === 'string')), 'gedcom-kept']
  it('over the API, whatever id is asked about', async () => {
    const found: string[] = []
    for (const viewer of ['reader', 'reader_card', 'guest_tree', 'guest_branch', 'token_reader', 'token_direct', 'story_link', 'anonymous'] as const) {
      for (const r of ROUTES.filter((x) => x.method === 'GET' || x.path === 'text/preview')) {
        const parts = r.path.match(/:\w+/g) ?? []
        const paths = parts.length === 1 && !/^(sync|chronicle|ai|sign-in)/.test(r.path) ? texts().map((id) => r.path.replace(/:\w+/, id)) : [undefined]
        const queries = r.path === 'search' ? ['ALIVE-NAME', 'SECRET-NAME', 'ALIVE-TOWN', 'Cousin', 'TIE-SENSITIVE', 'MARK-HEALTH', 'KEPT-LINE'].map((q) => `q=${q}`) : r.path === 'gedcom/export' ? ['', 'health=include', 'living=hide', 'version=7.0'] : r.path === 'chronicle' ? ['', 'display=1&lang=en&archiveLang=en'] : [undefined]
        for (const p of paths) for (const q of queries) {
          const { status, text } = await callRoute(viewer, r, undefined, p, q)
          // Each account is told its own name.
          const said = r.path === 'me' ? text.replace(/"name":"[^"]*"/, '') : text
          for (const word of leaksIn(viewer, said)) found.push(`${viewer}: ${r.method} ${p ?? r.path}${q ? `?${q}` : ''} (${status}) tells ${word}`)
        }
      }
    }
    expect(found).toEqual([])
  }, 240_000)

  it('through the tools of a token or the assistant', async () => {
    const { actorFromToken } = await import('../lib/ops/tokens')
    const secret = (v: ViewerName) => a.headers[v].authorization.slice('Bearer '.length)
    const who = {
      ...Object.fromEntries(TOKENS.map((v) => [v, actorFromToken(secret(v))!])),
      assistant_owner: assistantActor(a.accounts.owner), assistant_editor: assistantActor(a.accounts.editor), assistant_reader: assistantActor(a.accounts.reader),
    }
    const { toolsFor } = await import('../lib/ops/tools')
    const found: string[] = []
    for (const [viewer, actor] of Object.entries(who)) {
      const reads = toolsFor(actor, actor.tokenId ? 'mcp' : 'assistant').filter((t) => /^(get|list|find|search|query|export|how|count|preview|show|focus|view)_/.test(t.name) && !['list_users', 'list_invites', 'list_story_requests'].includes(t.name))
      expect(reads.length).toBeGreaterThan(25)
      // Names alone are not enough here. A saved position or a folded branch also identifies the person.
      const list = reads.find((t) => t.name === 'list_views')!
      const { dead, alive, secret: privateId } = a.ids
      const publicOnly = viewer === 'assistant_reader' || viewer === 'token_reader'
      expect(await list.run(actor, {}), viewer).toContainEqual(expect.objectContaining({
        name: 'VIEW-FREE',
        collapsed: publicOnly ? [dead] : [dead, alive, privateId],
        pins: publicOnly ? { [dead]: 5 } : { [dead]: 5, [alive]: 10, [privateId]: 15 },
      }))
      for (const t of reads) {
        const probes = [{}, { hideLiving: false }, { limit: 500 }, { query: 'ALIVE-NAME' }, { query: 'SECRET-NAME' }, { query: 'MARK-HEALTH' }, { query: 'KEPT-LINE' }, { name: 'ALIVE-NAME' }, { key: 'entry1' }, { ids: [a.ids.alive, a.ids.secret, a.ids.dead] },
          ...texts().flatMap((id) => [{ id }, { personId: id }]), { from: a.ids.alive, to: a.ids.dead }, { from: a.ids.dead, to: a.ids.secret }, toolArgs(a.ids)[t.name]]
        for (const probe of probes) {
          const input = t.input.safeParse(probe)
          if (!input.success) continue
          const out = await apart(async () => JSON.stringify(await t.run(actor, input.data))).catch((e) => String(e.message))
          for (const word of leaksIn(viewer, out ?? '')) found.push(`${viewer}: ${t.name} ${JSON.stringify(probe).slice(0, 80)} tells ${word}`)
        }
      }
    }
    expect([...new Set(found)]).toEqual([])
  }, 240_000)
})
