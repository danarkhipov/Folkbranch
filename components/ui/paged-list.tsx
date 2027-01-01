'use client'
import { flushSync } from 'react-dom'
import { useEffect, useState, type ReactNode } from 'react'
import { useT } from '@/lib/client'
import { foldText } from '@/lib/util/fold'
import { SearchField } from './search-field'
import { IconButton } from './icon-button'

const SIZE = 20

/** Filter before rendering expensive rows. Editors always receive the original list index. */
export function PagedList<T>({ items, label, text, children, placeholder, printAll, last = false, pinned, className }: {
  items: T[]; label: string; text: (item: T) => string; children: (item: T, index: number) => ReactNode
  pinned?: number; placeholder?: string; printAll?: boolean; last?: boolean; className?: string
}) {
  const t = useT()
  const [printing, setPrinting] = useState(false)
  useEffect(() => {
    if (!printAll) return
    const before = () => flushSync(() => setPrinting(true))
    const after = () => setPrinting(false)
    window.addEventListener('beforeprint', before)
    window.addEventListener('afterprint', after)
    return () => { window.removeEventListener('beforeprint', before); window.removeEventListener('afterprint', after) }
  }, [printAll])
  const [query, setQuery] = useState('')
  const [page, setPage] = useState<number | null>(last ? null : 0)
  const term = foldText(query.trim())
  const matches: number[] = []
  items.forEach((item, i) => { if (!term || foldText(text(item)).includes(term)) matches.push(i) })
  const end = Math.max(0, Math.ceil(matches.length / SIZE) - 1)
  const current = Math.min(page ?? end, end)
  const start = current * SIZE
  const visible = printing ? matches : matches.slice(start, start + SIZE)
  if (!printing && pinned != null && pinned >= 0 && pinned < items.length && !visible.includes(pinned)) visible.unshift(pinned)
  return (
    <>
      {(items.length > SIZE || query) && <SearchField className="mb-2" aria-label={label} placeholder={placeholder} value={query} onValueChange={q => { setQuery(q); setPage(0) }} />}
      {!printing && !!end && <div className="mb-1 flex items-center justify-end gap-2 text-xs tabular-nums">
        <IconButton action="previous" size="sm" aria-label={t('Previous page')} disabled={!start} onClick={() => setPage(current - 1)} />
        <span aria-live="polite">{start + 1}–{Math.min(start + SIZE, matches.length)} / {matches.length}</span>
        <IconButton action="next" size="sm" aria-label={t('Next page')} disabled={current === end} onClick={() => setPage(current + 1)} />
      </div>}
      {term && !visible.length && <p className="text-sm text-ink-soft">{t('Nothing found.')}</p>}
      <div className={className}>{visible.map(i => children(items[i], i))}</div>
    </>
  )
}
