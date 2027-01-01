import { headers } from 'next/headers'
import { langOfRequest, withViewerLang } from '@/lib/ops/app-config'
import { OpError } from '@/lib/ops/core'
import { requestInfo, submitRecording } from '@/lib/ops/story-requests'
import { tell } from '@/lib/ops/settings'
import { bodyRefusal, MAX_BODY } from '@/lib/api/body-limit'
import { fromOurPages } from '@/lib/same-origin'
import { markActive, markError, markUsed } from '@/lib/stats-marks'

export const dynamic = 'force-dynamic'

/** One recording from someone asked for it by a link. No account: the token is the permission, and it only lets this in. */
export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const h = await headers()
  if (!fromOurPages(h)) return Response.json({ error: 'bad origin' }, { status: 403 })
  const big = bodyRefusal(h, MAX_BODY.recording, 'too large')
  if (big) return big
  const { token } = await params
  return withViewerLang(langOfRequest(h), async () => {
    try {
      // The link is looked at before the recording is read: without one that works, nothing is taken into memory.
      if (!requestInfo(token)) return Response.json({ error: tell('This link is not valid') }, { status: 404 })
      const form = await req.formData()
      const file = form.get('audio')
      if (!(file instanceof File)) return Response.json({ error: 'file required' }, { status: 400 })
      const seconds = Number(form.get('seconds'))
      const topic = Number(form.get('topic'))
      const recorded = await submitRecording(token, { buf: Buffer.from(await file.arrayBuffer()), name: file.name }, Number.isFinite(seconds) && seconds > 0 ? Math.round(seconds) : null, Number.isInteger(topic) && topic >= 0 ? topic : null)
      markActive()
      markUsed('stories')
      return Response.json(recorded)
    } catch (e) {
      if (e instanceof OpError) return Response.json({ error: e.message }, { status: e.status })
      markError('server')
      console.error(e)
      return Response.json({ error: 'server error' }, { status: 500 })
    }
  })
}
