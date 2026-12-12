'use client'
import { FileInput } from '@/components/ui/file-input'
import { useRef, useState } from 'react'
import { Upload } from 'lucide-react'
import { Loader } from '../ui/loader'
import { Button } from '@/components/ui/button'
import { serverUp } from '@/lib/http'

type Stage = { name: 'idle' } | { name: 'chosen'; file: File } | { name: 'sending'; percent: number } | { name: 'waiting'; login: string | null } | { name: 'ready'; login: string | null }

/** Sends with a progress bar, since an archive with photos can take minutes. */
function send(file: File, code: string | undefined, onPercent: (n: number) => void) {
  return new Promise<{ login: string | null }>((resolve, reject) => {
    const x = new XMLHttpRequest()
    x.open('POST', '/api/archive')
    x.setRequestHeader('Content-Type', 'application/zip')
    if (code) x.setRequestHeader('x-setup-code', code)
    x.upload.onprogress = (e) => { if (e.lengthComputable) onPercent(Math.round((e.loaded / e.total) * 100)) }
    x.onerror = () => reject(new Error('network'))
    x.onload = () => {
      const body = (() => { try { return JSON.parse(x.responseText) } catch { return {} } })()
      if (x.status === 200) resolve(body)
      else reject(new Error(typeof body.error === 'string' ? body.error : 'error'))
    }
    x.send(file)
  })
}

/** Waits for the server to come back from the restart that puts the copy in place. */
async function serverBack() {
  await new Promise((r) => setTimeout(r, 1500))
  for (let i = 0; i < 120; i++) {
    if (await serverUp()) return
    await new Promise((r) => setTimeout(r, 1000))
  }
}

export function RestoreForm({ t, warning, code }: { t: (key: string) => string; warning: string; code?: string }) {
  const input = useRef<HTMLInputElement>(null)
  const [stage, setStage] = useState<Stage>({ name: 'idle' })
  const [error, setError] = useState('')
  const start = async (file: File) => {
    setError('')
    setStage({ name: 'sending', percent: 0 })
    try {
      const { login } = await send(file, code, (percent) => setStage({ name: 'sending', percent }))
      setStage({ name: 'waiting', login })
      await serverBack()
      setStage({ name: 'ready', login })
    } catch (e) {
      setError((e as Error).message)
      setStage({ name: 'idle' })
    }
  }
  return (
    <div className="flex flex-col gap-2">
      {stage.name === 'idle' && (
        <Button type="button" variant="secondary" className="self-start" onClick={() => input.current?.click()}><Upload size={14} /> {t('Choose a copy file')}</Button>
      )}
      <FileInput ref={input} accept=".zip,application/zip" onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ''; if (file) setStage({ name: 'chosen', file }) }} />
      {stage.name === 'chosen' && (
        <div role="alert" className="flex flex-col gap-2 rounded-lg border border-destructive/40 p-3">
          <p className="text-sm">{stage.file.name}</p>
          <p className="text-sm">{warning}</p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="primary" tone="danger" onClick={() => start(stage.file)}>{t('Restore from this file')}</Button>
            <Button type="button" data-settings-cancel variant="secondary" onClick={() => setStage({ name: 'idle' })}>{t('Cancel')}</Button>
          </div>
        </div>
      )}
      {/* A percentage while it knows one; the mark for the steps that have no length. */}
      {stage.name === 'sending' && (stage.percent < 100 ? <p role="status" className="text-sm">{`${t('Sending the file')}: ${stage.percent}%`}</p> : <Loader className="text-sm">{t('Checking the copy')}</Loader>)}
      {stage.name === 'waiting' && <Loader className="text-sm">{t('The copy is fine. The server is restarting, this takes about a minute')}</Loader>}
      {stage.name === 'ready' && (
        <div role="status" className="flex flex-col gap-2 text-sm">
          <p>{t('The archive is restored.')}</p>
          {stage.login ? <Button asChild variant="primary" className="self-start"><a href={stage.login}>{t('Sign in to the archive')}</a></Button> : <Button asChild variant="primary" className="self-start"><a href="/">{t('Open the archive')}</a></Button>}
        </div>
      )}
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
    </div>
  )
}
