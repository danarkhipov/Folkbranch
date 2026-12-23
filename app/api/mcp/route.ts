import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js'
import { tokenActor } from '@/lib/api-auth'
import { buildMcpServer } from '@/lib/mcp'
import { withViewerDates } from '@/lib/ops/app-config'
import { recordUse } from '@/lib/ai/usage'
import { DEMO_REFUSAL, demoOn } from '@/lib/demo-mode'

export const dynamic = 'force-dynamic'

async function handle(req: Request) {
  if (demoOn()) return Response.json({ error: DEMO_REFUSAL }, { status: 403 })
  const actor = tokenActor(req.headers)
  if (!actor) return Response.json({ error: 'a valid API token is required' }, { status: 401, headers: { 'WWW-Authenticate': 'Bearer' } })
  // A body of unstated length could be any size: it is refused rather than counted in memory, as the REST and assistant doors do.
  if (req.headers.get('transfer-encoding')?.includes('chunked')) return Response.json({ error: 'length required' }, { status: 411 })
  if (Number(req.headers.get('content-length') ?? 0) > 60 * 1024 * 1024) return Response.json({ error: 'request too large' }, { status: 413 })
  // Stateless: nothing to keep between calls, and the host may sleep between them.
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true })
  await buildMcpServer(actor).connect(transport)
  const calls = await req.clone().json().then((b) => (Array.isArray(b) ? b : [b]).filter((m) => m?.method === 'tools/call').length).catch(() => 0)
  if (calls && actor.tokenId) recordUse('mcp', actor.tokenId, { requests: calls })
  // The texts a tool writes for people read in the format of the person the token belongs to; the data stays ISO.
  return withViewerDates(actor.userId, () => transport.handleRequest(req))
}

// Stateless means no stream to hold open and no session to end; an idle GET would otherwise hang.
const notHere = () => new Response(null, { status: 405, headers: { Allow: 'POST' } })

export { handle as POST, notHere as GET, notHere as DELETE }
