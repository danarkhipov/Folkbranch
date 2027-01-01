'use client'
import { useEffect, useEffectEvent, useImperativeHandle, useRef, useState, useSyncExternalStore, type Ref } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useApp, useDates, useWrite, sync } from '@/lib/client'
import { qk } from '@/lib/query-keys'
import type { Media } from '@/lib/types'
import { Button } from '../ui/button'
import { Field } from '../ui/field'
import { Input } from '../ui/input'
import { Select } from '../ui/select'
import { Textarea } from '../ui/textarea'
import { afterSave, editDraft, photoDraft, shownPhoto, type Draft, type Patch } from './draft'

export type SavePhoto = () => Promise<boolean>

type Details = { photo: Media; readOnly: boolean; saveRef: Ref<SavePhoto> }

export function PhotoDetails(props: Details) {
  const { me } = useApp()
  const user = props.readOnly ? '' : me.id
  return <Fields key={`${user}:${props.photo.id}`} {...props} user={user} />
}

/** The dialog waits for the same save on blur, Escape, stepping to another photo and opening a tagged person's card. */
function Fields({ photo, readOnly, saveRef, user }: Details & { user: string }) {
  const { t, confirm } = useApp()
  const fmt = useDates()
  const qc = useQueryClient()
  const id = photo.id
  useSyncExternalStore(sync.status.subscribe, sync.status.version, sync.status.version)
  const readAt = qc.getQueryState(qk.photo(id))?.dataUpdatedAt ?? 0
  const shown = user ? shownPhoto(photo, user, sync.shown(readAt)) : photo
  const [storage] = useState(() => user ? photoDraft(user, id) : null)
  const [draft, setDraft] = useState<Draft>(() => storage?.initial ?? { fields: {}, seen: {} })
  const pending = useRef(draft)
  const kept = useRef(true)
  const writing = useRef<Promise<boolean> | null>(null)
  const [failed, setFailed] = useState(false)
  const write = useWrite(async ({ patch, seen }: { patch: Patch; seen: Patch }) => {
    const answer = await sync.mutate('media', 'update', { id, patch, seen }, { key: `media:${id}` })
    if (answer.status === 'refused') throw new Error(answer.error)
    if (answer.status === 'applied') {
      // Let the outbox's refresh complete. Only replace fields that still match the edit's base.
      qc.setQueryData<Media>(qk.photo(id), (old) => {
        const next = { ...(old ?? photo) }
        for (const key of Object.keys(patch) as (keyof Patch)[]) if (next[key] === seen[key]) next[key] = patch[key]!
        return next
      })
    }
  }, [['media']], () => setFailed(true), { outbox: true })
  const qualifier = shown.date.match(/^[~<>]/)?.[0] || ''
  const original = fmt.date(shown.date.slice(qualifier.length).trim())
  const current = draft.fields.date ?? qualifier + original
  const prefix = current.match(/^[~<>]/)?.[0] || ''
  const date = current.slice(prefix.length)
  const update = (next: Draft) => {
    pending.current = next
    kept.current = storage?.keep(next) ?? false
    setDraft(next)
    setFailed(false)
  }
  const change = (patch: Patch) => update(editDraft(pending.current, shown, patch))
  const save: SavePhoto = async () => {
    while (writing.current) if (!await writing.current) return false
    const { fields, seen } = pending.current
    if (!Object.keys(fields).length) return true
    if (!storage?.sameArchive()) { setFailed(true); return false }
    const patch = { ...fields }
    if (fields.date !== undefined) {
      const sign = fields.date.match(/^[~<>]/)?.[0] || ''
      const value = fields.date.slice(sign.length).trim()
      const stored = value ? fmt.store(value) : ''
      if (stored === null) { setFailed(true); return false }
      patch.date = stored && !/^[~<>]/.test(stored) ? sign + stored : stored
    }
    setFailed(false)
    const operation = write.mutateAsync({ patch, seen }).then(() => {
      update(afterSave(pending.current, fields, patch))
      return true
    }).catch(() => false).finally(() => { writing.current = null })
    writing.current = operation
    return operation
  }
  const saveHidden = useEffectEvent(() => { if (document.hidden && !failed) void save() })
  useEffect(() => {
    if (readOnly) return
    const warn = (event: BeforeUnloadEvent) => {
      if (!kept.current && Object.keys(pending.current.fields).length) event.preventDefault()
    }
    window.addEventListener('beforeunload', warn)
    document.addEventListener('visibilitychange', saveHidden)
    return () => {
      window.removeEventListener('beforeunload', warn)
      document.removeEventListener('visibilitychange', saveHidden)
    }
  }, [readOnly])
  useImperativeHandle(saveRef, () => async () => await save() && !Object.keys(pending.current.fields).length)
  const finish = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); e.currentTarget.blur() }
  }
  return (
    <div className="grid gap-3">
      <Field label={t('Caption')}>
        <Textarea grow rows={2} aria-label={t('Caption')} readOnly={readOnly} value={draft.fields.caption ?? shown.caption}
          onChange={(e) => change({ caption: e.target.value })} onBlur={save} />
      </Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label={t('Year or date')}>
          <Input aria-label={t('Year or date')} readOnly={readOnly} value={date} placeholder={readOnly ? '' : t('e.g. 1978')}
            onChange={(e) => change({ date: prefix + e.target.value })} onBlur={save} onKeyDown={finish} />
        </Field>
        <Field label={t('Date accuracy')}>
          <Select aria-label={t('Date accuracy')} disabled={readOnly || !date.trim()} value={date.trim() ? prefix : 'unset'} placeholder="—"
            options={[{ value: '', label: t('exact') }, { value: '~', label: t('about') }, { value: '<', label: t('before') }, { value: '>', label: t('after') }]}
            onChange={(v) => { change({ date: v + date }); void save() }} />
        </Field>
      </div>
      <Field label={t('Place')}>
        <Input aria-label={t('Place')} readOnly={readOnly} value={draft.fields.place ?? shown.place} placeholder={readOnly ? '' : t('e.g. Boston')}
          onChange={(e) => change({ place: e.target.value })} onBlur={save} onKeyDown={finish} />
      </Field>
      {failed && <div role="alert" className="flex flex-wrap items-center gap-1 text-xs text-destructive">
        {t('Could not save')}
        <Button variant="secondary" size="sm" onClick={save}>{t('Retry')}</Button>
        <Button variant="ghost" size="sm" onClick={async () => {
          if (!await confirm(t('Discard unsaved changes?'), t('Discard'))) return
          update({ fields: {}, seen: {} })
        }}>{t('Discard')}</Button>
      </div>}
      {write.isPending && <p role="status" className="text-xs text-ink-soft">{t('Saving…')}</p>}
    </div>
  )
}
