'use client'
// The details a genogram marker and a relationship line both carry: years, a note, the source, how sure, who sees it.
// One set of fields, so the card's marker popover and the relationship editor read and behave alike.
import { useState } from 'react'
import { Lock } from 'lucide-react'
import { DateInput } from '@/components/ui/date-input'
import { Select } from '@/components/ui/select'
import { inputClass } from '@/components/ui/input'
import { useApp } from '@/lib/client'
import { markerYears } from '@/lib/genogram'
import { rangeProblem } from '@/lib/date-segments'
import { yearOf } from '@/lib/types'
import { cn } from '@/lib/utils'
import type { Certainty, Marker, MarkerVisibility } from '@/lib/types'
import { CERTAINTY, GrowText } from './person-fields'

const CERTAINTIES: Certainty[] = ['documented', 'family', 'assumed']

/** What a marker or a relationship line may carry besides its kind: years, a note, where it is known from, how sure, who sees it. */
export type DetailValue = Pick<Marker, 'from' | 'to' | 'note' | 'source' | 'certainty' | 'visibility'>

/**
 * Whether saving must wait: the end is before the start AND the dates are not the ones already saved. A record an older
 * version stored with its end before its start shows the hint, but its other fields can still be changed.
 */
export function rangeBlocks(value: Pick<DetailValue, 'from' | 'to'>, saved?: Pick<DetailValue, 'from' | 'to'>) {
  if (!rangeProblem(value.from ?? '', value.to ?? '')) return false
  return !saved || (value.from ?? '') !== (saved.from ?? '') || (value.to ?? '') !== (saved.to ?? '')
}

/** The details as a reader sees them: only what is filled in. */
export function MarkerDetailList({ value: m }: { value: DetailValue }) {
  const { t, dates } = useApp()
  return (
    <dl className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1">
      {markerYears(m, dates) && <><dt className="text-ink-soft">{t('Years')}</dt><dd className="tabular-nums">{markerYears(m, dates)}</dd></>}
      {m.note && <><dt className="text-ink-soft">{t('Note')}</dt><dd className="whitespace-pre-wrap break-anywhere">{m.note}</dd></>}
      {m.source && <><dt className="text-ink-soft">{t('Source')}</dt><dd className="break-anywhere">{m.source}</dd></>}
      {m.certainty && <><dt className="text-ink-soft">{t('Certainty')}</dt><dd>{t(CERTAINTY[m.certainty])}</dd></>}
    </dl>
  )
}

/**
 * The details as an editor fills them in, for a marker and a relationship line alike. `set` changes what is shown (with
 * `now`, a choice from a list, also saves); `commit` saves typed text when its field loses focus. `byDefault`: the kind
 * is kept from readers unless an editor shows it, and `hiddenNote` says so.
 */
export function MarkerDetailFields({ value: m, set, commit, byDefault, hiddenNote, start, hintId }: { hintId?: string; value: DetailValue; set: (patch: Partial<DetailValue>, now?: boolean) => void; commit: () => void; byDefault: boolean; hiddenNote: string; /** The year a first step in the dates begins from, as a person's birth. */ start?: number }) {
  const { t } = useApp()
  const field = (key: 'source', label: string, placeholder: string) => (
    <label className="flex min-w-0 flex-col gap-0.5">
      <span className="text-xs text-ink-soft">{label}</span>
      <input className={cn(inputClass, 'h-8')} value={m[key] ?? ''} placeholder={placeholder} maxLength={key === 'source' ? 300 : 60} onChange={(e) => set({ [key]: e.target.value })} onBlur={() => commit()} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} />
    </label>
  )
  const [ongoing, setOngoing] = useState(!!m.from && !m.to)
  const bad = rangeProblem(m.from ?? '', m.to ?? '')
  return (
    <>
      {/* One row: the two dates and whether it is still going. It is saved once, when focus leaves the row. */}
      <div className="flex flex-wrap items-start gap-x-1.5 gap-y-1.5" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) commit() }}>
        <div className="flex items-center gap-1.5"><DateInput label={t('From_year')} start={start} value={m.from ?? ''} onChange={(v) => set({ from: v })} /></div>
        <div className="flex items-center gap-1.5"><span className="flex h-9 items-center text-ink-faint pointer-coarse:h-10" aria-hidden>–</span><DateInput label={t('To_year')} disabled={ongoing} start={(m.from ? yearOf(m.from) : null) ?? start} value={ongoing ? '' : m.to ?? ''} onChange={(v) => set({ to: v })} /></div>
        <label className="ml-1.5 flex h-9 items-center gap-1.5 text-sm text-ink-soft pointer-coarse:h-10"><input type="checkbox" className="size-4 accent-[var(--ink)]" checked={ongoing} onChange={(e) => { setOngoing(e.target.checked); if (e.target.checked && m.to) set({ to: '' }) }} />{t('Still going')}</label>
        {bad && !ongoing && <p id={hintId} role="alert" className="basis-full text-xs text-destructive">{t('The end is before the start')}</p>}
      </div>
      <label className="flex flex-col gap-0.5">
        <span className="text-xs text-ink-soft">{t('Note')}</span>
        {/* The box is the wrapper's: GrowText's own text area has no padding or border of its own. */}
        <span className="block min-h-8 rounded-lg border border-input bg-white px-3 py-[5px] text-sm text-ink focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-rust [&_textarea]:!bg-transparent [&_textarea]:!shadow-none">
          <GrowText value={m.note ?? ''} maxLength={800} placeholder={t('What exactly, in a few words')} aria-label={t('Note')} onChange={(e) => set({ note: e.target.value })} onBlur={() => commit()} />
        </span>
      </label>
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,9rem)] gap-2">
        {field('source', t('Source'), t('document, archive, who told it'))}
        <label className="flex flex-col gap-0.5">
          <span className="text-xs text-ink-soft">{t('Certainty')}</span>
          <Select look="small" aria-label={t('Certainty')} value={m.certainty ?? ''} onChange={(v) => set({ certainty: (v || undefined) as Certainty | undefined }, true)} options={[{ value: '', label: t('Not said') }, ...CERTAINTIES.map((c) => ({ value: c, label: t(CERTAINTY[c]) }))]} />
        </label>
      </div>
      <label className="flex flex-col gap-0.5">
        <span className="text-xs text-ink-soft">{t('Who sees it')}</span>
        <Select look="small" aria-label={t('Who sees it')} value={m.visibility ?? ''} onChange={(v) => set({ visibility: (v || undefined) as MarkerVisibility | undefined }, true)} options={[
          { value: '', label: byDefault ? t('Editors only, as for this kind') : t('Everyone who may see the card') },
          ...(byDefault ? [{ value: 'readers', label: t('Readers too: I have checked it is safe to show') }] : [{ value: 'editors', label: t('Editors only') }]),
        ]} />
      </label>
      {byDefault && m.visibility !== 'readers' && <p className="flex items-start gap-1.5 text-xs leading-snug text-ink-soft"><Lock size={12} className="mt-0.5 flex-none" aria-hidden />{hiddenNote}</p>}
    </>
  )
}
