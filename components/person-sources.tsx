'use client'
// The sources of a card: where each is, its reference and what the record says. Split from person-details.tsx.
import { Resettable } from '@/components/ui/resettable'
import { useT } from '@/lib/client'
import { RELIABILITY } from '@/lib/claims'
import type { Reliability, Source } from '@/lib/types'
import { useRepositories } from './places-tab'
import { Field, ReadText } from './person-fields'
import { Select } from '@/components/ui/select'
import { ActionButton } from '@/components/ui/action-button'
import { IconButton } from '@/components/ui/icon-button'
import { RowRemove } from './person-facts'

/** Where genealogical records usually come from; the kind fills the title in one click. */
export const SOURCE_RELIABILITY: Record<string, Reliability> = { 'Метрическая книга': 'original', 'Перепись': 'original', 'Архив ЗАГС': 'original', 'Военный архив': 'original', 'Семейный документ': 'original', 'Рассказ родных': 'witness' }

export const SOURCE_KINDS = ['Parish register', 'Census', 'Civil registry', 'Military archive', 'Family document', 'Family account', '']

/** One source: where it is, its reference, the sheet and a link. Saved when a field loses focus. */
export function SourceRow({ source: s, readOnly: locked, fresh, editing = fresh, onEditing, onChange, onRemove }: { editing?: boolean; onEditing?: (value: boolean) => void; source: Source; readOnly: boolean; fresh: boolean; onChange: (s: Partial<Source>) => void; onRemove: () => void }) {
  const t = useT()
  const readOnly = locked || !editing
  // A family account has no archive reference to ask for.
  const personal = [t('Family account'), t('Family document')].includes(s.title)
  const { data: repos = [] } = useRepositories()
  const repoName = repos.find((r) => r.id === s.repositoryId)?.name ?? ''
  const field = (key: keyof Source, placeholder: string, cls: string, auto?: boolean) => (readOnly
    ? <ReadText value={String(s[key] ?? '')} className={cls} />
    : <Field address value={String(s[key] ?? '')} autoFocus={auto} placeholder={t(placeholder)} className={cls} onSave={value => onChange({ [key]: value })} />)
  const row = (label: string, key: keyof Source, placeholder: string, auto?: boolean) => (!readOnly || s[key]) && (
    <>
      <span className="text-sm text-ink-soft">{t(label)}</span>
      {field(key, placeholder, 'text-ink', auto)}
    </>
  )
  return (
    <div className="group relative flex flex-col gap-2.5 min-w-0 py-2">
      {!locked && !editing && <IconButton action="edit" size="xs" className="absolute end-0 top-0" aria-label={t('Edit') + ' · ' + t('Source')} onClick={() => onEditing?.(true)} />}
      <div className="pe-8 max-sm:pe-11 font-medium">{field('title', 'Source name', 'font-medium', fresh && !s.title)}</div>
      <div className="grid grid-cols-[min(32%,var(--label))_minmax(0,1fr)] gap-x-3 gap-y-2 items-baseline">
        <span className="text-sm text-ink-soft">{t('Kind')}</span>
        {readOnly
          ? <span className="text-ink-soft">{t(RELIABILITY[s.reliability ?? 'copy'])}</span>
          : <Select size="sm" aria-label={t('Kind')} value={s.reliability ?? 'copy'} onChange={(v) => onChange({ reliability: v as Reliability })} options={Object.entries(RELIABILITY).map(([k, v]) => ({ value: k, label: t(v) }))} />}
        {row(personal ? 'Details_more' : 'Reference', 'ref', personal ? 'who told it or where it is kept' : 'collection, series, file', fresh && !!s.title)}
        {(!personal || s.page) && row('Page_sheet', 'page', 'e.g. 12')}
        {row('Link_url', 'url', 'https://…')}
        {(!personal || s.record) && row('Entry', 'record', 'entry number, line')}
        {row('Date of the document', 'date', 'when it was written')}
        {(!personal || s.repositoryId) && (repoName || !readOnly) && (
          <>
            <span className="text-sm text-ink-soft">{t('Archive')}</span>
            {readOnly
              ? <span className="text-ink-soft break-anywhere">{repoName}</span>
              : <Resettable active={!!s.repositoryId} label={t('Clear') + ' · ' + t('Archive')} onReset={() => onChange({ repositoryId: undefined })}>
            <Select size="sm" aria-label={t('Archive')} value={s.repositoryId ?? ''} onChange={(v) => onChange({ repositoryId: v || undefined })} options={[{ value: '', label: repos.length ? t('Not chosen') : t('Archives are added under «Family overview»') }, ...repos.map((r) => ({ value: r.id, label: r.name }))]} />
          </Resettable>}
          </>
        )}
      </div>
      {(s.transcription || !readOnly) && (
        <div className="flex flex-col gap-1.5">
          <span className="text-ink-soft">{t('Transcription')}</span>
          {readOnly
            ? <p className="whitespace-pre-wrap break-anywhere">{s.transcription}</p>
            : <Field value={s.transcription ?? ''} placeholder={t('The record as it reads')} label={t('Transcription')} onSave={transcription => onChange({ transcription })} />}
        </div>
      )}
      {!readOnly && <>
        <RowRemove onRemove={onRemove} />
        <ActionButton action="confirm" withIcon size="sm" variant="secondary" className="self-start" onClick={() => onEditing?.(false)}>{t('Done')}</ActionButton>
      </>}
    </div>
  )
}
