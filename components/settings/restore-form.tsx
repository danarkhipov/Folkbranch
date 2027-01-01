'use client'
import { Input } from '@/components/ui/input'
import { FileInput } from '@/components/ui/file-input'
import { useRef, useState } from 'react'
import { Upload } from 'lucide-react'
import { Loader } from '../ui/loader'
import { Button } from '@/components/ui/button'
import { serverUp } from '@/lib/http'
import { Notice } from '@/components/ui/notice'

type Stage = { name: 'idle' } | { name: 'dates'; files: Map<string, File>; dates: string[] } | { name: 'chosen'; file: File } | { name: 'sending'; percent: number } | { name: 'waiting'; login: string | null } | { name: 'ready'; login: string | null }

/** Sends with a progress bar, since an archive with photos can take minutes. */
function send(file: File, password: string, code: string | undefined, onPercent: (n: number) => void) {
  return new Promise<{ login: string | null }>((resolve, reject) => {
    const x = new XMLHttpRequest()
    x.open('POST', '/api/archive')
    const prefix = new TextEncoder().encode(password)
    x.setRequestHeader('Content-Type', password ? 'application/octet-stream' : 'application/zip')
    if (password) x.setRequestHeader('x-copy-prefix-length', String(prefix.byteLength))
    if (file.type === 'application/x-folkbranch-folder') x.setRequestHeader('x-copy-folder', '2')
    if (code) x.setRequestHeader('x-setup-code', code)
    x.upload.onprogress = (e) => { if (e.lengthComputable) onPercent(Math.round((e.loaded / e.total) * 100)) }
    x.onerror = () => reject(new Error('network'))
    x.onload = () => {
      const body = (() => { try { return JSON.parse(x.responseText) } catch { return {} } })()
      if (x.status === 200) resolve(body)
      else reject(new Error(typeof body.error === 'string' ? body.error : 'error'))
    }
    x.send(password ? new Blob([prefix, file]) : file)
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
  const folder = useRef<HTMLInputElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const [stage, setStage] = useState<Stage>({ name: 'idle' })
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const chooseDate = async (files: Map<string, File>, date: string) => {
    try {
      const index = files.get(date + '/index.fbk') ?? files.get(date + '/index.zip')
      const refs = files.get(date + '/refs')
      if (!index || !refs || refs.size > 64 * 1024 * 1024) throw new Error()
      const names = (await refs.text()).split('\n').filter(Boolean)
      const selected = [index, ...names.map(name => {
        const object = files.get('objects/' + name.slice(0, 2) + '/' + name)
        if (!object || !/^[a-f0-9]{64}$/.test(name)) throw new Error()
        return object
      })]
      const parts = selected.flatMap(f => [f.name.padEnd(64) + String(f.size).padStart(16, '0'), f])
      const file = new File(parts, date.slice(0, 23) + 'Z/' + index.name, { type: 'application/x-folkbranch-folder' })
      setError('')
      setStage({ name: 'chosen', file })
    } catch { setError(t('The copy file is damaged: files are missing')) }
  }
  const start = async (file: File) => {
    setError('')
    setStage({ name: 'sending', percent: 0 })
    try {
      const { login } = await send(file, password, code, (percent) => setStage({ name: 'sending', percent }))
      setPassword('')
      setStage({ name: 'waiting', login })
      await serverBack()
      setStage({ name: 'ready', login })
    } catch (e) {
      setError((e as Error).message)
      setStage({ name: 'chosen', file })
    }
  }
  return (
    <div className="flex flex-col gap-2">
      {stage.name === 'idle' && (
        <>
          <Button type="button" variant="secondary" className="self-start" onClick={() => folder.current?.click()}><Upload size={14} /> {t('Choose a daily copy folder')}</Button>
          <p className="-mt-1 text-xs text-ink-soft">{t('The folder name begins with folkbranch-')}</p>
          <Button type="button" variant="secondary" className="self-start" onClick={() => input.current?.click()}><Upload size={14} /> {t('Choose a copy file')}</Button>
        </>
      )}
      <FileInput ref={folder} {...{ webkitdirectory: '' }} onChange={e => {
        const files = new Map(Array.from(e.target.files ?? []).map(f => [f.webkitRelativePath.split('/').slice(1).join('/'), f]))
        e.target.value = ''
        const dates = [...files.keys()].filter(n => /^\d{4}-[^/]+-[a-f0-9]{64}\/refs$/.test(n)).map(n => n.split('/')[0]).sort().reverse()
        if (!dates.length) return setError(t('Choose a daily copy folder') + ' (folkbranch-…)')
        setError('')
        setStage({ name: 'dates', files, dates })
      }} />
      {stage.name === 'dates' && (
        <div className="flex flex-col gap-2">
          {stage.dates.map(date => (
            <Button type="button" variant="secondary" key={date} onClick={() => chooseDate(stage.files, date)}>
              {date.slice(0, 10)} {date.slice(11, 19).replaceAll('-', ':')} UTC
            </Button>
          ))}
          <Button type="button" onClick={() => { setError(''); setStage({ name: 'idle' }) }}>{t('Cancel')}</Button>
        </div>
      )}
      <FileInput ref={input} accept=".zip,.fbk,application/zip" onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ''; if (file) setStage({ name: 'chosen', file }) }} />
      {stage.name === 'chosen' && (
        <div role="alert" className="flex flex-col gap-2 rounded-lg border border-destructive/40 p-3">
          <p className="text-sm">{stage.file.name}</p>
          {/\.fbk$/i.test(stage.file.name) && <label className="flex flex-col gap-1 text-sm">{t('Copy password')}
            <Input type="password" autoComplete="off" maxLength={512} value={password} onChange={e => setPassword(e.target.value)} />
          </label>}
          <p className="text-sm">{warning}</p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="primary" tone="danger" disabled={/\.fbk$/i.test(stage.file.name) && !password} onClick={() => start(stage.file)}>{t('Restore from this file')}</Button>
            <Button type="button" data-settings-cancel variant="secondary" onClick={() => { setPassword(''); setError(''); setStage({ name: 'idle' }) }}>{t('Cancel')}</Button>
          </div>
        </div>
      )}
      {/* A percentage while it knows one; the mark for the steps that have no length. */}
      {stage.name === 'sending' && (stage.percent < 100 ? <p role="status" className="text-sm">{`${t('Sending the file')}: ${stage.percent}%`}</p> : <Loader className="text-sm" label={t('Checking the copy')} />)}
      {stage.name === 'waiting' && <Loader className="text-sm" label={t('The copy is fine. The server is restarting, this takes about a minute')} />}
      {stage.name === 'ready' && (
        <div role="status" className="flex flex-col gap-2 text-sm">
          <p>{t('The archive is restored.')}</p>
          {stage.login ? <Button asChild variant="primary" className="self-start"><a href={stage.login}>{t('Sign in to the archive')}</a></Button> : <Button asChild variant="primary" className="self-start"><a href="/">{t('Open the archive')}</a></Button>}
        </div>
      )}
      {error && <Notice>{error}</Notice>}
    </div>
  )
}
