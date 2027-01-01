'use client'
import { FileInput } from '@/components/ui/file-input'
import { useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Circle, Square } from 'lucide-react'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { useFormCopy, api, useApp, useDates, savePersonFields } from '@/lib/client'
import { localBlobUrl, saveBlob } from '@/lib/util/download'
import { audioPreview } from '@/lib/util/sound-type'
import { newId } from '@/lib/util/id'
import { localToday } from '@/lib/dates-format'
import { activeApiTransport } from '@/lib/api-transport'
import { clock, useRecorder } from '@/lib/use-recorder'
import { personName, type Person, type Story } from '@/lib/types'
import { PersonPopover } from './person-pickers'
import { PersonPicker, usePersonItems } from './person-picker'
import { PickerButton } from '@/components/ui/select'
import { TranscribeButton } from './transcribe-button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { CloseButton } from '@/components/ui/icon-button'
import { qk } from '@/lib/query-keys'
import { Notice } from '@/components/ui/notice'
import { FieldGrid } from '@/components/ui/section'

const NO_MIC = { insecure: 'Voice recording works only on a secure address (https). You can choose a file.', unsupported: 'This browser cannot record sound. You can choose a file.', denied: 'No access to the microphone. Allow it in the browser, or choose a file.' }

function useAudioPreview(preview: Blob | null) {
  const [result, setResult] = useState<{ source: Blob; audio: Awaited<ReturnType<typeof audioPreview>> } | null>(null)
  useEffect(() => {
    if (!preview) return setResult(null)
    let disposed = false
    void audioPreview(preview).catch(() => null).then((audio) => {
      if (!disposed) setResult({ source: preview, audio })
    })
    return () => { disposed = true }
  }, [preview])
  return result?.source === preview ? result.audio : undefined
}

function VoicePlayer({ blob }: { blob: Blob }) {
  const ref = useRef<HTMLAudioElement>(null)
  useEffect(() => {
    const player = ref.current!
    const url = localBlobUrl(blob)
    player.src = url
    return () => {
      player.removeAttribute('src')
      URL.revokeObjectURL(url)
    }
  }, [blob])
  return <audio ref={ref} controls className="h-9 min-w-0 flex-1" />
}

