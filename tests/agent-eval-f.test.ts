// What every MCP session pays before it does anything: the list of tools. It carries only what a model needs; the limits
// it no longer advertises are still enforced, and said in words.
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildMcpServer } from '../lib/mcp'
import { type Actor } from '../lib/ops/core'
import { loadFamily } from './fixture-family'

beforeAll(async () => { await loadFamily() })
const editor: Actor = { userId: 'token:e', name: 'Агент', role: 'editor', personId: null, tokenId: 't-e', review: false }
async function client(a: Actor) {
  const [x, y] = InMemoryTransport.createLinkedPair()
  await buildMcpServer(a).connect(y)
  const c = new Client({ name: 'test', version: '1' })
  await c.connect(x)
  return c
}

describe('the list of tools', () => {
  it('stays near what it was with sixteen more tools in it, and has no ornament', async () => {
    const { tools } = await (await client(editor)).listTools()
    const size = JSON.stringify(tools).length
    // Two chronicle tools add about 700 bytes to the previous 36.5 KB budget, three genogram tools about 1.1 KB, and
    // four for relationship lines about 2 KB. Seven more so agents reach what the genogram, the map and pages added
    // (update_marker, create/update/delete_marker_kind, set_tie_kind_hidden, duplicate_page, list_chronicle) measured
    // 3.3 KB, about 475 bytes each, on 40.5 KB before them. An uploaded picture (image, imageType) on create_ and
    // update_marker_kind adds about 250 bytes to each, so the limit moved by 500: no new tool, the same schema twice.
    // describe_app (the guide for agents, with its list of topics) adds about 250 bytes: 44,950 measured.
    // Fifteen tools for what the chart, a card's events, the places and archives lists and marker order showed but an
    // agent could not change (update_fact, remove_fact, delete_place, add/update/delete_archive, list_views, list_archives,
    // create/update/delete_view, set_card_position, reset_card_positions, reorder_markers, reorder_marker_kinds) add about 7.2 KB: 52,177 measured.
    // Structured participants and fields in six fact schemas, source details, block types and GEDCOM version: 55,348. Updating a source in place adds 888.
    expect(size, `${size} bytes for ${tools.length} tools`).toBeLessThan(56_500)
    const text = JSON.stringify(tools)
    expect(tools.find((t) => t.name === 'create_view')?.inputSchema.properties?.pins).toMatchObject({ type: 'object', additionalProperties: { type: 'number' } })
    expect(text).not.toContain('$schema')
    expect(text).not.toContain('taskSupport')
    expect(text).not.toContain('maxLength')
  })

  it('a read-only token has a short one', async () => {
    const { tools } = await (await client({ ...editor, role: 'reader' })).listTools()
    expect(JSON.stringify(tools).length).toBeLessThan(14_000)
  })

  it('create_person and update_person do not offer what a model should not touch, and are small', async () => {
    const { tools } = await (await client(editor)).listTools()
    for (const name of ['create_person', 'update_person']) {
      const t = JSON.stringify(tools.find((x) => x.name === name))
      expect(t.length, name).toBeLessThan(2250)
      expect(t).toContain('"role"')
      expect(t).not.toMatch(/keepPrivate|claims|birthPlaceId/)
    }
  })

  it('a limit that is no longer advertised is still enforced, in words', async () => {
    const c = await client(editor)
    const r = (await c.callTool({ name: 'create_person', arguments: { person: { givenName: 'Х'.repeat(500), surname: 'Y' } } })) as { isError?: boolean; content: { text: string }[] }
    expect(r.isError).toBe(true)
    expect(r.content[0].text).toMatch(/The call was not accepted/)
  })

  it('the hints say what each tool is', async () => {
    const { tools } = await (await client(editor)).listTools()
    expect(tools.find((t) => t.name === 'get_person')!.annotations).toMatchObject({ readOnlyHint: true })
    expect(tools.find((t) => t.name === 'delete_person')!.annotations).toMatchObject({ destructiveHint: true })
    expect(tools.find((t) => t.name === 'create_person')!.annotations).toMatchObject({ destructiveHint: false })
  })
})
