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
import { getChartLook } from '../ops/chart-look'
import { isLang } from '../languages'
import { demoNames } from '../demo-data/names-of'
import { DEMO_LANGS } from './words'
import { storageOpenStatus } from './open-error'
import { confirmCreatePerson, denyCreatePerson, proposeCreatePerson } from './ai-proposals'

const actor: Actor = { userId: 'demo', name: 'Demo', role: 'owner', personId: null }
let opened = false
let queue = Promise.resolve()

function archiveDetails() {
  const language = getSetting('language')
  const archiveLang = isLang(language) ? language : 'en'
  return { archiveLang, chartLook: getChartLook(), familyName: getSetting('familyName') ?? demoNames(archiveLang).family }
}

/** A step of opening the archive, told to the page's loader as it is done (a message with no id, which the client passes over). */
const phase = (name: string) => self.postMessage({ phase: name })
/** The family's files read as they come, how much of them so far told to the page's loader (a message with no id, as above). */
const seedBytes = { got: 0, total: 0 }
async function counted(response: Response): Promise<ArrayBuffer> {
  const size = Number(response.headers.get('content-length')) || 0
  if (!response.body || !size) return response.arrayBuffer()
  seedBytes.total += size
  const parts: Uint8Array[] = [], reader = response.body.getReader()
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    parts.push(value)
    seedBytes.got += value.length
    self.postMessage({ seed: [seedBytes.got, seedBytes.total] })
  }
  const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const p of parts) { all.set(p, at); at += p.length }
  return all.buffer
}

async function execute(command: DemoRequest): Promise<unknown> {
  if (command.type === 'open') {
    if (opened) {
      return archiveDetails()
    }
    const response = await fetch('/browser-demo/migrations.json')
    if (!response.ok) throw new Error('Demo migrations are unavailable')
    const migrations = await response.json() as MigrationMeta[]
    phase('migrations')
    const seed = DEMO_LANGS.find((supported) => supported === command.seed)
    const { db } = await openBrowserDatabase(migrations, seed ? async () => {
      const [database, media, manifest] = await Promise.all([
        fetch(`/browser-demo/seed/${seed}/family.sqlite3`),
        fetch(`/browser-demo/seed/${seed}/media.pack`),
        fetch(`/browser-demo/seed/${seed}/manifest.json`, { cache: 'no-store' }),
      ])
      if (!database.ok || !media.ok || !manifest.ok) throw new Error('Demo family is unavailable')
      phase('asked')
      const [databaseBytes, mediaBytes, seedManifest] = await Promise.all([counted(database), counted(media), manifest.json()])
      phase('fetched')
      await verifySeed(seedManifest, databaseBytes, mediaBytes)
      phase('verified')
      return { database: databaseBytes, media: mediaBytes }
    } : undefined, command.temporary ? seed : undefined)
    phase('opened')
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
// The worker's file has come and runs: the first step it tells.
phase('up')

self.addEventListener('message', (event: MessageEvent<DemoRequest>) => {
  // Dedicated workers receive their owner's messages with an empty origin and no source.
  if (event.source !== null || (event.origin !== '' && event.origin !== self.location.origin)) return
  const command = event.data
  queue = queue.then(async () => {
    try { self.postMessage({ id: command.id, result: await execute(command) }) }
    catch (error) {
      const message = error instanceof ZodError ? error.issues.map((issue) => `${issue.path.length ? `${issue.path.join('.')}: ` : ''}${issue.message}`).join('; ') : error instanceof Error ? error.message : String(error)
      self.postMessage({ id: command.id, error: message, words: (error as { words?: unknown })?.words, status: error instanceof ZodError ? 400 : (error as { status?: number })?.status ?? (command.type === 'open' ? storageOpenStatus(error) : undefined) })
    }
  })
})