/** A voice from the microphone or from a file, with the words as far as anyone has written them down. */
export function StoryDialog({ person, story, onClose, onAsk }: { person: Person; story: Story | null; onClose: () => void; onAsk?: () => void }) {
  const { t, me, canEdit, byId, notify, confirm } = useApp()
  const fmt = useDates()
  const demo = !!activeApiTransport()
  const qc = useQueryClient()
  const rec = useRecorder()
  const [file, setFile] = useState<File | null>(null)
  const [title, setTitle] = useState(story?.title ?? '')
  const [body, setBody] = useState(story?.body ?? '')
  const [tellerId, setTellerId] = useState<string | null>(story ? story.tellerId : me.personId)
  const [tellerName, setTellerName] = useState(story?.tellerName ?? '')
  const [toldOn, setToldOn] = useState(fmt.date(story?.toldOn ?? localToday()))
  const [about, setAbout] = useState<string[]>(story?.about ?? [person.id])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const teller = tellerId ? byId.get(tellerId) : null
  const hidden = [...byId.values()].filter((p) => p.hidden).map((p) => p.id)
  const nameOf = (id: string) => { const p = byId.get(id); return p ? personName(p) : '' }
  const preview = rec.clip?.blob ?? file
  const contents = [title, body, tellerId ? nameOf(tellerId) : tellerName, toldOn, about.map(nameOf).join(', ')].join('\n')
  const [original] = useState(contents)
  const accepted = useFormCopy(t('Text or transcript') + ' · ' + personName(person), contents, { warn: !!preview || rec.recording, local: canEdit })
  const close = async (next: () => void) => {
    if (busy) return
    if ((contents !== original || preview || rec.recording) && !await confirm(t('Discard unsaved changes?'), t('Discard'))) return
    accepted()
    next()
  }
  const save = async () => {
    setBusy(true)
    setError('')
    const told = fmt.store(toldOn)
    if (told === null) { setBusy(false); return }
    const fields = { title, body, tellerId, tellerName: tellerId ? '' : tellerName, toldOn: told, about }
    try {
      if (story) {
        await api(`stories/${story.id}`, { method: 'PATCH', json: { ...fields, baseUpdatedAt: story.updatedAt } })
      } else if (demo) {
        await api('stories', { json: fields })
      } else {
        const form = new FormData()
        const voice = rec.clip?.blob ?? file
        form.set('story', JSON.stringify({ ...fields, ...(rec.clip ? { durationSec: rec.clip.seconds } : {}) }))
        if (voice) form.set('audio', voice, file?.name ?? 'voice')
        await api('stories', { method: 'POST', body: form })
        if (!canEdit) notify(t('Story sent. The owner or an editor will review it.'))
      }
      await qc.invalidateQueries({ queryKey: qk.stories })
      await qc.invalidateQueries({ queryKey: qk.proposals })
      accepted()
      onClose()
    } catch (e) {
      const { status, message } = e as Error & { status?: number }
      setError(status === 409 ? t('Someone else changed this story. Open it again.') : String(message))
      setBusy(false)
    }
  }
  const current = useAudioPreview(preview)
  return (
    <Dialog open onOpenChange={(v) => { if (!v) void close(onClose) }}>
      <DialogContent>
        <DialogTitle>{t(story ? 'Edit the story' : 'Add a story')}</DialogTitle>
        <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); save() }}>
          <fieldset disabled={busy} className="contents">
          {!story && onAsk && !demo && <Button type="button" variant="link" size="sm" className="self-start" onClick={() => void close(onAsk)}>{t('Or ask someone to tell it by a link')}</Button>}
          {!story && !demo && (
            <div className="flex flex-col gap-2 rounded-lg bg-muted px-3 py-2 text-sm">
              {!rec.recording && !preview && (
                <div className="flex flex-wrap items-center gap-3">
                  <Button type="button" variant="secondary" onClick={rec.start}><Circle size={12} className="fill-destructive text-destructive" /> {t('Record a voice')}</Button>
                  <label className="text-xs text-ink-soft underline underline-offset-2 cursor-pointer">{t('Or choose a file')}
                    <FileInput accept="audio/*,.m4a,.mp3,.wav,.ogg,.flac,.webm" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
                  </label>
                </div>
              )}
              {rec.recording && (
                <div className="flex items-center gap-3" role="status">
                  <span className="flex items-center gap-1.5"><Circle size={10} className="fill-destructive text-destructive animate-pulse" /> {t('Recording')} {clock(rec.seconds)}</span>
                  <Button type="button" variant="secondary" onClick={rec.stop}><Square size={12} /> {t('Stop')}</Button>
                </div>
              )}
              {preview && !rec.recording && (
                <div className="flex items-center gap-2">
                  {current === null && <Notice>{t('This file does not look like a sound recording')}</Notice>}
                  {current && <>
                    <VoicePlayer blob={current.blob} />
                    <Button type="button" variant="link" size="xs" onClick={() => saveBlob(current.blob, current.name)}>{t('Download')}</Button>
                  </>}
                  <CloseButton size="inline" action="remove" className="text-ink-soft hover:text-ink" label={t('Remove the recording')} onClick={() => { rec.reset(); setFile(null) }} />
                </div>
              )}
              {rec.problem && <Notice>{t(NO_MIC[rec.problem])}</Notice>}
            </div>
          )}
          <Field label={t('Title_name')}>
            <Input maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} />
          </Field>
          <FieldGrid by="screen">
            <Field group label={t('Who is telling')}>
              <div className="flex items-center gap-1">
                <PersonPopover onPick={setTellerId} exclude={hidden}>
                  <PickerButton className="flex-1">{teller ? personName(teller) : t('Choose a person')}</PickerButton>
                </PersonPopover>
                {teller && <CloseButton size="inline" action="remove" className="text-ink-soft hover:text-ink" onClick={() => setTellerId(null)} />}
              </div>
              {!teller && <Input aria-label={t('Or just a name')} placeholder={t('Or just a name')} maxLength={120} value={tellerName} onChange={(e) => setTellerName(e.target.value)} />}
            </Field>
            <Field label={t('When it was told')}>
              <Input maxLength={60} value={toldOn} onChange={(e) => setToldOn(e.target.value)} />
            </Field>
          </FieldGrid>
          <Field group label={t('Whom it is about')}>
            <div className="flex flex-wrap items-center gap-1.5">
              {about.map((id) => (
                <span key={id} className="flex items-center gap-1 rounded-full bg-muted px-2 py-1 text-sm text-ink">
                  {nameOf(id)}
                  {about.length > 1 && <CloseButton size="inline" action="remove" label={`${t('Remove')}: ${nameOf(id)}`} className="text-ink-soft hover:text-ink" onClick={() => setAbout(about.filter((x) => x !== id))} />}
                </span>
              ))}
              <PersonPopover onPick={(id) => setAbout(about.includes(id) ? about : [...about, id])} exclude={[...about, ...hidden]}>
                <Button type="button" variant="link" size="sm">{t('Add a person')}</Button>
              </PersonPopover>
            </div>
          </Field>
          <Field label={t('Text or transcript')}>
            <Textarea className="min-h-24" maxLength={20000} prose value={body} onChange={(e) => setBody(e.target.value)} />
          </Field>
          {!demo && (current || story?.hasAudio) && !rec.recording && <TranscribeButton current={body} onText={setBody} getAudio={async () => { if (current) return current.blob; const r = await fetch(`/api/v1/stories/${story!.id}/audio`); if (!r.ok) throw new Error(r.statusText); return r.blob() }} />}
          {error && <Notice size="sm">{error}</Notice>}
          <Button className="self-start" disabled={busy || rec.recording || (!!preview && !current) || (!story && !preview && !body.trim())}>{t('Save')}</Button>
          </fieldset>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/** One sentence of a story becomes a fact on someone's record, and the fact says where it came from. */
