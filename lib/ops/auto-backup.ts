// A copy of the database each day, kept beside it, so a mistake or a broken update can be undone even without the
// history. It lives on the same disk, so it does not replace a copy the family keeps elsewhere, and the page says so.
// Photos are written once and never changed, so they are not copied again: the folder already keeps every one.
import { lowOnRoom } from './disk'
import fs from 'node:fs/promises'
import path from 'node:path'
import { DATA_DIR, getDb } from '../db'
import { type Actor, requireAccess } from './core'
import { refuseInDemo } from '../demo-mode'
import { writeOut } from '../live'
import { markError } from '../stats-marks'
import { perProcess } from '../util/per-process'

const DAY = 24 * 3600 * 1000
export const KEEP = 7
// The ignore mark keeps the build from copying the family's own backups into what it ships.
const dir = () => path.join(/*turbopackIgnore: true*/ DATA_DIR, 'backups', 'daily')
const NAME = /^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}$/

/** `low`: the disk is almost full now, whatever the last copy did. */
export interface BackupStatus { on: boolean; last: number | null; count: number; bytes: number; keep: number; problem: 'disk' | 'failed' | null; low: boolean }

// The timer that makes the copies and the page that reports on them are apart in the built server: one note for both.
const state = perProcess('auto-backup', () => ({ problem: null as BackupStatus['problem'], made: 0 }))
export const autoBackupOn = () => process.env.FOLKBRANCH_AUTO_BACKUP !== '0'

async function copies() {
  const names = (await fs.readdir(dir()).catch(() => [] as string[])).filter((n) => NAME.test(n)).sort()
  return Promise.all(names.map(async (name) => {
    const file = path.join(/*turbopackIgnore: true*/ dir(), name, 'family.db')
    const stat = await fs.stat(file).catch(() => null)
    return { name, file, at: stat?.mtimeMs ?? 0, bytes: stat?.size ?? 0 }
  }))
}

/** Whether the archive's disk is close to full: saves, photos and copies are about to fail. */
export async function diskLow() {
  const disk = await fs.statfs(DATA_DIR).catch(() => null)
  return !!disk && lowOnRoom(disk)
}

/** Makes one copy when the last is a day old, or now when asked; keeps the newest few. */
export async function runAutoBackup({ force = false, now = Date.now() } = {}) {
  const list = (await copies()).filter((c) => c.at)
  if (!force && list.length && now - list[list.length - 1].at < DAY) return null
  if (await diskLow()) { state.problem = 'disk'; return null }
  const name = new Date(now).toISOString().slice(0, 16).replace(':', '-')
  const target = path.join(/*turbopackIgnore: true*/ dir(), name)
  // Written beside its name and renamed when whole: a second copy in the same minute that fails leaves the first as it was.
  const part = path.join(/*turbopackIgnore: true*/ target, `family.db.${process.pid}-${++state.made}.part`)
  const failed = async () => {
    state.problem = 'failed'
    markError('backup')
    await fs.rm(part, { force: true })
    // The folder goes only when nothing is in it.
    await fs.rmdir(target).catch(() => {})
  }
  try {
    await fs.mkdir(target, { recursive: true })
    // A consistent copy, safe while people are writing.
    writeOut()
    const { totalPages } = await getDb().$client.backup(part)
    // While a change is still open on the connection, SQLite says it is done and has copied nothing.
    if (!totalPages) { await failed(); return null }
    await fs.rename(part, path.join(/*turbopackIgnore: true*/ target, 'family.db'))
    state.problem = null
  } catch (e) {
    await failed()
    throw e
  }
  const kept = (await copies()).filter((c) => c.at)
  for (const old of kept.slice(0, Math.max(0, kept.length - KEEP))) await fs.rm(path.join(/*turbopackIgnore: true*/ dir(), old.name), { recursive: true, force: true })
  return name
}

export async function backupStatus(actor: Actor): Promise<BackupStatus> {
  requireAccess(actor, 'server.manage')
  const list = (await copies()).filter((c) => c.at)
  const last = list[list.length - 1]
  return { on: autoBackupOn(), last: last?.at ?? null, count: list.length, bytes: last?.bytes ?? 0, keep: KEEP, problem: state.problem, low: await diskLow() }
}

export async function backupNow(actor: Actor) {
  refuseInDemo()
  requireAccess(actor, 'server.manage')
  await runAutoBackup({ force: true })
  return backupStatus(actor)
}
