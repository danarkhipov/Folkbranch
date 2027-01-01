import { randomUUID } from 'node:crypto'
import { createWriteStream } from 'node:fs'
import fs from 'node:fs/promises'
import path from 'node:path'
import { pipeline } from 'node:stream/promises'
import { backupPasswordRule, shortBackupPassword } from '../backup-password'
import { DATA_DIR, getDb } from '../db'
import { demoOn, refuseInDemo } from '../demo-mode'
import { decryptTo, encryptBackup, protect } from './backup-cipher'
import { objectWriter, rotate, writeRefs } from './snapshot'
import { archiveStream, verifyArchive } from './archive'
import { type Actor, OpError, requireAccess } from './core'
import { tell } from './app-config'

const DAY = 86400000
const KEEP = 7
const config = path.join(/*turbopackIgnore: true*/ DATA_DIR, 'full-backup.json')
const root = () => process.env.FOLKBRANCH_BACKUP_ROOT || '/backups'
const system: Actor = { role: 'owner', userId: 'backup', name: 'Backup', personId: null }

type State = {
  folder?: string
  id?: string
  box?: string
  last?: number
  same?: boolean
  later?: number
  problem?: 'disk' | 'folder' | 'failed' | 'large'
}

async function read(): Promise<State> {
  try { return JSON.parse(await fs.readFile(config, 'utf8')) }
  catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return {}
    throw e
  }
}

async function save(state: State) {
  const tmp = config + '.' + randomUUID()
  try {
    await fs.writeFile(tmp, JSON.stringify(state), { mode: 0o600, flag: 'wx' })
    await fs.rename(tmp, config)
  } finally { await fs.rm(tmp, { force: true }) }
}

export async function fullStatus(actor: Actor) {
  requireAccess(actor, 'server.manage')
  if (demoOn()) return null
  const { id, box, ...status } = await read()
  return { ...status, root: root(), encrypted: !!box, enabled: !!id }
}

const within = (base: string, file: string) => {
  const rel = path.relative(base, file)
  return rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel)
}

// Where the system keeps its own files. Not /run/media, /var/run/media or /var/mnt: that is where Linux puts USB disks.
const SYSTEM_DIRS = /^\/(etc|bin|sbin|dev|proc|sys|usr|var(?!\/(?:mnt|run\/media)\/)|private|boot|run(?!\/media\/)|lib(?:64)?|System|Applications|Library)(\/|$)/i
export const systemFolder = (dir: string) => SYSTEM_DIRS.test(dir)

// The server operator provides a trusted, private mount. Only an existing directory below it can be selected.
// A random directory per installation prevents rotation of another family's copies and detects a lost mount.
async function destination(folder: string) {
  const base = root()
  if (!path.isAbsolute(base) || !path.isAbsolute(folder) || folder.includes('\0') || folder.split(/[\\/]/).includes('..')) throw new Error()
  const [allowed, selected, app, data] = await Promise.all([base, folder, process.cwd(), DATA_DIR].map(p => fs.realpath(/*turbopackIgnore: true*/ p)))
  if (allowed === path.parse(allowed).root || !within(allowed, selected) || within(app, selected) || within(data, selected)
    || SYSTEM_DIRS.test(selected)
    || /^[a-z]:[\\/](windows|program files(?: \(x86\))?|programdata)([\\/]|$)/i.test(selected)
    || !(await fs.lstat(folder)).isDirectory()) throw new Error()
  return selected
}

async function room(dir: string, bytes: number) {
  const s = await fs.statfs(dir)
  if (s.bavail * s.bsize < bytes + 16 * 1024 * 1024) throw new OpError(507, 'disk')
}

