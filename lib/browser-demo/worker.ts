import type { MigrationMeta } from 'drizzle-orm/migrator'
import { listChronicle, putEntry } from '../ops/chronicle'
import { undo, withHistoryScope, type Actor } from '../ops/core'
import { getGraph } from '../ops/people'
import { openBrowserDatabase } from './open'
import { installBrowserDatabase } from './runtime-db'
import type { DemoRequest } from './protocol'

const actor: Actor = { userId: 'demo', name: 'Demo', role: 'owner', personId: null }
let opened = false
let queue = Promise.resolve()

async function execute(command: DemoRequest): Promise<unknown> {
  if (command.type === 'open') {
    if (opened) return null
    const response = await fetch('/browser-demo/migrations.json')
    if (!response.ok) throw new Error('Demo migrations are unavailable')
    const migrations = await response.json() as MigrationMeta[]
    const seed = command.seed === 'en' || command.seed === 'ru' ? command.seed : undefined
    const { db } = await openBrowserDatabase(migrations, seed ? async () => {
      const initial = await fetch(`/browser-demo/seed/${seed}/family.sqlite3`)
      if (!initial.ok) throw new Error('Demo family is unavailable')
      return initial.arrayBuffer()
    } : undefined)
    installBrowserDatabase(db)
    opened = true
    return null
  }
  if (!opened) throw new Error('The demo database is not open')
  switch (command.type) {
    case 'graph': return getGraph(actor)
    case 'chronicle.list': return listChronicle(actor)
    case 'chronicle.put': return withHistoryScope(() => putEntry(actor, command.key, command.value))
    case 'undo': return undo(actor, command.historyId, 'Undo')
    default: throw new Error('Unknown demo command')
  }
}

// Serializing the whole operation also keeps worker-local request contexts and
// synchronous transaction groups from overlapping.
self.addEventListener('message', (event: MessageEvent<DemoRequest>) => {
  const command = event.data
  queue = queue.then(async () => {
    try { self.postMessage({ id: command.id, result: await execute(command) }) }
    catch (error) { self.postMessage({ id: command.id, error: error instanceof Error ? error.message : String(error) }) }
  })
})
