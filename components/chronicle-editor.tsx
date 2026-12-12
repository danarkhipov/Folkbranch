'use client'
import { useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { inputClass } from '@/components/ui/input'
import { textareaClass } from '@/components/ui/textarea'
import { buttonVariants } from '@/components/ui/button'
import { api, useApp } from '@/lib/client'
import { formatSpan, isDate, LANGS, spanYears, type Text } from '@/lib/chronicle'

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
      {[year, month, day].map((part, index) => <label key={index} className="flex flex-col gap-1 text-xs text-ink-soft">
        {labels[index]}
        <input className={inputClass} inputMode="numeric" value={part} onChange={(e) => update(index, e.target.value)} onBlur={() => { if (index > 0 && part.length === 1) update(index, part.padStart(2, '0')) }} maxLength={index === 0 ? 4 : 2} placeholder={index === 0 ? '1937' : undefined} disabled={disabled} />
      </label>)}
    </div>
  </fieldset>
}

export function ChronicleEditor({ entryKey, year, show, onClose }: { entryKey: string | null; year: number; show?: 'owner' | 'all'; onClose: () => void }) {
  const { t, lang, archiveLang, dates, notify, confirm } = useApp()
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

  const refresh = () => qc.invalidateQueries({ queryKey: ['chronicle'] })
  const close = async () => {
    if (busy) return
    if (initial.current !== JSON.stringify([from, to, range, title, body]) && !await confirm(t('Discard unsaved changes?'), t('Discard'))) return
    onClose()
  }
  const undoNotice = (message: string, historyId: string | null) => notify(message, historyId ? [{ label: t('Undo'), run: () => { void api(`history/${historyId}/undo`, { json: {} }).then(refresh).catch((e) => notify(String(e.message))) } }] : [])
  const save = async () => {
    if (!isDate(from) || (range && (!isDate(to) || spanYears(from, to).toYear <= spanYears(from).fromYear))) { setError(t('Enter a valid date and make sure the end is not before the start.')); return }
    setBusy(true); setError('')
    try {
      const key = entryKey ?? `entry-${crypto.randomUUID()}`
      const fields = { from, to: range ? to : null, title: { [code]: title.trim() }, body: { [code]: body } }
      const result = entryKey
        ? await api<{ historyId: string | null }>(`chronicle/${encodeURIComponent(key)}/edit`, { method: 'PATCH', json: { ...fields, seen } })
        : await api<{ historyId: string | null }>(`chronicle/${encodeURIComponent(key)}/edit`, { method: 'PUT', json: { ...fields, ...(range ? {} : { to: undefined }) } })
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
    <DialogContent className="max-h-[calc(100dvh-32px)] overflow-y-auto" onCloseAutoFocus={(e) => { if (opener.current?.isConnected) { e.preventDefault(); opener.current.focus() } }}>
      <DialogTitle className="font-serif text-lg font-medium">{entryKey ? t('Edit chronicle entry') : t('Add chronicle entry')}</DialogTitle>
      <p className="text-xs text-ink-soft">{show === 'all' ? t('Everyone with access') : t('Only you')} · {t('Chronicle text is visible as written. Do not include private names.')}</p>
      <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); void save() }}>
        <label className="flex flex-col gap-1 text-sm">{t('Name')}<input className={inputClass} value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={80} disabled={loading || busy} /></label>
        <DateParts label={t('Start date')} value={from} onChange={(value) => { setFrom(value); setError('') }} disabled={loading || busy} t={t} />
        <p className="text-xs text-ink-soft">{t('Year is required; month and day are optional.')}</p>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={range} onChange={(e) => { setRange(e.target.checked); setError('') }} disabled={loading || busy} />{t('Specify an end date')}</label>
        {range && <DateParts label={t('End date')} value={to} onChange={(value) => { setTo(value); setError('') }} disabled={loading || busy} t={t} />}
        {isDate(from) && (!range || isDate(to)) && <p className="rounded-md bg-muted px-3 py-2 text-sm">{t('Shown on the timeline')}: {formatSpan(from, range ? to : null, lang, dates.format)}</p>}
        <label className="flex flex-col gap-1 text-sm">{t('Entry text')}<textarea className={textareaClass} value={body} spellCheck onChange={(e) => setBody(e.target.value)} maxLength={4000} rows={5} disabled={loading || busy} /></label>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <div className="flex flex-wrap gap-2">
          <button type="submit" className={buttonVariants()} disabled={loading || busy || (!!entryKey && seen === null)}>{t('Save')}</button>
          <button type="button" className={buttonVariants({ variant: 'secondary' })} onClick={() => void close()} disabled={busy}>{t('Cancel')}</button>
          {entryKey && <button type="button" className={buttonVariants({ variant: 'secondary' })} onClick={() => void remove()} disabled={loading || busy || seen === null}>{t('Delete')}</button>}
        </div>
      </form>
    </DialogContent>
  </Dialog>
}
