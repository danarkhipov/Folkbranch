import { createWriteStream } from 'node:fs'
import fs from 'node:fs/promises'
import path from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { headers } from 'next/headers'
import { nanoid } from 'nanoid'
import { getActor, hasBearer } from '@/lib/api-auth'
import { DATA_DIR } from '@/lib/db'
import { langOfRequest, withViewerLang } from '@/lib/ops/app-config'
import { archiveEstimate, archiveStream, stageRestore } from '@/lib/ops/archive'
import { OpError } from '@/lib/ops/core'
import { hasUsers } from '@/lib/ops/settings'
import { fromOurPages } from '@/lib/same-origin'
import { setupCodeMatches } from '@/lib/setup-code'
import { DEMO_REFUSAL, demoOn } from '@/lib/demo-mode'
import { markActive, markError, markUsed, type ErrorCode } from '@/lib/stats-marks'

export const dynamic = 'force-dynamic'

/** Lets the reply reach the page before this process ends and its supervisor starts it again. */
const RESTART_AFTER_MS = 800

const failure = (e: unknown, code: ErrorCode) => {
  if (e instanceof OpError) return Response.json({ error: e.message }, { status: e.status })
  if (['ENOSPC', 'SQLITE_FULL'].includes((e as { code?: string })?.code ?? '')) {
    markError('disk')
    return Response.json({ error: 'the server disk is full' }, { status: 507 })
  }
  markError(code)
  console.error(e)
  return Response.json({ error: 'server error' }, { status: 500 })
}

/** The whole archive, to keep elsewhere. People only: a token could otherwise carry everything away. `?estimate=1`: only how large. */
export async function GET(req: Request) {
  const h = await headers()
  if (hasBearer(h)) return Response.json({ error: 'not available to tokens' }, { status: 403 })
  const actor = await getActor(h)
  if (!actor) return Response.json({ error: 'unauthorized' }, { status: 401 })
  try {
    return await withViewerLang(langOfRequest(h), async () => {
      if (new URL(req.url).searchParams.has('estimate')) return Response.json({ bytes: await archiveEstimate(actor) }, { headers: { 'Cache-Control': 'no-store' } })
      const { stream, filename, bytes } = await archiveStream(actor)
      markActive()
      markUsed('export')
      return new Response(Readable.toWeb(stream) as ReadableStream, { headers: { 'Content-Type': 'application/zip', 'Content-Disposition': `attachment; filename="${filename}"`, 'Cache-Control': 'no-store', 'X-Export-Size': String(bytes), 'X-Export-About': '1' } })
    })
  } catch (e) {
    return failure(e, 'export')
  }
}

/** Replaces the archive with a saved copy. The owner may; on an empty install, whoever has the setup code. */
export async function POST(req: Request) {
  const h = await headers()
  // Before anything is written: a restore replaces the whole copy, and the copy is the demo.
  if (demoOn()) return Response.json({ error: DEMO_REFUSAL }, { status: 403 })
  if (hasBearer(h)) return Response.json({ error: 'not available to tokens' }, { status: 403 })
  if (!fromOurPages(h)) return Response.json({ error: 'bad origin' }, { status: 403 })
  if (hasUsers()) {
    const actor = await getActor(h)
    if (!actor) return Response.json({ error: 'unauthorized' }, { status: 401 })
    if (actor.role !== 'owner') return Response.json({ error: 'forbidden' }, { status: 403 })
  } else if (!setupCodeMatches(h.get('x-setup-code') ?? '')) {
    return Response.json({ error: 'wrong setup code' }, { status: 403 })
  }
  if (!req.body) return Response.json({ error: 'file required' }, { status: 400 })
  const upload = path.join(/*turbopackIgnore: true*/ DATA_DIR, `.restore-${nanoid(8)}.zip`)
  try {
    return await withViewerLang(langOfRequest(h), async () => {
      await fs.mkdir(DATA_DIR, { recursive: true })
      await pipeline(Readable.fromWeb(req.body as never), createWriteStream(upload))
      const report = await stageRestore(upload)
      markUsed('import')
      setTimeout(() => process.exit(1), RESTART_AFTER_MS).unref()
      return Response.json(report)
    })
  } catch (e) {
    return failure(e, 'import')
  } finally {
    await fs.rm(upload, { force: true })
  }
}
