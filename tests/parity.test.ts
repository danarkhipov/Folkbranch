/* eslint-disable @typescript-eslint/no-explicit-any -- tool answers are read as the JSON they are */
// What a person does on the screen, an outside agent over MCP and the built-in assistant can do too, unless it is
// listed here with the reason it must not. A new route or operation with no tool and no reason fails the last test.
import { ruleOf } from '../lib/access/policy'
import { forPrograms, type Route } from '../lib/api/route-primitives'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import sharp from 'sharp'
import { beforeAll, describe, expect, it } from 'vitest'
import { assistantActor } from '../lib/agent/agent'
import { getDb, schema } from '../lib/db'
import { accessRoutes } from '../lib/api/routes/access'
import { chronicleRoutes } from '../lib/api/routes/chronicle'
import { contentRoutes } from '../lib/api/routes/content'
import { exchangeRoutes } from '../lib/api/routes/exchange'
import { familyRoutes } from '../lib/api/routes/family'
import { faceRoutes } from '../lib/api/routes/faces'
import { speechRoutes } from '../lib/api/routes/speech'
import { buildMcpServer } from '../lib/mcp'
import { OpError, type Actor } from '../lib/ops/core'
import { uploadMedia } from '../lib/ops/media'
import { createRequest, requestInfo } from '../lib/ops/story-requests'
import { OPS } from '../lib/ops/registry'
import { offered, TOOLS, toolsFor } from '../lib/ops/tools'
import { OUTPUTS } from '../lib/ops/outputs'
import { stepLabel, TOOL_NAMES } from '../lib/agent/labels'
import { acceptProposal, dispatch, listProposals } from '../lib/ops/proposals'
import { z } from 'zod'
import { editor, loadFamily, owner, reader } from './fixture-family'

let f: Awaited<ReturnType<typeof loadFamily>>
beforeAll(async () => { f = await loadFamily() })

const token = (review: boolean): Actor => ({ userId: 'u-token', name: 'Агент', role: 'editor', personId: null, tokenId: review ? 't-review' : 't-direct', review })
const tool = (name: string) => TOOLS.find((t) => t.name === name)!
const run = (a: Actor, name: string, args: Record<string, unknown> = {}) => { const t = tool(name); return Promise.resolve().then(() => t.run(a, t.input.parse(args))) as Promise<any> }
const asAssistant = (a: Actor) => assistantActor(a)

