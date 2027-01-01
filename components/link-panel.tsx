'use client'
// What a drag from one person to another opens when the pair needs a choice: a small card that says what is already
// between the two (the family link, the relationship lines) and lets the editor add either right there, without leaving the
// chart. It is not an error: a pair that is already related is the usual case for a line of relationship. Opened by
// openLinkPanel (components/chart-links.ts), shown once by LinkPanelHost; every write goes through the same calls as the
// person's card and the tie editor, so every change lands in history with its undo.
import { useMemo, useState } from 'react'
import { useApp } from '@/lib/client'
import { tiesBetween } from '@/lib/tie-edit'
import { lifeYears, type Certainty, type ParentKind, type Person, type Union } from '@/lib/types'
import { CloseButton } from '@/components/ui/icon-button'
import { Mini } from './person-mini'
import { useTieWrites } from './tie-controls'
import { FloatScope, useFloat } from '@/components/ui/float'
import { Panel } from '@/components/ui/panel'
import { nameOf, type Direct, type GuessedLink } from './link-panel-shared'

export type { Direct, GuessedLink } from './link-panel-shared'
import { useLinkPanelPlace } from './link-panel-place'
import { AlreadyThere } from './link-panel-now'
import { KinSection } from './link-panel-kin'
import { LinesSection } from './link-panel-lines'

/** What the card needs from the drag that opened it. */
export interface LinkPanelOpen {
  /** The person the line was drawn from, and the one it was dropped on. */
  a: string
  b: string
  /** Where the pointer was let go, in the window: the card keeps away from it. */
  x: number
  y: number
  /** Marks the chart's view as the person's, and returns what undoes that when the change fails. */
  anchor: () => () => void
  /** The link the drag guessed from the chart's rows: the one chip that starts chosen. */
  guess?: GuessedLink | null
}

export { QUICK_TIES } from './link-panel-lines'

/** Years that wrap only after the dash, so "н. в." or a date never breaks in the middle. */
const yearsLine = (years: string) => years.split(' – ').map((part) => part.replaceAll(' ', '\u00a0')).join('\u00a0– ')

export function directLink(a: string, b: string, unions: Union[], parentChild: { parentId: string; childId: string; kind: ParentKind; certainty: Certainty }[]): Direct {
  const union = unions.find((u) => (u.aId === a && u.bId === b) || (u.aId === b && u.bId === a))
  if (union) return { type: 'spouse', union }
  const link = parentChild.find((l) => (l.parentId === a && l.childId === b) || (l.parentId === b && l.childId === a))
  return link ? { type: 'parent', parent: link.parentId, child: link.childId, kind: link.kind, certainty: link.certainty } : null
}

export function LinkPanel({ a, b, anchor, guess, onClose }: LinkPanelOpen & { onClose: () => void }) {
  const { t, canEdit, byId, graph } = useApp()
  const writes = useTieWrites()
  const pa = byId.get(a), pb = byId.get(b)
  const float = useFloat(true, onClose)
  const { root, body, placed, markMore } = useLinkPanelPlace(a, float, onClose)
  const [busy, setBusy] = useState(false)

  const direct = useMemo(() => directLink(a, b, graph.unions, graph.parentChild), [a, b, graph.unions, graph.parentChild])
  const ties = tiesBetween(graph.ties, a, b)
  const anyLiving = !!(pa?.living || pb?.living)

  const head = t('{a} and {b}').replace('{a}', () => nameOf(pa, t)).replace('{b}', () => nameOf(pb, t))
  const person = (p: Person | undefined) => (
    <span className="flex min-w-0 flex-1 basis-[9rem] items-center gap-2">
      {p && !p.hidden ? <Mini person={p} size={32} /> : <span className="size-8 flex-none rounded-full border border-dashed border-input" aria-hidden />}
      <span className="min-w-0">
        <span className="block break-anywhere text-sm font-medium leading-snug text-ink">{nameOf(p, t)}</span>
        {p && !p.hidden && lifeYears(p) && <span className="block text-xs leading-snug text-ink-soft tabular-nums">{yearsLine(lifeYears(p))}</span>}
      </span>
    </span>
  )

  return (
    <FloatScope node={float}><Panel as="dialog" variant="card" label={head} ref={root as React.Ref<HTMLElement>} tabIndex={-1} data-float={float.id} data-link-panel className="link-panel" style={placed ? undefined : { visibility: 'hidden' }}>
      <header className="flex items-center gap-2 border-b border-border px-3 pb-2 pt-3">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-1.5 gap-y-2">
          {person(pa)}
          <span aria-hidden className="flex-none text-ink-faint">—</span>
          {person(pb)}
        </div>
        <CloseButton onClick={onClose} className="-mr-1" />
      </header>
      <div ref={body} onScroll={markMore} className="link-panel-body flex min-h-0 flex-col gap-3 overflow-y-auto px-3 pb-3 pt-2.5">
        <AlreadyThere a={a} b={b} direct={direct} ties={ties} anyLiving={anyLiving} writes={writes} onClose={onClose} />

        {canEdit && !direct && <KinSection a={a} b={b} guess={guess} anchor={anchor} busy={busy} setBusy={setBusy} onClose={onClose} />}

        {canEdit && <LinesSection a={a} b={b} anyLiving={anyLiving} writes={writes} busy={busy} setBusy={setBusy} onClose={onClose} />}
        {!canEdit && <p className="text-xs text-ink-soft">{t('Only editors can change the links.')}</p>}
      </div>
    </Panel></FloatScope>
  )
}
