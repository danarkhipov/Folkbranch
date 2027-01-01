import { toNextJsHandler } from 'better-auth/next-js'
import { bodyRefusal, MAX_BODY } from '@/lib/api/body-limit'
import { getAuth } from '@/lib/auth'
import { langOfRequest, withViewerLang } from '@/lib/ops/app-config'
import { DEMO_REFUSAL, demoOn } from '@/lib/demo-mode'
import { publicUrl } from '@/lib/public-url'
import { fromOurPages } from '@/lib/same-origin'

/** In the demo only reading the session and signing out are open: every other way in, and every way to make an account, is shut. */
const DEMO_OPEN = ['/get-session', '/sign-out', '/ok', '/error']
const inDemoOpen = (req: Request) => DEMO_OPEN.includes(new URL(req.url).pathname.replace(/^\/api\/auth/, '').replace(/\/$/, ''))

/**
 * Leaving works at whatever address the page was opened (an address in the home network, 127.0.0.1, a second domain),
 * though better-auth knows only the configured ones. Nothing else is loosened: these two calls only end sessions, and
 * only a request that passes the app's own rule for writes (lib/same-origin.ts) is handed on under the known address.
 */
const LEAVING = ['/api/auth/sign-out', '/api/auth/revoke-other-sessions']
async function underKnownAddress(req: Request) {
  if (req.method !== 'POST' || !LEAVING.includes(new URL(req.url).pathname.replace(/\/+$/, '')) || !req.headers.get('origin') || !fromOurPages(req.headers)) return req
  const headers = new Headers(req.headers)
  headers.set('origin', new URL(publicUrl()).origin)
  return new Request(req.url, { method: req.method, headers, body: await req.text() })
}

const handler = async (req: Request) => {
  // The door behind /dev-login is for that route alone: here it does not exist.
  // It answers as a path the router does not know does: the same status, body and headers.
  if (new URL(req.url).pathname.replace(/\/+$/, '').endsWith('/family/dev-session')) {
    const unknown = new URL(req.url); unknown.pathname = '/api/auth/family/no-such-door'
    return getAuth().handler(new Request(unknown, { method: req.method, headers: req.headers }))
  }
  const big = req.method === 'GET' ? null : bodyRefusal(req.headers, MAX_BODY.signIn)
  if (big) return big
  if (demoOn() && !inDemoOpen(req)) return Response.json({ error: DEMO_REFUSAL }, { status: 403 })
  const asked = await underKnownAddress(req)
  const res = await withViewerLang(langOfRequest(req.headers), () => getAuth().handler(asked))
  if (!res.ok || !new URL(req.url).pathname.endsWith('/sign-out')) return res
  // Photos seen in this session stay in the browser's cache otherwise, on a computer someone else uses next.
  const out = new Response(res.body, res)
  out.headers.set('Clear-Site-Data', '"cache"')
  return out
}
export const { GET, POST } = toNextJsHandler(handler)
