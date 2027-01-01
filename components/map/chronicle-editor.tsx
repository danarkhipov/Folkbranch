'use client'
import { useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Button } from '@/components/ui/button'
import { useFormCopy, api, useApp } from '@/lib/client'
import { formatSpan, isDate, LANGS, spanYears, type Text } from '@/lib/chronicle'
import { Field } from '@/components/ui/field'
import { CheckRow } from '@/components/ui/checkbox'
import { qk } from '@/lib/query-keys'
import { Notice } from '@/components/ui/notice'

type Editing = { entry: { from: string; to?: string; title: Text; body: Text }; updatedAt: number }

function DateParts({ value, onChange, disabled, label, t }: { value: string; onChange: (value: string) => void; disabled: boolean; label: string; t: (key: string) => string }) {
  const [year = '', month = '', day = ''] = value.split('-')
  const update = (index: number, next: string) => {
    const parts = [year, month, day]
    parts[index] = next.replace(/\D/g, '')
    while (parts.length > 1 && !parts[parts.length - 1]) parts.pop()
    onChange(parts.join('-'))
  }
  const labels = [t('Year'), t('Month'), t('Day')]
  return <fieldset className="flex flex-col gap-1 text-sm">
    <legend>{label}</legend>
    <div className="grid grid-cols-3 gap-2">
      {[year, month, day].map((part, index) => <Field key={index} label={labels[index]}>
        <Input inputMode="numeric" value={part} onChange={(e) => update(index, e.target.value)} onBlur={() => { if (index > 0 && part.length === 1) update(index, part.padStart(2, '0')) }} maxLength={index === 0 ? 4 : 2} placeholder={index === 0 ? '1937' : undefined} disabled={disabled} />
      </Field>)}
    </div>
  </fieldset>
}