async function copy(state: State) {
  let problem: State['problem'] = 'folder'
  let tmp: string | undefined
  try {
    const folder = await destination(state.folder!)
    const dir = path.join(/*turbopackIgnore: true*/ folder, 'folkbranch-' + state.id)
    if (!(await fs.lstat(dir)).isDirectory()) throw new Error()
    const same = (await fs.stat(dir)).dev === (await fs.stat(DATA_DIR)).dev
    if (state.same !== undefined && same !== state.same) throw new Error()
    state.same = same
    const db = getDb().$client
    const size = Number(db.pragma('page_count', { simple: true })) * Number(db.pragma('page_size', { simple: true }))
    await room(DATA_DIR, size * 3)
    await room(dir, size)
    const objects = path.join(/*turbopackIgnore: true*/ dir, 'objects')
    await fs.mkdir(objects, { recursive: true, mode: 0o700 })
    if (!(await fs.lstat(objects)).isDirectory()) throw new Error()
    const entries = await fs.readdir(dir)
    const dates = entries.filter(f => /^\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d\.\d{3}Z-[a-f0-9-]{36}-[a-f0-9]{64}$/.test(f)).sort().reverse()
    for (const f of entries) {
      if (/^[\dTZ.-]+[a-f0-9-]{36}(-[a-f0-9]{64})?\.part$/.test(f)) await fs.rm(path.join(/*turbopackIgnore: true*/ dir, f), { recursive: true })
    }
    const stamp = new Date(Date.now()).toISOString().replaceAll(':', '-') + '-' + randomUUID()
    tmp = path.join(/*turbopackIgnore: true*/ dir, stamp + '.part')
    await fs.mkdir(tmp, { mode: 0o700 })
    problem = 'failed'
    const index = path.join(/*turbopackIgnore: true*/ tmp, state.box ? 'index.fbk' : 'index.zip')
    const refs = new Set<string>()
    const { stream } = await archiveStream(system, objectWriter(objects, tmp, refs, state.box))
    const output = createWriteStream(index, { mode: 0o600, flags: 'wx', flush: true })
    if (state.box) {
      const box = state.box
      await pipeline(stream, source => encryptBackup(source, box), output)
      const plain = path.join(/*turbopackIgnore: true*/ DATA_DIR, '.verify-' + randomUUID())
      try {
        const keys = await decryptTo(index, plain, { box })
        await verifyArchive(plain, objects, keys)
      } finally { await fs.rm(plain, { force: true }) }
    } else {
      await pipeline(stream, output)
      await verifyArchive(index, objects)
    }
    const name = stamp + '-' + await writeRefs(tmp, refs)
    await fs.rename(tmp, path.join(/*turbopackIgnore: true*/ dir, name))
    tmp = undefined
    state.last = Date.now()
    state.later = undefined
    await rotate(dir, objects, [name, ...dates], KEEP)
    state.problem = undefined
  } catch (e) {
    if (!state.problem) state.later = undefined
    const code = (e as NodeJS.ErrnoException).code
    state.problem = code === 'EFBIG' ? 'large' : code === 'ENOSPC' || (e instanceof OpError && e.status === 507) ? 'disk' : problem
    if (tmp) await fs.rm(tmp, { recursive: true, force: true }).catch(() => {})
  }
  await save(state)
}

// Instrumentation and route handlers can load different bundles in the same server.
const server = globalThis as typeof globalThis & { fullBackupBusy?: boolean }
export async function runFullBackup(actor?: Actor, action?: 'save' | 'later' | 'stop', folder?: string, password?: string | null) {
  if (actor) requireAccess(actor, 'server.manage')
  if (demoOn() && !actor) return
  refuseInDemo()
  if (password && shortBackupPassword(password)) throw new OpError(400, backupPasswordRule(tell))
  if (server.fullBackupBusy) throw new OpError(409, 'busy')
  server.fullBackupBusy = true
  try {
    const state = await read()
    if (!actor) {
      if (state.id && (state.problem || Date.now() - (state.last ?? 0) >= DAY)) await copy(state)
      return
    }
    if (action === 'later') await save({ ...state, later: Date.now() + DAY * 7 })
    else if (action === 'stop') await save({})
    else if (action === 'save' && folder) {
      // Missing means keep the existing sealed key. Only an explicit null turns encryption off.
      const box = password === null ? undefined : password ? await protect(password) : state.box
      if (state.id && state.folder === folder) {
        // Persist a key change before starting. A crash must never resume the previous plaintext schedule.
        if (box !== state.box) {
          state.box = box
          state.last = undefined
          await save(state)
        }
        await copy(state)
      } else {
        const id = randomUUID()
        try {
          const selected = await destination(folder)
          await fs.mkdir(path.join(/*turbopackIgnore: true*/ selected, 'folkbranch-' + id), { mode: 0o700 })
        } catch { throw new OpError(400, 'folder') }
        const next = { folder, id, box }
        await save(next)
        await copy(next)
      }
    } else throw new OpError(400, 'folder')
    return fullStatus(actor)
  } finally { server.fullBackupBusy = false }
}
