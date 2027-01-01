import { useT } from '@/lib/client'
import { Button } from './button'

/** Optional actions keep constrained lists from offering an invalid selection. */
export function SelectionActions({ count, total, onAll, onClear }: {
  count: number; total: number; onAll?: () => void; onClear?: () => void
}) {
  const t = useT()
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs">
      <span className="me-auto tabular-nums text-ink-soft" aria-live="polite" aria-label={t('Selected')}>{count} / {total}</span>
      {onAll && <Button type="button" variant="link" size="sm" disabled={count === total} onClick={onAll}>{t('Select all')}</Button>}
      {onClear && <Button type="button" variant="link" size="sm" disabled={!count} onClick={onClear}>{t('Deselect all')}</Button>}
    </div>
  )
}
