// The whole archive as one file, and back. The file is a zip without compression, since photos are already
// compressed, and everything streams through the disk: the server has little memory and archives can be large.
import { createHash, randomBytes } from 'node:crypto'
import { createReadStream, createWriteStream } from 'node:fs'
import fs from 'node:fs/promises'
import path from 'node:path'
import { PassThrough, Transform, Writable, type Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import Database from 'better-sqlite3'
import { nanoid } from 'nanoid'
import yauzl from 'yauzl'
import yazl from 'yazl'
import { DATA_DIR, getDb, MEDIA_DIR } from '../db'
import { objectSource, type SnapshotKey, type objectWriter } from './snapshot'
import { decryptTo } from './backup-cipher'
import { PENDING } from '../db/restore'
import { publicUrl } from '../public-url'
import { type Actor, OpError, requireAccess } from './core'
import { tell } from './settings'
import { entryInput } from './chronicle'
import { refuseInDemo } from '../demo-mode'
import { writeOut } from '../live'
import { EPOCH_KEY } from '../sync-server/epoch'

const FORMAT = 1
const STAGING = 'restore-staging'
const MAX_FILES = 200_000
const MAX_MANIFEST = 64 * 1024 * 1024
/** A saved copy must fit with room to spare: the old archive stays until the new one is checked. */
const SPARE_BYTES = 16 * 1024 * 1024
/** Only tables and indexes: a view or a trigger in a file from elsewhere could run on later queries. */
const FORBIDDEN_KINDS = ['view', 'trigger']
const REQUIRED_TABLES = ['persons', 'parent_child', 'unions', 'media', 'user', 'settings', '__drizzle_migrations']
export const isMediaFileName = (name: string) => /^[A-Za-z0-9_-][A-Za-z0-9_.-]*$/.test(name)
const SAFE_NAME = /^(family\.db|manifest\.json|media\/[A-Za-z0-9_-][A-Za-z0-9_.-]*)$/

interface ManifestFile { path: string; size: number; sha256: string }
interface Manifest { format: number; createdAt: string; schema: number; files: ManifestFile[] }

const inData = (...p: string[]) => path.join(/*turbopackIgnore: true*/ DATA_DIR, ...p)
const refuse = (text: string, status = 400) => new OpError(status, tell(text))

/** The newest database change this version of the app knows. */
async function latestMigration() {
  const journal = JSON.parse(await fs.readFile(path.resolve(/*turbopackIgnore: true*/ 'drizzle/meta/_journal.json'), 'utf8')) as { entries: { when: number }[] }
  return Math.max(...journal.entries.map((e) => e.when))
}

async function roomFor(bytes: number) {
  const s = await fs.statfs(DATA_DIR)
  if (s.bavail * s.bsize < bytes + SPARE_BYTES) throw refuse('Not enough disk space for this copy', 507)
}

let exporting = false

/** The files a copy takes besides the database. Avatars are cut again on demand, and a .part is an unfinished write. The same
 * rule restore uses: a name this app would not accept must not go in, or the copy could never be read back. */
const copiedMedia = async () => (await fs.readdir(MEDIA_DIR)).filter((f) => isMediaFileName(f) && !f.includes('.avatar.') && !f.endsWith('.part'))

/** About how large the copy will be: the database and the files, without the zip's own few bytes a file. Makes nothing. */
export async function archiveEstimate(actor: Actor) {
  requireAccess(actor, 'archive.download')
  const db = getDb().$client
  let bytes = Number(db.pragma('page_count', { simple: true })) * Number(db.pragma('page_size', { simple: true }))
  for (const f of await copiedMedia()) bytes += (await fs.stat(path.join(/*turbopackIgnore: true*/ MEDIA_DIR, f)).catch(() => null))?.size ?? 0
  return bytes
}

/** Everything needed to bring the archive back elsewhere, except the sign-ins of the moment. */
export async function archiveStream(actor: Actor, store?: ReturnType<typeof objectWriter>): Promise<{ stream: Readable; filename: string; bytes: number }> {
  requireAccess(actor, 'archive.download')
  // One download at a time. The daily full copy (`store`) is never two at once by its own rule, and neither waits for the other.
  if (!store && exporting) throw refuse('A copy is already being made. Please wait', 409)
  if (!store) exporting = true
  const snapshot = inData(`.archive-${nanoid(8)}.db`)
  const done = async () => {
    if (!store) exporting = false
    await fs.rm(snapshot, { force: true })
  }
  try {
    // Pages being edited together are written first, so the copy holds what everyone has typed so far.
    writeOut()
    const { totalPages } = await getDb().$client.backup(snapshot)
    // While a change is still open on the connection, SQLite says it is done and has copied nothing.
    if (!totalPages) throw refuse('Could not make the copy, so nothing was changed. Try again.', 409)
    const copy = new Database(snapshot)
    // A session in the file could sign someone in on this very server. Vacuum, or the pages would keep them.
    // What Google or Yandex handed over for an account goes too; the account itself stays, so its owner still signs in after a restore.
    // Keys travel nowhere: those to AI services, sign-in methods and cloud speech and faces stay on this server,
    // even sealed, so a copy that leaks leaks no key. After a restore they are added again.
    copy.exec("delete from session; delete from verification; delete from settings where key in ('aiKeys', 'agentKey', 'sttConfig', 'faceConfig', 'stats.days', 'stats.use', 'stats.errors') or key like 'signIn:%'; update account set access_token = null, refresh_token = null, id_token = null, access_token_expires_at = null, refresh_token_expires_at = null; vacuum;")
    copy.close()
    const zip = new yazl.ZipFile()
    const out = new PassThrough()
    const fail = (e: Error) => out.destroy(e)
    const files: ManifestFile[] = []
    const queue: { name: string; file: string }[] = [{ name: 'family.db', file: snapshot }]
    for (const f of await copiedMedia()) queue.push({ name: `media/${f}`, file: path.join(/*turbopackIgnore: true*/ MEDIA_DIR, f) })
    let bytes = 0
    for (const item of queue) bytes += (await fs.stat(item.file).catch(() => null))?.size ?? 0
    // The file being read now and its way into the zip, closed at once when the person cancels the download.
    let open: Readable[] = []
    let cancelled = false
    const schema = await latestMigration()
    // One at a time: the sums go into the manifest, which is written last.
    const next = async (): Promise<void> => {
      // Looked at again after every wait: the person may have cancelled meanwhile, and nothing would close what is opened now.
      if (cancelled) return
      const item = queue.shift()
      if (!item) {
        zip.addBuffer(Buffer.from(JSON.stringify({ format: store ? 3 : FORMAT, createdAt: new Date().toISOString(), schema, files } satisfies Manifest, null, 1)), 'manifest.json', { compress: false })
        zip.end()
        return
      }
      const stat = await fs.stat(item.file).catch(() => null)
      if (cancelled) return
      // Deleted a moment ago by someone else: the database copy already says so.
      if (!stat) return next()
      if (store && item.name !== 'family.db') {
        files.push({ path: item.name, ...await store(item.file, stat.size) })
        return next()
      }
      const sum = createHash('sha256')
      const counted = new Transform({
        transform(chunk, _, cb) {
          sum.update(chunk)
          cb(null, chunk)
        },
      })
      counted.on('end', () => {
        files.push({ path: item.name, size: stat.size, sha256: sum.digest('hex') })
        next().catch(fail)
      })
      const file = createReadStream(item.file)
      open = [file, counted]
      file.on('error', fail).pipe(counted)
      zip.addReadStream(counted, item.name, { compress: false, mtime: stat.mtime })
    }
    zip.outputStream.on('error', (e) => out.destroy(e)).pipe(out)
    out.on('close', () => { cancelled = true; open.forEach((s) => s.destroy()); void done() })
    await next()
    const day = new Date().toISOString().slice(0, 10)
    return { stream: out, filename: `folkbranch-archive-${day}.zip`, bytes }
  } catch (e) {
    await done()
    throw e
  }
}

const openZip = (file: string) => new Promise<yauzl.ZipFile>((resolve, reject) => {
  yauzl.open(file, { lazyEntries: true, autoClose: false, validateEntrySizes: true, strictFileNames: true }, (e, z) => (e || !z ? reject(refuse('This is not an archive copy')) : resolve(z)))
})

const entriesOf = (zip: yauzl.ZipFile) => new Promise<yauzl.Entry[]>((resolve, reject) => {
  const list: yauzl.Entry[] = []
  zip.on('error', () => reject(refuse('The copy file is damaged')))
  zip.on('end', () => resolve(list))
  zip.on('entry', (e: yauzl.Entry) => {
    list.push(e)
    if (list.length > MAX_FILES) reject(refuse('The copy holds too many files'))
    else zip.readEntry()
  })
  zip.readEntry()
})

const streamOf = (zip: yauzl.ZipFile, entry: yauzl.Entry) => new Promise<Readable>((resolve, reject) => {
  zip.openReadStream(entry, (e, s) => (e || !s ? reject(refuse('The copy file is damaged')) : resolve(s)))
})

async function readManifest(zip: yauzl.ZipFile, entry: yauzl.Entry): Promise<Manifest> {
  if (entry.uncompressedSize > MAX_MANIFEST) throw refuse('The copy file is damaged')
  const chunks: Buffer[] = []
  for await (const c of await streamOf(zip, entry)) chunks.push(c as Buffer)
  try {
    const m = JSON.parse(Buffer.concat(chunks).toString('utf8')) as Manifest
    const sound = (m.format === FORMAT || m.format === 3) && Array.isArray(m.files) && m.files.every((f) => typeof f.path === 'string' && Number.isSafeInteger(f.size) && f.size >= 0 && /^[0-9a-f]{64}$/.test(f.sha256))
    if (sound) return m
  } catch {
    // Reported below, like any other broken manifest.
  }
  throw refuse('The copy file is damaged')
}

/** Writes one file out, stopping as soon as it grows past what the manifest promised. */
async function extract(source: AsyncIterable<Buffer>, expected: ManifestFile, target: string | null) {
  const sum = createHash('sha256')
  let seen = 0
  const check = new Transform({
    transform(chunk: Buffer, _, cb) {
      seen += chunk.length
      if (seen > expected.size) return cb(refuse('The copy file is damaged'))
      sum.update(chunk)
      cb(null, chunk)
    },
  })
  await pipeline(source, check, target ? createWriteStream(target, { flags: 'wx' }) : new Writable({ write(_, __, done) { done() } }))
  if (seen !== expected.size || sum.digest('hex') !== expected.sha256) throw refuse('The copy file is damaged: a checksum does not match')
}

/** Only what this app could have written, and not from a newer version of it. Gives a one-time way back in for the owner. */
async function inspectDatabase(file: string, newestKnown: number, inCopy: Set<string>) {
  let db: Database.Database
  try {
    db = new Database(file)
  } catch {
    throw refuse('The copy file is damaged')
  }
  try {
    const objects = db.prepare('select type, name from sqlite_master').all() as { type: string; name: string }[]
    if (objects.some((o) => FORBIDDEN_KINDS.includes(o.type))) throw refuse('The copy holds something an archive never has')
    const tables = new Set(objects.filter((o) => o.type === 'table').map((o) => o.name))
    if (!REQUIRED_TABLES.every((t) => tables.has(t))) throw refuse('This is not a copy of a family archive')
    if (db.pragma('integrity_check', { simple: true }) !== 'ok') throw refuse('The copy file is damaged')
    const made = db.prepare('select max(created_at) from __drizzle_migrations').pluck().get() as number
    if (made > newestKnown) throw refuse('The copy comes from a newer version of the app. Update the app first', 409)
    if (tables.has('chronicle')) {
      try {
        const rows = db.prepare('select date_from, date_to, lead, names_people, title, body, link, shape, people from chronicle').iterate() as Iterable<Record<string, string | number | null>>
        for (const r of rows) {
          const entry = { from: r.date_from, ...(r.date_to ? { to: r.date_to } : {}), lead: !!r.lead, namesPeople: !!r.names_people,
            title: JSON.parse(String(r.title)), body: JSON.parse(String(r.body)), link: JSON.parse(String(r.link)),
            shape: r.shape === null ? null : JSON.parse(String(r.shape)), people: JSON.parse(String(r.people)) }
          if (!entryInput.safeParse(entry).success) throw new Error('invalid chronicle')
        }
      } catch {
        throw refuse('The copy file is damaged')
      }
    }
    // A file name from the copy is later joined to the media folder: it must not lead out of it.
    const names = db.prepare('select filename from media').pluck().all() as string[]
    if (names.some((n) => !isMediaFileName(n))) throw refuse('The copy holds unexpected files')
    // A photo the database names but the copy leaves out would be gone for good after the swap.
    if (names.some((n) => !inCopy.has(`media/${n}`))) throw refuse('The copy is missing files its database names')
    const count = (t: string) => db.prepare(`select count(*) from ${t}`).pluck().get() as number
    const owner = db.prepare("select id, name from user where role = 'owner' limit 1").get() as { id: string; name: string } | undefined
    let login: string | null = null
    if (owner) {
      // The file holds no sessions, and a new server has a new secret: nobody could get in otherwise.
      const token = randomBytes(24).toString('base64url')
      const now = Date.now()
      db.prepare('insert into invites (id, token_hash, name, role, user_id, created_by, created_at, expires_at) values (?, ?, ?, ?, ?, ?, ?, ?)')
        .run(nanoid(12), createHash('sha256').update(token).digest('hex'), owner.name, 'owner', owner.id, 'restore', now, now + 24 * 60 * 60 * 1000)
      login = `${publicUrl()}/invite/${token}`
    }
    // The shared editing state of the pages and the archive's epoch belong to the browsers of before: the copy starts a new epoch, so
    // a page left open or kept offline cannot merge what it typed back over the restored text (it keeps it in its recovery list).
    for (const t of ['page_yupdates', 'page_ydocs']) if (tables.has(t)) db.prepare(`delete from ${t}`).run()
    if (tables.has('settings')) db.prepare('insert into settings (key, value) values (?, ?) on conflict(key) do update set value = excluded.value').run(EPOCH_KEY, nanoid(12))
    return { people: count('persons'), photos: count('media'), login }
  } finally {
    db.close()
  }
}

/** What an interrupted copy or upload left behind. */
export async function sweepArchiveLeftovers() {
  const names = await fs.readdir(DATA_DIR).catch(() => [] as string[])
  await Promise.all(names.filter((n) => n.startsWith('.verify-') || n.startsWith('.archive-') || n.startsWith('.restore-') || n === STAGING).map((n) => fs.rm(inData(n), { recursive: true, force: true })))
}

// Scheduled copies go through the restore checks without queuing a swap or duplicating all photos locally.
export async function verifyArchive(file: string, dir?: string, keys?: SnapshotKey) {
  const stage = await fs.mkdtemp(inData('.verify-'))
  let zip: yauzl.ZipFile | undefined
  try {
    zip = await openZip(file)
    await checkContents(zip, stage, true, dir, keys)
  } finally {
    zip?.close()
    await fs.rm(stage, { recursive: true, force: true })
  }
}

async function checkContents(zip: yauzl.ZipFile, stage: string, verifyOnly: boolean, dir?: string, keys?: SnapshotKey) {
  const entries = await entriesOf(zip)
  if (entries.some((e) => !SAFE_NAME.test(e.fileName))) throw refuse('The copy holds unexpected files')
  const names = entries.map((e) => e.fileName)
  if (new Set(names).size !== names.length) throw refuse('The copy holds unexpected files')
  const manifestEntry = entries.find((e) => e.fileName === 'manifest.json')
  if (!manifestEntry) throw refuse('This is not an archive copy')
  const manifest = await readManifest(zip, manifestEntry)
  const body = entries.filter((e) => e !== manifestEntry)
  const promised = new Map(manifest.files.map((f) => [f.path, f]))
  const objects = dir ? manifest.files.filter(f => f.path.startsWith('media/')) : []
  if (manifest.format !== (dir ? 3 : FORMAT) || promised.size !== manifest.files.length || promised.size > MAX_FILES ||
    objects.some(f => !SAFE_NAME.test(f.path)) || (dir && body.length !== 1)) throw refuse('The copy file is damaged')
  if (promised.size !== body.length + objects.length || body.some((e) => !promised.has(e.fileName)) || !promised.has('family.db')) throw refuse('The copy file is damaged: files are missing')
  const newest = await latestMigration()
  if (manifest.schema > newest) throw refuse('The copy comes from a newer version of the app. Update the app first', 409)
  await roomFor(verifyOnly ? promised.get('family.db')!.size : manifest.files.reduce((n, f) => n + f.size, 0))
  await fs.mkdir(path.join(/*turbopackIgnore: true*/ stage, 'media'), { recursive: true })
  for (const e of body) await extract(await streamOf(zip, e), promised.get(e.fileName)!, verifyOnly && e.fileName !== 'family.db' ? null : path.join(/*turbopackIgnore: true*/ stage, e.fileName))
  if (dir) for (const item of objects) {
    names.push(item.path)
    try {
      await extract(objectSource(dir, item, keys), item, verifyOnly ? null : path.join(/*turbopackIgnore: true*/ stage, item.path))
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOSPC') throw e
      throw refuse('The copy file is damaged')
    }
  }
  return inspectDatabase(path.join(/*turbopackIgnore: true*/ stage, 'family.db'), newest, new Set(names))
}

let staging = false

/** Checks a saved copy completely and lays it out next to the archive, which is not touched. The swap comes at the next start. */
export async function stageRestore(zipFile: string, password?: string, dir?: string) {
  refuseInDemo()
  if (staging) throw refuse('A restore is already running', 409)
  staging = true
  const stage = inData(STAGING)
  const decrypted = inData('.restore-' + nanoid(12))
  let zip: yauzl.ZipFile | null = null
  try {
    await fs.rm(stage, { recursive: true, force: true })
    let keys: SnapshotKey | undefined
    if (password) {
      await roomFor((await fs.stat(zipFile)).size)
      try { keys = await decryptTo(zipFile, decrypted, { password }) }
      catch (e) {
        if ((e as NodeJS.ErrnoException).code === 'ENOSPC') throw e
        throw refuse('Wrong password or damaged copy.')
      }
    }
    zip = await openZip(password ? decrypted : zipFile)
    const report = await checkContents(zip, stage, false, dir, keys)
    await fs.rm(inData(PENDING), { recursive: true, force: true })
    await fs.rename(stage, inData(PENDING))
    return report
  } catch (e) {
    await fs.rm(stage, { recursive: true, force: true })
    if ((e as { code?: string }).code === 'ENOSPC') throw refuse('Not enough disk space for this copy', 507)
    throw e
  } finally {
    zip?.close()
    staging = false
    if (password) await fs.rm(decrypted, { force: true })
  }
}
