import { headers } from 'next/headers'
import { getActor, hasBearer } from '@/lib/api-auth'
import { langOfRequest, withViewerLang } from '@/lib/ops/app-config'
import { OpError } from '@/lib/ops/core'
import { buildFamilyFile } from '@/lib/ops/family-file'
import { markActive, markError, markUsed } from '@/lib/stats-marks'

export const dynamic = 'force-dynamic'

/** The file to send to relatives. People only: a token could otherwise carry the family away. */
export async function GET() {
  const h = await headers()
  if (hasBearer(h)) return Response.json({ error: 'not available to tokens' }, { status: 403 })
  const actor = await getActor(h)
  if (!actor) return Response.json({ error: 'unauthorized' }, { status: 401 })
  try {
    return await withViewerLang(langOfRequest(h), async () => {
      const { html, filename, stats } = await buildFamilyFile(actor)
      markActive()
      markUsed('export')
      return new Response(html, {
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`,
          'X-Family-File': JSON.stringify(stats),
          'X-Export-Size': String(stats.bytes),
          'Cache-Control': 'no-store',
        },
      })
    })
  } catch (e) {
    if (e instanceof OpError) return Response.json({ error: e.message }, { status: e.status })
    markError('export')
    console.error(e)
    return Response.json({ error: 'server error' }, { status: 500 })
  }
}
