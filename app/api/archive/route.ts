import { createWriteStream } from 'node:fs'
import fs from 'node:fs/promises'
import path from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { headers } from 'next/headers'
import { nanoid } from 'nanoid'
import { enter } from '@/lib/api/enter'
import { setupTries } from '@/lib/api/rate'
import { DATA_DIR } from '@/lib/db'
import { langOfRequest, withViewerLang } from '@/lib/ops/app-config'
import { archiveEstimate, archiveStream, stageRestore } from '@/lib/ops/archive'
import { unpackFolder } from '@/lib/ops/snapshot'
import { errorFor } from '@/lib/i18n-errors'
import { OpError } from '@/lib/ops/core'
import { hasUsers } from '@/lib/ops/settings'
import { fromOurPages } from '@/lib/same-origin'
import { setupCodeMatches } from '@/lib/setup-code'
import { DEMO_REFUSAL, demoOn } from '@/lib/demo-mode'
import { markActive, markError, markUsed, type ErrorCode } from '@/lib/stats-marks'

export const dynamic = 'force-dynamic'

/** Lets the reply reach the page before this process ends and its supervisor starts it again. */
const RESTART_AFTER_MS = 800

const failure = async (e: unknown, code: ErrorCode) => {
  const lang = langOfRequest(await headers())
  if (e instanceof OpError) return Response.json({ error: errorFor(e, lang) }, { status: e.status })
  if (['ENOSPC', 'SQLITE_FULL'].includes((e as { code?: string })?.code ?? '')) {
    markError('disk')
    return Response.json({ error: errorFor('the server disk is full', lang) }, { status: 507 })
  }
  markError(code)
  console.error(e)
  return Response.json({ error: errorFor('server error', lang) }, { status: 500 })
}

/** The whole archive, to keep elsewhere. People only: a token could otherwise carry everything away. `?estimate=1`: only how large. */
export async function GET(req: Request) {
  const h = await headers()
  const actor = await enter(h, 'archive.download')
  if (actor instanceof Response) return actor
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
  if (demoOn()) return Response.json({ error: errorFor(DEMO_REFUSAL, langOfRequest(h)) }, { status: 403 })
  if (!fromOurPages(h)) return Response.json({ error: errorFor('bad origin', langOfRequest(h)) }, { status: 403 })
  if (hasUsers()) {
    const actor = await enter(h, 'server.manage')
    if (actor instanceof Response) return actor
  } else {
    const tries = setupTries(h)
    if (tries.spent) return Response.json({ error: errorFor('too many tries: try again later', langOfRequest(h)) }, { status: 429 })
    if (!setupCodeMatches(h.get('x-setup-code') ?? '')) {
      tries.wrong()
      return Response.json({ error: errorFor('wrong setup code', langOfRequest(h)) }, { status: 403 })
    }
  }
  if (!req.body) return Response.json({ error: errorFor('file required', langOfRequest(h)) }, { status: 400 })
  const upload = path.join(/*turbopackIgnore: true*/ DATA_DIR, `.restore-${nanoid(8)}.zip`)
  let dir: string | undefined
  try {
    return await withViewerLang(langOfRequest(h), async () => {
      await fs.mkdir(DATA_DIR, { recursive: true })
      // Keep the password in the request body, out of proxy headers and the upload on disk.
      const length = Number(h.get('x-copy-prefix-length') ?? 0)
      if (!Number.isInteger(length) || length < 0 || length > 2048) throw new OpError(400, 'invalid prefix')
      const prefix = Buffer.alloc(length)
      let used = 0
      await pipeline(Readable.fromWeb(req.body as never), async function* (source) {
        for await (const chunk of source) {
          const bytes = Buffer.from(chunk as Uint8Array)
          const n = used < length ? bytes.copy(prefix, used) : 0
          used += n
          if (n < bytes.length) yield bytes.subarray(n)
        }
      }, createWriteStream(upload, { flags: 'wx', mode: 0o600 }))
      if (used !== length) throw new OpError(400, 'invalid prefix')
      let index = upload
      if (h.get('x-copy-folder') === '2') {
        dir = await fs.mkdtemp(upload + '-')
        try { index = await unpackFolder(upload, dir, !!length) }
        catch (e) {
          if ((e as NodeJS.ErrnoException).code === 'ENOSPC') throw e
          throw new OpError(400, 'Invalid copy folder')
        }
      }
      const report = await stageRestore(index, prefix.toString('utf8') || undefined, dir)
      markUsed('import')
      setTimeout(() => process.exit(1), RESTART_AFTER_MS).unref()
      return Response.json(report)
    })
  } catch (e) {
    return failure(e, 'import')
  } finally {
    if (dir) await fs.rm(dir, { recursive: true, force: true })
    await fs.rm(upload, { force: true })
  }
}
