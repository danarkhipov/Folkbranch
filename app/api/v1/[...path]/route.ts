import { headers } from 'next/headers'
import { z } from 'zod'
import { fromOurPages } from '@/lib/same-origin'
import { DEMO_FULL, DEMO_REFUSAL, demoOn, demoRefusesRoute } from '@/lib/demo-mode'
import { getActor, guestActor, hasBearer } from '@/lib/api-auth'
import { bodyRefusal, MAX_BODY } from '@/lib/api/body-limit'
import { keyRefusal } from '@/lib/api/rate'
import { admit } from '@/lib/api/route-primitives'
import { match, openApi } from '@/lib/api/router'
import { accessRoutes } from '@/lib/api/routes/access'
import { contentRoutes } from '@/lib/api/routes/content'
import { speechRoutes } from '@/lib/api/routes/speech'
import { faceRoutes } from '@/lib/api/routes/faces'
import { exchangeRoutes } from '@/lib/api/routes/exchange'
import { familyRoutes } from '@/lib/api/routes/family'
import { chronicleRoutes } from '@/lib/api/routes/chronicle'
import { syncRoutes } from '@/lib/api/routes/sync'
import { chatRoutes } from '@/lib/api/routes/chats'
import { langOfRequest, withViewerDates, withViewerLang } from '@/lib/ops/app-config'
import { errorFor } from '@/lib/i18n-errors'
import { cleanBody } from '@/lib/ops/clean-text'
import { OpError, withHistoryScope } from '@/lib/ops/core'
import { once } from '@/lib/ops/once'
import { isBusy } from '@/lib/db/trouble'
import { markError, markFailure, markRequest } from '@/lib/stats-marks'
import { CLIENT_HEADER, HISTORY_HEADER, mayWrite, parseClient, refusal, SERVER_HEADER, serverHeader, skew } from '@/lib/sync/protocol'

export const dynamic = 'force-dynamic'

const routes = [...familyRoutes, ...contentRoutes, ...exchangeRoutes, ...accessRoutes, ...speechRoutes, ...faceRoutes, ...chronicleRoutes, ...syncRoutes, ...chatRoutes]

const isDiskFull = (e: unknown) => ['ENOSPC', 'SQLITE_FULL'].includes((e as { code?: string })?.code ?? '')

/** Every answer says which server gave it (docs/UPDATE-SAFETY.md): an open page learns of an update from any request. */
async function handle(req: Request, ctx: { params: Promise<{ path: string[] }> }) {
  const res = await answer(req, ctx)
  try {
    res.headers.set(SERVER_HEADER, serverHeader())
    const s = skew(parseClient(req.headers.get(CLIENT_HEADER)))
    if (s !== 'current' && req.headers.get(CLIENT_HEADER)) res.headers.set('x-folkbranch-skew', s)
  } catch {
    // A response whose headers cannot change (none today): it goes as it is.
  }
  return res
}

async function answer(req: Request, ctx: { params: Promise<{ path: string[] }> }): Promise<Response> {
  const path = (await ctx.params).path
  if (req.method === 'GET' && path.join('/') === 'openapi.json') return Response.json(openApi(routes))
  if (demoRefusesRoute(req.method, path.join('/'))) return Response.json({ error: errorFor(DEMO_REFUSAL, langOfRequest(await headers())) }, { status: 403 })
  const found = match(routes, req.method, path)
  if (!found) return Response.json({ error: 'not found' }, { status: 404 })
  const big = req.method === 'GET' ? null : bodyRefusal(req.headers, MAX_BODY.api, 'file too large')
  if (big) return big
  // A page of a version this server cannot take writes from (too old, or newer after a rollback): its writes are refused before
  // anything is read or changed, and it keeps them. Reads are served. Programs with a token are not pages and are not asked.
  if (req.method !== 'GET' && !hasBearer(req.headers)) {
    const s = skew(parseClient(req.headers.get(CLIENT_HEADER)))
    if (!mayWrite(s)) return Response.json(refusal(s), { status: 426 })
  }
  try {
    const h = await headers()
    return await withViewerLang(langOfRequest(h), async () => {
      // Cookies travel on their own, so writes with a cookie must come from our own pages.
      if (!hasBearer(h) && req.method !== 'GET' && !fromOurPages(h)) return Response.json({ error: errorFor('bad origin', langOfRequest(h)) }, { status: 403 })
      const actor = (await getActor(h)) ?? guestActor(h)
      if (!actor) return Response.json({ error: 'unauthorized' }, { status: 401 })
      const busy = keyRefusal(actor)
      if (busy) return busy
      admit(actor, found.route)
      // Which history entry this call wrote (none for a read or a change that changed nothing): a page offers Undo for exactly that one.
      // Clean text for every route that writes. The sync engine's body is its own: edits of shared pages are bytes, and each change in a batch goes through `dispatch`.
      // A conversation is kept as it was: changed words would read as another conversation the next time it is sent.
      const asIs = path[0] === 'sync' || found.route.access === 'chat.own'
      const body = async () => { const sent = await req.json(); return asIs ? sent : cleanBody(sent) }
      const run = () => withViewerDates(actor.userId, async () => found.route.handler({ actor, params: found.params, req, query: new URL(req.url).searchParams, body, lang: hasBearer(h) ? undefined : langOfRequest(h) }))
      // A write through an operation may be named by its sender, so that sending it again makes nothing twice (lib/ops/once.ts).
      const key = req.method === 'POST' && found.route.op ? req.headers.get('idempotency-key') : null
      const { result, historyId } = await withHistoryScope(() => (key ? once(actor, path.join('/'), key, run) : run()))
      markRequest(actor, req.method, found.route.path)
      const done = result instanceof Response ? result : Response.json(result ?? { ok: true }, { status: (result as { status?: string } | null)?.status === 'pending_review' ? 202 : 200 })
      if (historyId) done.headers.set(HISTORY_HEADER, historyId)
      return done
    })
  } catch (e) {
    if (e instanceof OpError) {
      // A service behind this server let it down (speech, an update): worth knowing by its code alone.
      if (e.status >= 500) markFailure(req.method, found.route.path)
      // A person reads the short protocol errors in their language; a program with a token keeps the English it matches on.
      const h = await headers()
      return Response.json({ error: hasBearer(h) ? e.message : errorFor(e, langOfRequest(h)) }, { status: e.status })
    }
    // Words for the person, the details for programs; an array in `error` showed up as "[object Object]".
    if (e instanceof z.ZodError) return Response.json({ error: e.issues.map((i) => (i.path.length ? `${i.path.join('.')}: ${i.message}` : i.message)).join('; '), issues: e.issues.map((i) => ({ path: i.path, code: i.code, message: i.message })) }, { status: 400 })
    if (e instanceof SyntaxError) return Response.json({ error: 'invalid JSON' }, { status: 400 })
    // Another program holds the database (a backup tool, a script): nothing was changed, and the same request may be sent again.
    const inTheirWords = async (message: string) => { const h = await headers(); return hasBearer(h) ? message : errorFor(message, langOfRequest(h)) }
    if (isBusy(e)) return Response.json({ error: await inTheirWords('the database is busy: try again') }, { status: 503, headers: { 'Retry-After': '5' } })
    if (isDiskFull(e)) {
      markError('disk')
      return Response.json({ error: await inTheirWords(demoOn() ? DEMO_FULL : 'the server disk is full') }, { status: 507 })
    }
    markFailure(req.method, found.route.path)
    console.error(e)
    return Response.json({ error: await inTheirWords('server error') }, { status: 500 })
  }
}

export { handle as GET, handle as POST, handle as PATCH, handle as PUT, handle as DELETE }
