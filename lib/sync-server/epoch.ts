/**
 * The archive's epoch: a name for "this archive, since it was last restored or replaced". A browser keeps the epoch it last
 * heard from the server and sends it with its outbox; a restore (a copy put back) and a replacing import rotate it, so what a
 * browser typed offline against the older archive is answered `410 restored` and kept in its recovery list, never applied on
 * top of the restored data. (Pages have their own epoch in `page_ydocs`: lib/sync-server/doc-store.ts.)
 */
import { archiveEpoch } from '@/lib/ops/app-config'
export { archiveEpoch, EPOCH_KEY, rotateArchiveEpoch } from '@/lib/ops/app-config'

/** Thrown for a request made against an archive that was restored or replaced since. */
export class Restored extends Error {
  status = 410
  code = 'restored'
  epoch: string
  constructor(epoch: string) { super('This archive was restored or replaced since this page last heard from it'); this.epoch = epoch }
}

/** Refuses a request that names an epoch other than the archive's. No epoch named (a page that has not heard one yet): allowed. */
export function assertEpoch(sent: string | null | undefined) {
  if (!sent) return
  const now = archiveEpoch()
  if (sent !== now) throw new Restored(now)
}