describe('links that ask a relative for a story', () => {
  it('no token makes one, however far it is trusted; a list of them never shows the link', async () => {
    for (const t of [token(true), token(false), { ...token(false), trustBulk: true }]) {
      await expect(run(t, 'create_story_request', { personId: f.nikolai.id })).rejects.toMatchObject({ status: 403 })
      expect(toolsFor(t, 'mcp').map((x) => x.name)).not.toContain('create_story_request')
    }
    const { token: secret } = createRequest(editor, { personId: f.nikolai.id, tellerName: 'Тётя Нина', question: 'Как вы познакомились?' })
    expect(requestInfo(secret)).toMatchObject({ about: expect.stringContaining('Соколов') })
    const listed = await run(token(false), 'list_story_requests')
    expect(listed).toHaveLength(1)
    expect(listed[0]).toMatchObject({ personId: f.nikolai.id, tellerName: 'Тётя Нина', waiting: 0, state: 'waiting for a recording' })
    expect(JSON.stringify(listed)).not.toContain(secret)
    expect(Object.keys(listed[0])).not.toContain('tokenHash')
  })

  it('the model of the assistant never sees the link; the person does', async () => {
    const def = tool('create_story_request')
    const out = await run(asAssistant(owner), 'create_story_request', { personId: f.ivan.id })
    expect(out.link).toMatch(/^\/tell\//)
    expect(JSON.stringify(def.forModel!(out))).not.toContain(out.link.slice(6))
    expect(def.forModel!(out)).toMatchObject({ created: true })
  })

  it('a reader cannot see or make any', async () => {
    for (const name of ['list_story_requests', 'create_story_request', 'revoke_story_request']) expect(toolsFor(reader, 'assistant').map((t) => t.name), name).not.toContain(name)
    await expect(run(reader, 'list_story_requests')).rejects.toBeInstanceOf(OpError)
  })

  it('closing one ends the link; a token’s wish to close it waits for a person, and an unknown id is an error', async () => {
    const { token: secret } = createRequest(editor, { personId: f.maria.id })
    const id = (await run(editor, 'list_story_requests')).find((r: any) => r.personId === f.maria.id).id
    expect(await run(token(false), 'revoke_story_request', { id })).toMatchObject({ status: 'pending_review' })
    expect(requestInfo(secret)).not.toBeNull()
    acceptProposal(editor, listProposals(editor)[0].id)
    expect(requestInfo(secret)).toBeNull()
    await expect(run(asAssistant(editor), 'revoke_story_request', { id })).rejects.toMatchObject({ status: 404 })
  })
})

describe('merging', () => {
  it('shows what a merge would do and why one is refused, but a merge is still a person’s own act', async () => {
    const refused = await run(editor, 'preview_merge', { keepId: f.nikolai.id, dropId: f.ivan.id })
    expect(typeof refused.blocked).toBe('string')
    expect(refused.blocked.length).toBeGreaterThan(10)
    const { createPerson } = await import('../lib/ops/people')
    const p1 = createPerson(owner, { givenName: 'Пётр', surname: 'Сравнимов', birthDate: '1950' }), p2 = createPerson(owner, { givenName: 'Пётр', surname: 'Сравнимов', birthDate: '1951' })
    const fine = await run(editor, 'preview_merge', { keepId: p1.id, dropId: p2.id })
    expect(fine.blocked).toBeNull()
    expect(fine.fields.length).toBeGreaterThan(5)
    expect(TOOLS.some((t) => t.name === 'merge_people')).toBe(false)
    await expect(run(reader, 'preview_merge', { keepId: f.maria.id, dropId: f.varvara.id })).rejects.toBeInstanceOf(OpError)
  })

  it('finds cards that may be one person', async () => {
    const twin = (await import('../lib/ops/people')).createPerson(owner, { givenName: 'Иван', surname: 'Соколов', birthDate: '1890', birthPlace: 'Тула' })
    const found = await run(editor, 'find_duplicates')
    expect(found.some((d: any) => [d.a.id, d.b.id].includes(twin.id) && [d.a.id, d.b.id].includes(f.ivan.id))).toBe(true)
  })

  it('merges two records of one place as one history entry, and one undo brings them back', async () => {
    const places = await import('../lib/ops/places')
    const a = places.savePlace(owner, null, { name: 'Озёрки', kind: 'Деревня', lat: 55.1, lon: 37.1 })
    const b = places.savePlace(owner, null, { name: 'озерки', kind: 'Деревня' })
    const similar = await run(editor, 'list_similar_places')
    expect(similar.some((p: any) => [p.a.id, p.b.id].sort().join() === [a.id, b.id].sort().join())).toBe(true)
    const before = getDb().select().from(schema.history).all().length
    await run(asAssistant(editor), 'merge_places', { keepId: a.id, dropId: b.id })
    expect(getDb().select().from(schema.history).all().length).toBe(before + 1)
    expect(places.listPlaces(owner).some((p) => p.id === b.id)).toBe(false)
    expect(ruleOf(tool('merge_places').access)).toMatchObject({ risk: 'danger', min: 'editor' })
    // A token whose edits go to review only queues it.
    const c = places.savePlace(owner, null, { name: 'Берёзки' })
    const d = places.savePlace(owner, null, { name: 'берёзки' })
    expect(await run(token(true), 'merge_places', { keepId: c.id, dropId: d.id })).toMatchObject({ status: 'pending_review' })
    expect(places.listPlaces(owner).some((p) => p.id === d.id)).toBe(true)
  })
})

describe('rolling back', () => {
  it('rollback_to is the owner’s, in the chat only; undo_person is an editor’s, and both are asked for every time', () => {
    expect(ruleOf(tool('rollback_to').access)).toMatchObject({ risk: 'danger', min: 'owner', doors: ['session', 'assistant'] })
    expect(ruleOf(tool('undo_person').access)).toMatchObject({ risk: 'undo', min: 'editor', doors: ['session', 'token', 'assistant'] })
    expect(toolsFor(editor, 'assistant').map((t) => t.name)).not.toContain('rollback_to')
    expect(toolsFor(token(false), 'mcp').map((t) => t.name)).not.toContain('rollback_to')
    expect(toolsFor(owner, 'assistant').map((t) => t.name)).toContain('rollback_to')
  })

  it('undo_person takes back one card’s part of a change, by the token that made it', async () => {
    const t = token(false)
    const made = await run(t, 'create_person', { person: { givenName: 'Отмена', surname: 'Тестова' } })
    const id = made.id as string
    const entry = getDb().select().from(schema.history).all().filter((h) => h.tokenId === 't-direct' && h.changes.includes(id)).at(-1)!
    expect(await run(t, 'undo_person', { historyId: entry.id, personId: id })).toMatchObject({ undone: true })
    // Another token's change is not this token's to undo.
    const other = await run({ ...t, tokenId: 't-other' }, 'create_person', { person: { givenName: 'Чужой', surname: 'Тестов' } })
    const theirs = getDb().select().from(schema.history).all().filter((h) => h.tokenId === 't-other' && h.changes.includes(other.id)).at(-1)!
    await expect(run(t, 'undo_person', { historyId: theirs.id, personId: other.id })).rejects.toMatchObject({ status: 403 })
  })

  it('rollback_to takes back the owner’s chosen change and the ones after it', async () => {
    const o = asAssistant(owner)
    const first = await run(o, 'create_person', { person: { givenName: 'Первый', surname: 'Откатов' } })
    const second = await run(o, 'create_person', { person: { givenName: 'Второй', surname: 'Откатов' } })
    const entry = getDb().select().from(schema.history).all().filter((h) => !h.undoOf && h.changes.includes(first.id)).at(-1)!
    expect((await run(o, 'rollback_to', { historyId: entry.id })).count).toBeGreaterThanOrEqual(2)
    const left = (await import('../lib/ops/people')).getGraph(owner).persons.map((p) => p.id)
    expect(left).not.toContain(first.id)
    expect(left).not.toContain(second.id)
  })
})

describe('a photo over MCP', () => {
  async function client(a: Actor) {
    const [x, y] = InMemoryTransport.createLinkedPair()
    await buildMcpServer(a).connect(y)
    const c = new Client({ name: 'test', version: '1' })
    await c.connect(x)
    return c
  }

  it('comes back as the picture, small enough to send, and a living relative’s photo is refused to a reader', async () => {
    const jpeg = await sharp({ create: { width: 3000, height: 2000, channels: 3, background: '#a33' } }).jpeg().toBuffer()
    const photo = await uploadMedia(owner, jpeg, 'большое.jpg', f.ivan.id)
    const c = await client(token(false))
    const res = (await c.callTool({ name: 'view_photo', arguments: { id: photo.id } })) as { content: { type: string; data?: string; mimeType?: string }[] }
    const image = res.content.find((p) => p.type === 'image')!
    expect(image.mimeType).toBe('image/jpeg')
    expect((await sharp(Buffer.from(image.data!, 'base64')).metadata()).width).toBeLessThanOrEqual(1568)
    const secret = await uploadMedia(owner, jpeg, 'живой.jpg', f.living.id)
    const readerClient = await client({ userId: 'r', name: 'Читатель', role: 'reader', personId: null, tokenId: 't-reader', review: true })
    const denied = (await readerClient.callTool({ name: 'view_photo', arguments: { id: secret.id } })) as { isError?: boolean }
    expect(denied.isError).toBe(true)
  })
})

// ── Parity ──────────────────────────────────────────────────────────────────────────────────────────────

/** Operations an agent has no tool for, and why. */
const OP_ALLOWLIST: Record<string, string> = {
  create_story: 'needs an audio recording uploaded with it, which a tool call cannot carry; a story arrives through a link (create_story_request) or the app, and waits for review',
}
/** Operations that are tools for the assistant only. */
const ASSISTANT_ONLY_OPS: Record<string, string> = {
  rollback_to: 'takes back everyone’s later changes: the owner, in the chat, asked each time; a token is never the owner',
}

/** Routes a token may call, and the tool that does the same. */
const ROUTE_TOOL: Record<string, string> = {
  'GET proposals': 'my_proposals', 'GET proposals/mine': 'my_proposals',
  'GET search': 'search_archive', 'GET guide': 'describe_app', 'GET gaps': 'find_gaps', 'GET history': 'get_history',
  'GET media': 'list_photos', 'GET media/:id': 'list_photos', 'GET media/:id/file': 'view_photo', 'GET persons/:id/media': 'list_photos',
  'GET text/export': 'export_text', 'POST text/preview': 'preview_text', 'GET gedcom/export': 'export_gedcom',
  'GET places': 'list_places', 'GET marker-kinds': 'list_markers', 'GET genogram': 'list_markers', 'GET tie-kinds': 'list_tie_kinds', 'GET place-guesses': 'get_place_suggestions',
  'GET chronicle': 'list_chronicle', 'GET chronicle/switches': 'list_chronicle', 'GET chronicle/:key/shape': 'list_chronicle',
  'GET me': 'get_overview', 'GET graph': 'get_person', 'GET pages/:id': 'get_page', 'GET persons/:id/pages': 'list_pages',
  'GET persons/:id/stories': 'GAP',
  'GET persons/:id/history': 'GAP', 'GET repositories': 'list_archives', 'GET views': 'list_views', 'GET persons/:id/avatar': 'GAP', 'GET avatars': 'GAP', 'GET stories/:id/audio': 'GAP',
}
/** The same, for what only a signed-in person may call: either a tool exists, or the reason it must not. */
const HUMAN_TOOL: Record<string, string> = {
  'GET story-requests': 'list_story_requests', 'POST story-requests': 'create_story_request', 'DELETE story-requests/:id': 'revoke_story_request',
  'GET duplicates': 'find_duplicates', 'GET merge/preview': 'preview_merge',
  'POST places': 'create_place', 'PUT places/:id': 'update_place', 'POST places/:id/merge': 'merge_places', 'POST place-guesses': 'update_place',
  'GET settings': 'get_settings', 'PATCH settings': 'update_settings', 'GET users': 'list_users', 'PATCH users/:id': 'set_user_role',
  'GET invites': 'list_invites', 'POST invites': 'create_invite', 'DELETE invites/:id': 'revoke_invite',
  'DELETE places/:id': 'delete_place', 'POST repositories': 'add_archive', 'PUT repositories/:id': 'update_archive', 'DELETE repositories/:id': 'delete_archive',
  'POST views': 'create_view', 'DELETE views/:id': 'delete_view', 'PUT views/:id/pin': 'set_card_position', 'DELETE views/:id/pins': 'reset_card_positions', 'POST marker-kinds/order': 'reorder_marker_kinds',
  'POST gedcom/preview': 'preview_gedcom', 'POST case/preview': 'import_kinship_case',
  // An uploaded icon travels in the tools too: image (a data URI, or base64 with imageType), checked by checkMarkerImage like the screen's.
  'POST marker-kinds': 'create_marker_kind', 'PUT marker-kinds/:id': 'update_marker_kind', 'DELETE marker-kinds/:id': 'delete_marker_kind', 'GET marker-kinds/:id/uses': 'delete_marker_kind',
  'GET chronicle/:key/edit': 'list_chronicle', 'PUT chronicle/:key/edit': 'chronicle_put', 'PATCH chronicle/:key/edit': 'chronicle_put', 'DELETE chronicle/:key/edit': 'chronicle_delete',
}
/** Screen-only on purpose, by the start of the path. */
const UI_ONLY: [RegExp, string][] = [
  [/^(ai\/|ai-settings|assistant\/)/, 'secrets and settings of the AI itself: a key must never pass through a model'],
  [/^(access(\/log)?|tokens|sign-in-methods|shares|update|backups|setup|users\/:id|invites)/, 'access, sign-in, sharing, updates and backups: the owner’s own screens'],
  [/^stats/, 'whether this install is counted is the owner’s own privacy choice about what leaves the server: an agent must not switch it on, and it holds no archive data to read'],
  [/^(faces|transcri)/, 'cloud services with their own keys and a person’s recordings and scans'],
  [/^(proposals\/:id|proposals\/suggest)/, 'accepting or rejecting a draft is a person’s decision; an agent’s own drafts are my_proposals'],
  [/^(persons\/:id\/contacts)/, 'how to reach a living relative: private, for editors’ eyes only'],
  [/^(presence|link-address|me$)/, 'what is on a person’s own screen'],
  [/^me\/assistant-shown$/, 'whether this person\u2019s screen has the AI assistant button and chat: a personal interface preference, not something an agent sets (agents are not affected by it)'],
  [/^chart-look$/, 'how the chart looks is chosen by eye, in a window that shows each choice on the family itself before it is everyone’s: nothing an agent could judge'],
  [/^me\/date-format$/, 'how this person reads dates on their own screen: a personal display preference, never an agent’s to set; the archive-wide default is update_settings (owner, asked first)'],
  [/^demo\/ai$/, 'the public demo’s message counter, shown in the assistant panel'],
  [/^(stories|proposals\/:id\/ops)/, 'a story is a recording: it goes through a link or the app and waits for review (see create_story)'],
  [/^(merge$|duplicates\/dismiss)/, 'merging two cards is a person’s own act (mergePeople refuses a token and the assistant); the tools only compare'],
  [/^genogram$/, 'whether markers of sexuality and gender identity are offered at all is the owner’s sensitive choice in Settings → Genogram; while it is off add_marker refuses them and list_markers leaves them out'],
  [/^chronicle$/, 'whether the map shows the history and the chronicle, and to whom, is the owner’s choice in Settings → Map: it opens entries to readers; an agent’s entries stay off until the owner turns them on'],
]

const routes = [...accessRoutes, ...chronicleRoutes, ...contentRoutes, ...exchangeRoutes, ...familyRoutes, ...Object.values({ faceRoutes }).flat(), ...Object.values({ speechRoutes }).flat()]

describe('every operation and route has a tool, or a reason', () => {
  it('every registry operation is a tool on MCP, or listed here with its reason', () => {
    const onMcp = new Set(TOOLS.filter((t) => offered(t.access, 'mcp')).map((t) => t.name))
    const onAssistant = new Set(TOOLS.filter((t) => offered(t.access, 'assistant')).map((t) => t.name))
    for (const name of Object.keys(OPS)) {
      if (OP_ALLOWLIST[name]) { expect(onMcp.has(name) || onAssistant.has(name), `${name} is listed as having no tool but has one`).toBe(false); continue }
      expect(onAssistant.has(name), `${name} has no tool for the assistant`).toBe(true)
      if (ASSISTANT_ONLY_OPS[name]) expect(onMcp.has(name), `${name} is listed as assistant-only`).toBe(false)
      else expect(onMcp.has(name), `${name} has no tool on MCP: add one, or list it with its reason`).toBe(true)
    }
  })

  it('every API route maps to a tool, or is screen-only for a stated reason', () => {
    const unmapped: string[] = []
    for (const r of routes as Route[]) {
      if (!r?.method) continue
      const key = `${r.method} ${r.path}`
      if (r.op) { expect(TOOLS.some((t) => t.name === r.op && offered(t.access, 'assistant')), `${key} → ${r.op}`).toBe(true); continue }
      const named = (forPrograms(r) ? ROUTE_TOOL : HUMAN_TOOL)[key] ?? HUMAN_TOOL[key] ?? ROUTE_TOOL[key]
      if (named === 'GAP') continue
      if (named) { expect(TOOLS.some((t) => t.name === named), `${key} → ${named}`).toBe(true); continue }
      if (!forPrograms(r) && UI_ONLY.some(([re]) => re.test(r.path))) continue
      unmapped.push(key)
    }
    expect(unmapped, 'a route with no tool and no reason: add the tool, or list it with its reason').toEqual([])
  })

  it('what cannot be reached from MCP is the same short list the docs name', () => {
    expect(Object.keys(OP_ALLOWLIST).concat(Object.keys(ASSISTANT_ONLY_OPS)).sort()).toEqual(['create_story', 'rollback_to'])
    expect(Object.entries(ROUTE_TOOL).filter(([, v]) => v === 'GAP').map(([k]) => k).sort()).toEqual(['GET avatars', 'GET persons/:id/avatar', 'GET persons/:id/history', 'GET persons/:id/stories', 'GET stories/:id/audio'])
  })
})

// ── What every operation an agent can call must bring with it ─────────────────────────────────────────────

/** Fields that decide who may see something. An agent never sets them: a person does, on the card or in Settings. */
const PRIVACY_FIELDS = new Set(['visibility', 'keepPrivate', 'sensitive'])

/** Every field name anywhere inside a schema: objects, lists, optional and default wrappers, unions. */
function fieldNames(schema: z.ZodType, out = new Set<string>(), seen = new Set<unknown>()): Set<string> {
  if (seen.has(schema)) return out
  seen.add(schema)
  const def = (schema as unknown as { _zod: { def: Record<string, any> } })._zod.def
  if (schema instanceof z.ZodObject) for (const [k, v] of Object.entries(schema.shape)) { out.add(k); fieldNames(v as z.ZodType, out, seen) }
  for (const key of ['innerType', 'element', 'valueType', 'in', 'out', 'left', 'right']) if (def[key]) fieldNames(def[key], out, seen)
  for (const o of def.options ?? []) fieldNames(o, out, seen)
  return out
}

/**
 * An operation whose input can say who sees something, with an agent's call that tries to open it to readers. The
 * input reaches the operation whole over REST, so each must refuse it in prepare (the tool's narrower schema guards
 * only MCP and the assistant). A new operation with such a field fails below until it refuses agents and is listed here.
 */
const WIDENS: Record<string, () => Record<string, unknown>> = {
  create_person: () => ({ person: { givenName: 'Открытый', surname: 'Тестов', keepPrivate: false } }),
  update_person: () => ({ id: f.nikolai.id, patch: { markers: [{ id: 'm-open', kind: 'alcohol-misuse', visibility: 'readers' }] } }),
  update_people: () => ({ changes: [{ id: f.nikolai.id, patch: { keepPrivate: false } }] }),
  add_tie: () => ({ aId: f.nikolai.id, bId: f.ivan.id, kind: 'cut-off', visibility: 'readers' }),
  update_tie: () => ({ id: 'any', visibility: 'readers' }),
}

describe('every operation is ready for agents', () => {
  it('has a label for the chat, in the list that matches how far it asks, a step label, and a declared answer', () => {
    for (const [name, d] of Object.entries(OPS)) {
      if (!TOOLS.some((t) => t.name === name)) continue
      const list = ruleOf(d.access).risk === 'write' ? TOOL_NAMES.write : TOOL_NAMES.careful
      expect(list, `${name}: add its label to ${ruleOf(d.access).risk === 'write' ? 'WRITE' : 'CAREFUL'} in lib/agent/labels.ts`).toContain(name)
      expect(stepLabel(name, 'en'), `${name}: add its step to DOING in lib/agent/labels.ts`).not.toBe(name)
      expect(OUTPUTS[name], `${name}: declare its answer in lib/ops/outputs.ts`).toBeDefined()
    }
    // A tool that only reads declares its answer beside itself (lib/ops/agent-tools/); one that changes something, in outputs.ts.
    for (const t of TOOLS) expect(t.output, `${t.name}: declare its answer`).toBeDefined()
  })

  it('an agent cannot open anything to readers through an operation’s input, over any surface', async () => {
    const withPrivacy = Object.entries(OPS).filter(([n, d]) => TOOLS.some((t) => t.name === n) && [...fieldNames(d.input)].some((k) => PRIVACY_FIELDS.has(k))).map(([n]) => n).sort()
    expect(withPrivacy, 'an operation can say who sees something: leave the field out of its agentInput, and list the attempt in WIDENS').toEqual(Object.keys(WIDENS).sort())
    for (const [name, args] of Object.entries(WIDENS)) {
      const tool = TOOLS.find((t) => t.name === name)!
      // The schema a model is given has no such field: MCP and the assistant refuse it before the operation runs.
      expect([...fieldNames(tool.input)].filter((k) => PRIVACY_FIELDS.has(k)), `${name} offers a privacy field to models`).toEqual([])
      // And REST, whose body is the operation's whole input, is held to the same fields.
      for (const who of [token(false), asAssistant(owner)]) {
        await expect(dispatch(who, name, args()), `${name} as ${who.tokenId ? 'a token' : 'the assistant'}`).rejects.toThrow()
        await dispatch(who, name, args()).catch((e) => expect([400, 403, 404], `${name}: ${e.message}`).toContain(e instanceof z.ZodError ? 400 : e.status))
      }
    }
  })
})
