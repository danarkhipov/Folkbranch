import { OpError } from '@/lib/ops/core'
import { removeTranscription, saveTranscription, testTranscription, transcribe, transcriptionInfo, transcriptionStatus } from '@/lib/transcribe/service'
import { type Route, route } from '../router'

export const speechRoutes: Route[] = [
  route('GET', 'transcription/info', 'app.use', 'Whether recordings can be turned into text in the cloud, and where they go', () => transcriptionInfo()),
  route('GET', 'transcription', 'ai.manage', 'The cloud transcription setup, for the owner', ({ actor }) => transcriptionStatus(actor)),
  route('PUT', 'transcription', 'ai.manage', 'Connect a speech service', async ({ actor, body }) => saveTranscription(actor, await body())),
  route('DELETE', 'transcription', 'ai.manage', 'Disconnect the speech service', ({ actor }) => removeTranscription(actor)),
  route('POST', 'transcription/test', 'ai.manage', 'Try the speech service with two seconds of silence', ({ actor }) => testTranscription(actor)),
  route('POST', 'transcribe', 'cloud.use', 'Turn a recording into text through the owner\'s speech service', async ({ actor, req }) => {
    const form = await req.formData()
    const file = form.get('file')
    if (!(file instanceof File)) throw new OpError(400, 'file required')
    return transcribe(actor, { bytes: Buffer.from(await file.arrayBuffer()), name: file.name, mime: file.type }, { language: form.get('language')?.toString() ?? null })
  }),
]
