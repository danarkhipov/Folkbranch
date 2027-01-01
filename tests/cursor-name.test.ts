// The name and colour on a cursor come from the account on the server, whatever the browser sends.
import { afterEach, describe, expect, it } from 'vitest'
import * as Y from 'yjs'
import { applyAwarenessUpdate, Awareness, encodeAwarenessUpdate } from 'y-protocols/awareness'
import type { Ctx } from '../lib/api/route-primitives'
import { syncRoutes } from '../lib/api/routes/sync'
import type { Actor } from '../lib/ops/core'
import * as pages from '../lib/ops/pages'
import * as people from '../lib/ops/people'
import { fromB64, join, resetDocs } from '../lib/sync-server/doc-store'
import { cursorColor } from '../lib/sync/cursor-color'

const owner: Actor = { userId: 'o', name: 'Owner', role: 'owner', personId: null }
const boris: Actor = { userId: 'boris', name: 'Boris', role: 'editor', personId: null }
const post = syncRoutes.find((r) => r.method === 'POST' && r.path === 'sync/doc/:id')!

/** One browser on the page: it hears cursors as the server passes them on, and sends its own through the route. */
function browser(page: string, id: string, actor: Actor) {
  const doc = new Y.Doc()
  const awareness = new Awareness(doc)
  const seen = () => [...awareness.getStates()].filter(([client]) => client !== doc.clientID).map(([, s]) => s.user)
  join(page, { id, userId: actor.userId, close: () => {}, send: (_event, data) => {
    const update = (data as { awareness?: string; update?: string })[_event === 'init' ? 'awareness' : 'update']
    if (update && (_event === 'init' || _event === 'awareness')) applyAwarenessUpdate(awareness, fromB64(update), 'server')
  } })
  const send = (state: Record<string, unknown>, as = id, clients = awareness) => {
    clients.setLocalState(state)
    const update = Buffer.from(encodeAwarenessUpdate(clients, [clients.clientID])).toString('base64')
    return post.handler({ actor, params: { id: page }, body: async () => ({ client: as, epoch: '', awareness: update }) } as unknown as Ctx)
  }
  return { send, seen, awareness }
}

afterEach(() => resetDocs())

describe('a cursor on a page edited together', () => {
  it('carries the account name and colour, not what the browser says', async () => {
    const person = people.createPerson(owner, { givenName: 'Lena' })
    const page = pages.createPage(owner, { personId: person.id, title: 'Life', content: [] }).id
    const anna = browser(page, 'a', owner)
    const liar = browser(page, 'b', boris)
    await liar.send({ user: { name: 'Owner', color: '#000000' }, cursor: { at: 1 } })
    expect(anna.seen()).toEqual([{ name: 'Boris', color: cursorColor('boris') }])
    // Nor can it write over another's cursor: what it sends under that number is dropped.
    await anna.send({ user: { name: 'x', color: 'red' } })
    const forged = new Awareness(new Y.Doc())
    forged.clientID = anna.awareness.clientID
    forged.setLocalState({})
    forged.setLocalState({})
    await liar.send({ user: { name: 'gone', color: 'red' } }, 'b', forged)
    expect(liar.seen()).toEqual([{ name: 'Owner', color: cursorColor('o') }])
    // And nobody speaks through another's connection.
    await liar.send({ user: { name: 'x' } }, 'a')
    expect(liar.seen()).toEqual([{ name: 'Owner', color: cursorColor('o') }])
  })
})