export function StoryFactDialog({ story, teller, person, onClose }: { story: Story; teller: string; person: Person; onClose: () => void }) {
  const { t, byId, notify } = useApp()
  const fmt = useDates()
  const qc = useQueryClient()
  const [personId, setPersonId] = useState(person.id)
  const aboutItems = usePersonItems({ only: story.about })
  const [kind, setKind] = useState('')
  const [date, setDate] = useState('')
  const [place, setPlace] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const source = [`${t('Story')}${story.title ? ` «${story.title}»` : ''}`, teller && `${t('As told by').toLowerCase()}: ${teller}`, fmt.date(story.toldOn)].filter(Boolean).join(', ')
  return (
    <Dialog open onOpenChange={(v) => { if (!v) onClose() }}>
      <DialogContent>
        <DialogTitle>{t('A fact from a story')}</DialogTitle>
        <form className="flex flex-col gap-3" onSubmit={async (e) => {
          e.preventDefault()
          const stored = fmt.store(date)
          if (stored === null) return
          setBusy(true)
          const target = byId.get(personId)!
          try {
            await savePersonFields(target, { facts: [...target.facts, { id: newId(), kind: kind.trim(), date: stored, place: place.trim(), note: note.trim(), source }] })
            void qc.invalidateQueries({ queryKey: qk.graph })
            onClose()
          } catch (x) {
            notify(String((x as Error).message))
            setBusy(false)
          }
        }}>
          <p className="text-sm text-ink-soft">{t('This story will be the source. The fact appears in the record with a reference to it.')}</p>
          {story.about.length > 1 && (
            <Field label={t('Whom it is about')}>
              <PersonPicker aria-label={t('Whom it is about')} value={personId} onChange={setPersonId} items={aboutItems} />
            </Field>
          )}
          <Field label={t('What happened')}>
            <Input required maxLength={80} value={kind} onChange={(e) => setKind(e.target.value)} />
          </Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label={t('Date')}><Input maxLength={60} value={date} onChange={(e) => setDate(e.target.value)} /></Field>
            <Field label={t('Place')}><Input maxLength={120} value={place} onChange={(e) => setPlace(e.target.value)} /></Field>
          </div>
          <Field label={t('Details')}>
            <Textarea className="min-h-16" maxLength={800} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
          <p className="text-xs text-ink-soft">{t('Source')}: {source}</p>
          <Button className="self-start" disabled={busy}>{t('Save')}</Button>
        </form>
      </DialogContent>
    </Dialog>
  )
}
