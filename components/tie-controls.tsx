'use client'
import { useMemo, useSyncExternalStore } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { api, useApp, refreshAfter, useT } from '@/lib/client'
import { sync, tempId } from '@/lib/sync'
import { colorOf, OWN_CATEGORY } from '@/lib/genogram'
import { TIE_CATEGORIES, tieCategory, tieKinds, type TieKind } from '@/lib/genogram-ties'
import { swatchOf, type TieWay } from '@/lib/tie-edit'
import { cn } from '@/lib/utils'
import type { Tie } from '@/lib/types'
import { qk } from '@/lib/query-keys'

const CATALOGUE = tieKinds([])

/** The tie kinds of this archive, the hidden ones marked; the catalogue until the server answers. */
export function useTieKinds() {
  const { data } = useQuery({ queryKey: qk.tieKinds, queryFn: () => api<TieKind[]>('tie-kinds') })
  return useMemo(() => {
    const kinds = data ?? CATALOGUE
    return { kinds, byId: new Map(kinds.map((k) => [k.id, k])) }
  }, [data])
}

/** A kind's name, description and category in words: the catalogue's translated, the archive's own as typed. */
export const tieWords = (t: (phrase: string) => string) => ({
  label: (k: TieKind) => (k.builtin ? t(k.label) : k.label),
  description: (k: TieKind) => (k.builtin ? t(k.description) : k.description),
  category: (id: string) => { const c = tieCategory(id); return c ? t(c.label) : id === OWN_CATEGORY ? t('Own markers') : id },
})
export function useTieWords() {
  const t = useT()
  return useMemo(() => tieWords(t), [t])
}

/** Keep the chart and the card in catalogue order, including custom categories. */
export function useTieOptions(value: string) {
  const { kinds } = useTieKinds()
  const words = useTieWords()
  const offered = kinds.filter((k) => !k.hidden || k.id === value)
  const categories = [...TIE_CATEGORIES.map((c) => c.id), ...new Set(offered.filter((k) => !tieCategory(k.category)).map((k) => k.category))]
  return categories.flatMap((category) => offered.filter((k) => k.category === category).map((kind) => ({
    kind, value: kind.id, label: words.label(kind), group: words.category(category),
    search: [kind.label, words.description(kind)].join(' '), icon: <TieSwatch kind={kind} className="size-auto" />,
  })))
}

/** A short straight sample of the line a kind draws, in its category's colour; arrowheads follow way. */
export function TieSwatch({ kind, way = 'forward', width = 28, height = 10, className }: { kind: TieKind | undefined; way?: TieWay; width?: number; height?: number; className?: string }) {
  if (!kind) return <span aria-hidden className={cn('inline-block flex-none border-t border-dashed border-ink-faint', className)} style={{ width }} />
  const s = swatchOf(kind.line, way, width, height)
  return (
    <svg aria-hidden width={width} height={height} viewBox={`0 0 ${width} ${height}`} className={cn('tie-swatch flex-none overflow-visible', className)} style={{ color: colorOf(kind.color).fg }}>
      {s.strokes.map((x, i) => <path key={i} d={x.d} fill="none" stroke="currentColor" strokeWidth={x.width} strokeDasharray={x.dash} strokeLinecap={x.dash ? 'round' : 'butt'} strokeLinejoin="round" />)}
      {s.outlines.map((d, i) => <path key={`o${i}`} d={d} fill="none" stroke="currentColor" strokeWidth={1.2} strokeLinecap="round" strokeLinejoin="round" />)}
      {s.fills.map((d, i) => <path key={`f${i}`} d={d} fill="currentColor" />)}
    </svg>
  )
}

/** What opens the editor: an existing tie seen from `a`, or a new one from `a`, with the other person and kind when known. */
export interface TieEditorOpen { tie?: Tie; a: string; b?: string; kind?: string }

let opened: (TieEditorOpen & { serial: number }) | null = null
let serial = 0
const listeners = new Set<() => void>()
const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn) } }

/** Opens the relationship editor over whatever is on screen, or closes it with null. */
export function openTieEditor(next: TieEditorOpen | null) {
  opened = next && { ...next, serial: ++serial }
  for (const fn of listeners) fn()
}

/** Whether the editor is open for something `is` true of; a button that opens it shows itself pressed meanwhile. */
export function useTieEditorOpen(is: (o: TieEditorOpen) => boolean) {
  return useSyncExternalStore(subscribe, () => !!opened && is(opened), () => false)
}

/**
 * Adding, changing and removing ties, through the outbox (lib/sync): kept on this device first, shown at once, sent when the
 * network allows. The graph and history refresh, and an added or removed one can be taken back.
 */
export function useTieWrites() {
  const app = useApp()
  const { t } = app
  const qc = useQueryClient()
  const run = async (op: 'add' | 'update' | 'remove', payload: Record<string, unknown>, key: string, said?: string, temp?: string) => {
    // The notice comes with the change itself, not after the server's answer (the line is already shown added or gone), and its
    // Undo takes back exactly this change: before it is sent it is simply dropped, after through its own history entry.
    // Said in the same moment the screen shows it (before the change is even kept), so no older notice's Undo stands in its place.
    let kept: (id: string) => void = () => {}
    const id = new Promise<string>((r) => { kept = r })
    if (said) app.notify(said, [{ label: t('Undo'), run: async () => {
      try {
        // Dropped from the outbox if the server has not seen it, else taken back through its own history entry (said and retried there).
        const how = await sync.undo(await id, async (historyId) => { if (!(await app.undoEntry(historyId))) throw new Error('not undone') })
        if (how === 'cancelled') await refreshAfter(qc, ['family'])
        else if (how === 'nothing') app.notify(t('Nothing to undo'))
      } catch { /* the notice for it has been shown */ }
    } }])
    const answer = await sync.mutate('tie', op, payload, { key, tempId: temp, onKept: kept })
    if (answer.status === 'refused') {
      app.notify(`${t('Could not save')}: ${answer.error ?? ''}`)
      return false
    }
    await qc.invalidateQueries({ queryKey: qk.graph })
    qc.invalidateQueries({ queryKey: qk.history })
    return true
  }
  return {
    add: (body: Record<string, string>) => { const temp = tempId(); return run('add', body, `tie:${temp}`, t('Relationship added'), temp) },
    update: (id: string, body: Record<string, string>) => run('update', { ...body, id }, `tie:${id}`),
    // The line as this screen shows it goes along: one changed meanwhile is not removed blindly (docs/UPDATE-SAFETY.md).
    remove: (id: string) => { const tie = app.graph.ties?.find((x) => x.id === id); return run('remove', { id, ...(tie ? { seen: { tie } } : {}) }, `tie:${id}`, t('Relationship removed')) },
  }
}

export function useOpenedTie() {
  return useSyncExternalStore(subscribe, () => opened, () => null)
}
