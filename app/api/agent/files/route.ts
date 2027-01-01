import { headers } from 'next/headers'
import { fromOurPages } from '@/lib/same-origin'
import { assistantRefusal } from '@/lib/agent/agent'
import { saveAttachment } from '@/lib/agent/attachments'
import { bodyRefusal, MAX_BODY } from '@/lib/api/body-limit'
import { enter } from '@/lib/api/enter'
import { langOfRequest, withViewerLang } from '@/lib/ops/app-config'
import { OpError } from '@/lib/ops/core'

export const dynamic = 'force-dynamic'

/** A file for the assistant's conversation. It stays with this person until they save it to the archive. */
export async function POST(req: Request) {
  const h = await headers()
  return withViewerLang(langOfRequest(h), async () => {
    const actor = await enter(h, 'assistant.use')
    if (actor instanceof Response) return actor
    if (!fromOurPages(h)) return Response.json({ error: 'bad origin' }, { status: 403 })
    const big = bodyRefusal(h, MAX_BODY.chatFile, 'file too large')
    if (big) return big
    const refusal = assistantRefusal(actor)
    if (refusal) return Response.json({ error: refusal }, { status: 403 })
    try {
      const file = (await req.formData()).get('file')
      if (!(file instanceof File)) return Response.json({ error: 'file required' }, { status: 400 })
      const att = await saveAttachment(actor, Buffer.from(await file.arrayBuffer()), file.name)
      return Response.json({ ...att, url: `/api/agent/files/${att.id}` })
    } catch (e) {
      if (e instanceof OpError) return Response.json({ error: e.message }, { status: e.status })
      console.error(e)
      return Response.json({ error: 'server error' }, { status: 500 })
    }
  })
}
