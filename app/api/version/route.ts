import { SERVER, serverHeader, SERVER_HEADER } from '@/lib/sync/protocol'
import { dbState } from '@/lib/db'

export const dynamic = 'force-dynamic'

/**
 * Which app this server runs, for a page that is already open (asked on focus, without writing anything) and for operators:
 * the build, the protocol, and the oldest page protocol it still takes writes from. Public: it says nothing about the family.
 */
export function GET() {
  const state = dbState()
  return Response.json(
    { build: SERVER.build, protocol: SERVER.protocol, minClientProtocol: SERVER.min, maxClientProtocol: SERVER.max, state },
    { status: state === 'ready' ? 200 : 503, headers: { [SERVER_HEADER]: serverHeader(), 'Cache-Control': 'no-store', ...(state === 'ready' ? {} : { 'Retry-After': '5' }) } },
  )
}
