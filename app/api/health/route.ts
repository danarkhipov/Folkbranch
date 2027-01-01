import { archiveTrouble } from '@/lib/db'
import { SERVER } from '@/lib/sync/protocol'
import { demoOn } from '@/lib/demo-mode'
import { hasUsers } from '@/lib/ops/settings'
import { diskLow } from '@/lib/ops/auto-backup'

export const dynamic = 'force-dynamic'

/** For Docker and hosting platforms: says whether the app can reach its data, and if not, why in one word. */
export async function GET() {
  // Opening the archive failed (no access, a damaged file, a full disk, a migration that stopped and was rolled back). The app
  // keeps trying, and open pages keep retrying.
  const reason = archiveTrouble()
  if (reason) return Response.json({ ok: false, state: 'failed', reason }, { status: 503, headers: { 'Retry-After': '10' } })
  // A demo copy is up only once its family is loaded: the router signs in the moment this answers.
  if (demoOn() && !hasUsers()) return Response.json({ ok: false }, { status: 503 })
  // Still up, and said aloud: a monitor may warn before saves begin to fail.
  return Response.json({ ok: true, state: 'ready', build: SERVER.build, protocol: SERVER.protocol, ...((await diskLow()) ? { disk: 'low' } : {}) })
}
