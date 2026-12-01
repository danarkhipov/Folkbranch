import type { MigrationMeta } from 'drizzle-orm/migrator'
import { listChronicle, putEntry } from '../ops/chronicle'
import { undo, withHistoryScope, type Actor } from '../ops/core'
import { openBrowserDatabase } from './open'
import { installBrowserDatabase } from './runtime-db'

type Command =
  | { id: number; type: 'open' }
  | { id: number; type: 'chronicle.list' }
  | { id: number; type: 'chronicle.put'; key: string; value: unknown }
  | { id: number; type: 'undo'; historyId: string }

const actor: Actor = { userId: 'demo', name: 'Demo', role: 'owner', personId: null }
let opened = false
let queue = Promise.resolve()

async function execute(command: Command): Promise<unknown> {
  if (command.type === 'open') {
    if (opened) return null
    const response = await fetch('/browser-demo/migrations.json')
    if (!response.ok) throw new Error('Demo migrations are unavailable')
    const migrations = await response.json() as MigrationMeta[]
    const { db } = await openBrowserDatabase(migrations)
    installBrowserDatabase(db)
    opened = true
    return null
  }
  if (!opened) throw new Error('The demo database is not open')
  switch (command.type) {
    case 'chronicle.list': return listChronicle(actor)
    case 'chronicle.put': return withHistoryScope(() => putEntry(actor, command.key, command.value))
    case 'undo': return undo(actor, command.historyId, 'Undo')
    default: throw new Error('Unknown demo command')
  }
}

// Serializing the whole operation also keeps worker-local request contexts and
// synchronous transaction groups from overlapping.
self.addEventListener('message', (event: MessageEvent<Command>) => {
  const command = event.data
  queue = queue.then(async () => {
    try { self.postMessage({ id: command.id, result: await execute(command) }) }
    catch (error) { self.postMessage({ id: command.id, error: error instanceof Error ? error.message : String(error) }) }
  })
})
