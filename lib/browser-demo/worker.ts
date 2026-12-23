import type { MigrationMeta } from 'drizzle-orm/migrator'
import { ZodError } from 'zod'
import { listChronicle, putEntry } from '../ops/chronicle'
import { undo, withHistoryScope, type Actor } from '../ops/core'
import { getGraph } from '../ops/people'
import { chroniclePutInput, chronicleVersion } from '../ops/chronicle-contract'
import { cleanText } from '../ops/clean-text'
import { openBrowserDatabase } from './open'
import { installBrowserDatabase } from './runtime-db'
import type { DemoRequest } from './protocol'
import { readSeedMedia, readSeedMediaBatch } from './media-pack'
import { userMediaBytes } from './user-media'
import { uploadDemoPhoto } from './photo-upload'
import { demoApi } from './api'
import { verifySeed } from './seed-integrity'
import { getSetting } from '../ops/app-config'
import { isLang } from '../languages'
import { DEMO_NAMES } from '../demo-names'
import { storageOpenStatus } from './open-error'
import { confirmCreatePerson, denyCreatePerson, proposeCreatePerson } from './ai-proposals'

const actor: Actor = { userId: 'demo', name: 'Demo', role: 'owner', personId: null }
let opened = false
let queue = Promise.resolve()

function archiveDetails() {
  const language = getSetting('language')
  const archiveLang = isLang(language) ? language : 'en'
  return { archiveLang, familyName: getSetting('familyName') ?? DEMO_NAMES[archiveLang === 'ru' ? 'ru' : 'en'].family }
}

async function execute(command: DemoRequest): Promise<unknown> {
  if (command.type === 'open') {
    if (opened) {
      return archiveDetails()
    }
    const response = await fetch('/browser-demo/migrations.json')
    if (!response.ok) throw new Error('Demo migrations are unavailable')
    const migrations = await response.json() as MigrationMeta[]
    const seed = (['en', 'ru', 'es', 'ca'] as const).find((supported) => supported === command.seed)
    const { db } = await openBrowserDatabase(migrations, seed ? async () => {
      const [database, media, manifest] = await Promise.all([
        fetch(`/browser-demo/seed/${seed}/family.sqlite3`),
        fetch(`/browser-demo/seed/${seed}/media.pack`),
        fetch(`/browser-demo/seed/${seed}/manifest.json`, { cache: 'no-store' }),
      ])
      if (!database.ok || !media.ok || !manifest.ok) throw new Error('Demo family is unavailable')
      const [databaseBytes, mediaBytes, seedManifest] = await Promise.all([database.arrayBuffer(), media.arrayBuffer(), manifest.json()])
      await verifySeed(seedManifest, databaseBytes, mediaBytes)
      return { database: databaseBytes, media: mediaBytes }
    } : undefined, command.temporary ? seed : undefined)
    installBrowserDatabase(db)
    opened = true
    return archiveDetails()
  }
  if (!opened) throw new Error('The demo database is not open')
  switch (command.type) {
    case 'graph': return getGraph(actor)
    case 'media.read': return (await userMediaBytes(command.filename)) ?? readSeedMedia(command.filename)
    case 'media.readMany': return readSeedMediaBatch(command.filenames)
    case 'media.upload': return uploadDemoPhoto(actor, command.file, command.personId)
    case 'api': return (await demoApi(actor, command.method, command.path, command.json)) ?? { ok: true }
    case 'ai.proposal.propose': return proposeCreatePerson({ proposalId: command.proposalId, proposal: command.proposal })
    case 'ai.proposal.confirm': return confirmCreatePerson(actor, { proposalId: command.proposalId, proposal: command.proposal })
    case 'ai.proposal.deny': return denyCreatePerson({ proposalId: command.proposalId })
    case 'chronicle.list': return listChronicle(actor)
    case 'chronicle.put': {
      const input = cleanText(chroniclePutInput.parse({ key: command.key, entry: command.value, seen: command.seen }))
      const { seen } = chronicleVersion(actor, input)
      return withHistoryScope(() => putEntry(actor, input.key, input.entry, seen))
    }
    case 'undo': return undo(actor, command.historyId, 'Undo')
    default: throw new Error('Unknown demo command')
  }
}

// Serializing the whole operation also keeps worker-local request contexts and
// synchronous transaction groups from overlapping.
self.addEventListener('message', (event: MessageEvent<DemoRequest>) => {
  // Dedicated workers receive their owner's messages with an empty origin and no source.
  if (event.source !== null || (event.origin !== '' && event.origin !== self.location.origin)) return
  const command = event.data
  queue = queue.then(async () => {
    try { self.postMessage({ id: command.id, result: await execute(command) }) }
    catch (error) {
      const message = error instanceof ZodError ? error.issues.map((issue) => `${issue.path.length ? `${issue.path.join('.')}: ` : ''}${issue.message}`).join('; ') : error instanceof Error ? error.message : String(error)
      self.postMessage({ id: command.id, error: message, status: error instanceof ZodError ? 400 : (error as { status?: number })?.status ?? (command.type === 'open' ? storageOpenStatus(error) : undefined) })
    }
  })
})
