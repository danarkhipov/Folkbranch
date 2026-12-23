/**
 * The archive's epoch: a name for "this archive, since it was last restored or replaced". A browser keeps the epoch it last
 * heard from the server and sends it with its outbox; a restore (a copy put back) and a replacing import rotate it, so what a
 * browser typed offline against the older archive is answered `410 restored` and kept in its recovery list, never applied on
 * top of the restored data. (Pages have their own epoch in `page_ydocs`: lib/sync-server/doc-store.ts.)
 */
import { nanoid } from 'nanoid'
import { getSetting, setSetting } from '@/lib/ops/settings'

export const EPOCH_KEY = 'syncEpoch'

export function archiveEpoch(): string {
  let epoch = getSetting(EPOCH_KEY)
  if (!epoch) { epoch = nanoid(12); setSetting(EPOCH_KEY, epoch) }
  return epoch
}

/** A new epoch: every browser still holding the old one is told the archive was restored. */
export function rotateArchiveEpoch(): string {
  const epoch = nanoid(12)
  setSetting(EPOCH_KEY, epoch)
  return epoch
}

/** Thrown for a request made against an archive that was restored or replaced since. */
export class Restored extends Error {
  status = 410
  code = 'restored'
  constructor(public epoch: string) { super('This archive was restored or replaced since this page last heard from it') }
}

/** Refuses a request that names an epoch other than the archive's. No epoch named (a page that has not heard one yet): allowed. */
export function assertEpoch(sent: string | null | undefined) {
  if (!sent) return
  const now = archiveEpoch()
  if (sent !== now) throw new Restored(now)
}