export function ChronicleEditor({ entryKey, year, show, onClose }: { entryKey: string | null; year: number; show?: 'owner' | 'all'; onClose: () => void }) {
  const { t, lang, archiveLang, dates, notify, confirm, undoEntry } = useApp()
  const qc = useQueryClient()
  const language = (LANGS as readonly string[]).includes(lang) ? lang : (LANGS as readonly string[]).includes(archiveLang) ? archiveLang : 'en'
  const code = language as keyof Text
  const [from, setFrom] = useState(String(year))
  const [to, setTo] = useState('')
  const [range, setRange] = useState(false)
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [seen, setSeen] = useState<number | null>(null)
  const [loading, setLoading] = useState(!!entryKey)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const initial = useRef(JSON.stringify([String(year), '', false, '', '']))
  const opener = useRef<HTMLElement | null>(typeof document === 'undefined' ? null : document.activeElement as HTMLElement | null)
  useEffect(() => {
    if (!entryKey) return
    let cancelled = false
    api<Editing>(`chronicle/${encodeURIComponent(entryKey)}/edit`).then(({ entry, updatedAt }) => {
      if (cancelled) return
      initial.current = JSON.stringify([entry.from, entry.to ?? '', !!entry.to, entry.title[code] ?? '', entry.body[code] ?? ''])
      setFrom(entry.from); setTo(entry.to ?? ''); setRange(!!entry.to); setTitle(entry.title[code] ?? ''); setBody(entry.body[code] ?? ''); setSeen(updatedAt); setLoading(false)
    }).catch((e) => { if (!cancelled) { setError(String(e.message)); setLoading(false) } })
    return () => { cancelled = true }
  }, [entryKey, code])

  const accepted = useFormCopy(t('Title_name'), loading ? null : [from, range ? to : '', title, body].join('\n'))
  const refresh = () => qc.invalidateQueries({ queryKey: qk.chronicle })
  const close = async () => {
    if (busy) return
    if (initial.current !== JSON.stringify([from, to, range, title, body]) && !await confirm(t('Discard unsaved changes?'), t('Discard'))) return
    accepted()
    onClose()
  }
  const undoNotice = (message: string, historyId: string | null) => notify(message, historyId ? [{ label: t('Undo'), run: () => void undoEntry(historyId).then(refresh) }] : [])
  const save = async () => {
    if (!isDate(from) || (range && (!isDate(to) || spanYears(from, to).toYear <= spanYears(from).fromYear))) { setError(t('Enter a valid date and make sure the end is not before the start.')); return }
    setBusy(true); setError('')
    try {
      const key = entryKey ?? `entry-${crypto.randomUUID()}`
      const fields = { from, to: range ? to : null, title: { [code]: title.trim() }, body: { [code]: body } }
      const result = entryKey
        ? await api<{ historyId: string | null }>(`chronicle/${encodeURIComponent(key)}/edit`, { method: 'PATCH', json: { ...fields, seen } })
        : await api<{ historyId: string | null }>(`chronicle/${encodeURIComponent(key)}/edit`, { method: 'PUT', json: { ...fields, ...(range ? {} : { to: undefined }) } })
      accepted()
      await refresh(); onClose(); undoNotice(t('Saved'), result.historyId)
    } catch (e) { setError(String((e as Error).message)); setBusy(false) }
  }
  const remove = async () => {
    if (!entryKey || seen === null || !await confirm(`${t('Delete')} ${title}?`, t('Delete'))) return
    setBusy(true); setError('')
    try {
      const result = await api<{ historyId: string | null }>(`chronicle/${encodeURIComponent(entryKey)}/edit`, { method: 'DELETE', json: { seen } })
      await refresh(); onClose(); undoNotice(t('Deleted'), result.historyId)
    } catch (e) { setError(String((e as Error).message)); setBusy(false) }
  }

  return <Dialog open onOpenChange={(v) => { if (!v) void close() }}>
    <DialogContent flush className="flex max-h-[calc(var(--app-h)-24px)] flex-col" onCloseAutoFocus={(e) => { if (opener.current?.isConnected) { e.preventDefault(); opener.current.focus() } }}>
      <div className="flex-none px-6 pb-2 pt-5 pr-12">
        <DialogTitle>{entryKey ? t('Edit chronicle entry') : t('Add chronicle entry')}</DialogTitle>
        <p className="mt-1 text-xs text-ink-soft">{show === 'all' ? t('Everyone with access') : t('You and the editors')} · {t('Chronicle text is visible as written. Do not include private names.')}</p>
      </div>
      <form className="flex min-h-0 flex-1 flex-col" onSubmit={(e) => { e.preventDefault(); void save() }}>
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain px-6 py-2">
          <Field label={t('Name')}><Input value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={80} disabled={loading || busy} /></Field>
          <DateParts label={t('Start date')} value={from} onChange={(value) => { setFrom(value); setError('') }} disabled={loading || busy} t={t} />
          <p className="text-xs text-ink-soft">{t('Year is required; month and day are optional.')}</p>
          <CheckRow checked={range} onChange={(e) => { setRange(e.target.checked); setError('') }} disabled={loading || busy} label={t('Specify an end date')} />
          {range && <DateParts label={t('End date')} value={to} onChange={(value) => { setTo(value); setError('') }} disabled={loading || busy} t={t} />}
          {isDate(from) && (!range || isDate(to)) && <p className="rounded-md bg-muted px-3 py-2 text-sm">{t('Shown on the timeline')}: {formatSpan(from, range ? to : null, lang, dates.format)}</p>}
          <Field label={t('Entry text')}><Textarea value={body} prose onChange={(e) => setBody(e.target.value)} maxLength={4000} rows={5} disabled={loading || busy} /></Field>
          {error && <Notice size="sm">{error}</Notice>}
        </div>
        <div className="flex flex-none flex-wrap gap-2 border-t border-border bg-background px-6 py-3">
          <Button type="submit" disabled={loading || busy || (!!entryKey && seen === null)}>{t('Save')}</Button>
          <Button type="button" variant="secondary" onClick={() => void close()} disabled={busy}>{t('Cancel')}</Button>
          {entryKey && <Button type="button" variant="secondary" onClick={() => void remove()} disabled={loading || busy || seen === null}>{t('Delete')}</Button>}
        </div>
      </form>
    </DialogContent>
  </Dialog>
}
