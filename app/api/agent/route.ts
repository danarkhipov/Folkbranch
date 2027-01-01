import { OpError } from '@/lib/ops/core'
import { errorFor } from '@/lib/i18n-errors'
import { headers } from 'next/headers'
import { fromOurPages } from '@/lib/same-origin'
import { TypeValidationError } from 'ai'
import { z } from 'zod'
import { assistantRefusal } from '@/lib/agent/agent'
import { overLimit, overShare, takeRun } from '@/lib/agent/limits'
import { assistantResponse } from '@/lib/agent/respond'
import { bodyRefusal, MAX_BODY } from '@/lib/api/body-limit'
import { enter } from '@/lib/api/enter'
import { langOfRequest, withViewerDates, withViewerLang } from '@/lib/ops/app-config'
import { tell } from '@/lib/ops/settings'
import { DEMO_FULL, demoOn } from '@/lib/demo-mode'
import { markActive, markError, markUsed } from '@/lib/stats-marks'

export const dynamic = 'force-dynamic'

/** For people in the app only. Agents with tokens bring their own model and use /api/mcp. */
export async function POST(req: Request) {
  const h = await headers()
  // Every message of this answer, refusals included, reads in the person's chosen language.
  return withViewerLang(langOfRequest(h), () => answer(req, h))
}

async function answer(req: Request, h: Headers) {
  const actor = await enter(h, 'assistant.use')
  if (actor instanceof Response) return actor
  if (!fromOurPages(h)) return Response.json({ error: 'bad origin' }, { status: 403 })
  const big = bodyRefusal(h, demoOn() ? MAX_BODY.demoChat : MAX_BODY.chat, 'conversation too long')
  if (big) return big
  const refusal = assistantRefusal(actor)
  if (refusal) return Response.json({ error: refusal, plain: true }, { status: 403 })
  const limited = overLimit(actor.userId) ?? overShare(actor)
  if (limited) return Response.json({ error: limited, plain: true }, { status: 429 })
  const release = takeRun(actor.userId)
  if (!release) return Response.json({ error: tell('The assistant is answering another request. Please wait a moment and try again.'), plain: true }, { status: 429 })
  req.signal.addEventListener('abort', release, { once: true })
  try {
    const body = await req.json()
    const res = await withViewerDates(actor.userId, () => assistantResponse(actor, body, { abortSignal: req.signal }))
    markActive()
    markUsed('assistant')
    if (!res.body) { release(); return res }
    // The place is also given back when the reader goes away or the stream breaks, which never reach flush.
    return new Response(res.body.pipeThrough(new TransformStream({ flush: release, cancel: release } as Transformer<Uint8Array, Uint8Array>)), res)
  } catch (e) {
    release()
    if (e instanceof z.ZodError || e instanceof SyntaxError || TypeValidationError.isInstance(e)) return Response.json({ error: 'bad request' }, { status: 400 })
    if (e instanceof OpError) return Response.json({ error: errorFor(e, langOfRequest(h)), plain: true }, { status: e.status })
    if (['ENOSPC', 'SQLITE_FULL'].includes((e as { code?: string })?.code ?? '') && demoOn()) return Response.json({ error: DEMO_FULL, plain: true }, { status: 507 })
    markError('assistant')
    console.error(e)
    return Response.json({ error: 'server error' }, { status: 500 })
  }
}
