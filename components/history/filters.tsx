import { ACTIONS } from '@/components/ui/actions'
import { useMemo, useRef, useState } from 'react'
import { useInfiniteQuery } from '@tanstack/react-query'
import { api, useT } from '@/lib/client'
import { qk } from '@/lib/query-keys'
import type { HistoryEntry, HistoryKind } from '@/lib/types'
import { foldText } from '@/lib/util/fold'
import { Button } from '@/components/ui/button'
import { IconButton } from '@/components/ui/icon-button'
import { SearchField } from '@/components/ui/search-field'
import { Select } from '@/components/ui/select'

const PAGE = 100
const VISIBLE = 25

/** Keep the first, preloaded page shared with the chart and the card header. */
function useOlderHistory(first: HistoryEntry[], selfId?: string) {
  const t = useT()
  const [more, setMore] = useState(false)
  const path = selfId ? `persons/${selfId}/history` : 'history'
  const query = useInfiniteQuery({
    queryKey: [...qk.history, 'older', selfId],
    queryFn: ({ pageParam }) => api<HistoryEntry[]>(`${path}?offset=${pageParam}`),
    initialPageParam: PAGE,
    getNextPageParam: (last, _, offset) => last.length === PAGE ? offset + PAGE : undefined,
    enabled: more,
  })
  const pages = more ? query.data?.pages : undefined
  // A new change can push an entry over the page boundary during a refresh.
  const rows = useMemo(() => {
    if (!pages) return first
    const seen = new Set(first.map((r) => r.id))
    return first.concat(pages.flat().filter((r) => !seen.has(r.id) && seen.add(r.id)))
  }, [first, pages])
  const older = first.length === PAGE && (!pages || query.hasNextPage) && (
    <Button variant="link" size="sm" loading={query.isFetching}
      onClick={() => { if (!more) setMore(true); else void query.fetchNextPage() }}>
      {query.isError ? t('Try again') : t('Show older changes')}
    </Button>
  )
  return { rows, older }
}

export function useHistoryFilters(first: HistoryEntry[], selfId?: string) {
  const { rows, older } = useOlderHistory(first, selfId)
  const t = useT()
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(0)
  const top = useRef<HTMLDivElement>(null)
  const [author, setAuthor] = useState('')
  const [kind, setKind] = useState('')
  const { authors, kinds } = useMemo(() => {
    const labels: Record<HistoryKind, string> = {
      person: t('Details'), 'person-added': t('Person added'), 'person-removed': t('Person deleted'),
      people: t('People'), relation: t('Relationships'), page: t('Page'), photo: t('Photos'), story: t('Story'),
      place: t('Place'), source: t('Source'), contact: t('Contacts'), chronicle: t('Chronicle'), marker: t('Genogram'),
      access: t('Who can use it'), undo: t('Undone'), redo: t('Redone'), other: t('Other'),
    }
    const names = new Set(rows.map((r) => r.actorName).filter(Boolean))
    const types = new Set(rows.flatMap((r) => r.kind ? [r.kind] : []))
    const authors = [...names].map((value) => ({ value, label: value }))
    const kinds = [...types].map((value) => ({ value, label: labels[value] }))
    return { authors, kinds }
  }, [rows, t])
  const words = foldText(query)
  const matches = useMemo(() => rows.filter((r) => {
    if (author && author !== r.actorName || kind && kind !== r.kind) return false
    if (!words) return true
    return [r.summary, r.actorName, ...(r.people ?? []).map((p) => p.name), ...(r.details ?? []).flatMap((d) => [d.label, d.before, d.after])]
      .some((value) => foldText(value).includes(words))
  }), [rows, words, author, kind])
  const start = Math.min(page, Math.max(0, Math.ceil(matches.length / VISIBLE) - 1)) * VISIBLE
  const shown = matches.slice(start, start + VISIBLE)
  const turn = (delta: number) => {
    setPage(start / VISIBLE + delta)
    top.current?.scrollIntoView({ block: 'start' })
  }
  const filter = (set: (value: string) => void) => (value: string) => { set(value); setPage(0) }
  const navigation = (matches.length > VISIBLE || older) && (
    <div className="flex flex-wrap items-center justify-between gap-x-2 text-xs tabular-nums text-ink-soft">
      {older}
      {matches.length > VISIBLE && <div className="ms-auto flex items-center gap-2">
        <IconButton action="previous" size="sm" aria-label={t('Previous page')} disabled={!start} onClick={() => turn(-1)} />
        <span role="status">{start + 1}–{start + shown.length} / {matches.length}</span>
        <IconButton action="next" size="sm" aria-label={t('Next page')} disabled={start + shown.length >= matches.length} onClick={() => turn(1)} />
      </div>}
    </div>
  )
  const controls = !!rows.length && (
    <div ref={top} className="grid grid-cols-2 gap-1.5 py-2">
      <div className="col-span-2 flex items-center gap-1">
        <SearchField className="min-w-0 flex-1" value={query} onValueChange={filter(setQuery)} placeholder={t('Search the history')} aria-label={t('Search the history')} />
        {(author || kind || query) && <Button type="button" variant="link" size="sm" leading={ACTIONS.restore.icon} onClick={() => {
          setQuery(''); setAuthor(''); setKind(''); setPage(0)
        }}>{t('Reset')}</Button>}
      </div>
      {!!authors.length && <Select size="sm" value={author} onChange={filter(setAuthor)} aria-label={t('All authors')} options={[{ value: '', label: t('All authors') }, ...authors]} />}
      {!!kinds.length && <Select size="sm" value={kind} onChange={filter(setKind)} aria-label={t('All changes')} options={[{ value: '', label: t('All changes') }, ...kinds]} />}
    </div>
  )
  return { controls, shown, navigation, rows }
}
