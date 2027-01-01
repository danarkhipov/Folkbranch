'use client'
// What a press, a hover or a key on the chart's parts does. The parts are memoized and read these at the moment of the
// event, so a hover redraws only what it lights. Split from graph-canvas.tsx.
import { useRef, type MutableRefObject, type RefObject } from 'react'
import { useApp } from '@/lib/client'
import { formatDate } from '@/lib/dates-format'
import { tieYears } from '@/lib/genogram-ties'
import type { TiePos } from '@/lib/graph/ties'
import { personName } from '@/lib/types'
import type { useChartView } from './chart-view'
import type { useChartLight } from './chart-light'
import type { useLineSelection } from './chart-selection'
import type { useLinkDrawing } from './chart-links'
import type { useCardMove } from './chart-move'
import type { useMarkerList } from './use-marker-list'
import type { useTieWords } from './tie-controls'
import type { ChartScope } from './chart-scope'
import { type ChartActions, pairKey, tieTitle } from './graph-parts'

export interface Tip { x: number; y: number; text: string; tieId?: string; pinned?: boolean }

interface Given {
  view: ReturnType<typeof useChartView>; light: ReturnType<typeof useChartLight>; selection: ReturnType<typeof useLineSelection>
  drawing: ReturnType<typeof useLinkDrawing>; markers: ReturnType<typeof useMarkerList>; tieWords: ReturnType<typeof useTieWords>
  scope: ChartScope; startMove: ReturnType<typeof useCardMove>['startMove']; visibleTies: TiePos[]
  tip: Tip | null; setTip: (next: Tip | null | ((now: Tip | null) => Tip | null)) => void
  setHoveredPerson: (id: string | null) => void; hoverOut: MutableRefObject<ReturnType<typeof setTimeout> | undefined>
  setHoveredTie: (tie: TiePos | null) => void; world: RefObject<HTMLDivElement | null>
}

export function useChartActions({ view, light, selection, drawing, markers, tieWords, scope, startMove, visibleTies, tip, setTip, setHoveredPerson, hoverOut, setHoveredTie, world }: Given) {
  const app = useApp()
  const { t, family, byId, lang } = app
  const { center } = view
  const { hoverSoon, setHoverFamily } = light
  const { sel, setSel, setHoverIds, pick } = selection
  const { startLink, startFromPerson } = drawing
  const { openMarks, leavePill, leaveMarks } = markers
  const selectedTieId = sel?.kind === 'tie' ? sel.ids[0] : null

    const edgeText = (parentIds: string[], childId: string) => {
      const child = byId.get(childId)
      const first = family.relation(childId, parentIds[0], lang)?.label
      const second = parentIds[1] ? family.relation(childId, parentIds[1], lang)?.label : null
      const down = family.relation(parentIds[0], childId, lang)?.label
      return `${[first, second].filter(Boolean).join(', ')} → ${down ?? ''}${child ? ` · ${personName(child) || t('Hidden_neuter')}` : ''}`
    }

    const tipAt = (e: React.MouseEvent, text: string) => {
      const { clientX: x, clientY: y } = e
      setTip((now) => now?.tieId && now.pinned ? now : { x, y, text })
    }

    // The chart's parts are memoized and read these at the moment of the event, so a hover redraws only what it lights.
    const acts = useRef<ChartActions>(null!)
    acts.current = {
      open: app.focus,
      center,
      hover(id) {
        hoverSoon(id)
        clearTimeout(hoverOut.current)
        if (id && !view.isFar()) setHoveredPerson(id)
        else hoverOut.current = setTimeout(() => setHoveredPerson(null), 250)
      },
      drag: startFromPerson,
      move: startMove,
      unfold: scope.toggleCollapse,
      add(type, id) {
        app.quickAdd(type, id)
      },
      enterLine(familyKey, ids) { setHoverFamily(familyKey); setHoverIds(ids) },
      leaveLine() { setTip((now) => now?.tieId && now.pinned ? now : null); setHoverFamily(null); setHoverIds([]) },
      tipEdge(ev, e) { if (!sel) tipAt(ev, edgeText(e.parentIds, e.childId)) },
      tipUnion(ev, u) {
        const { aId, bId, startDate } = u.union
        const pair = pairKey(aId, bId)
        const labels = visibleTies.filter((pos) => !pos.stub && pairKey(pos.tie.aId, pos.tie.bId) === pair).map(({ kind }) => tieWords.label(kind))
        tipAt(ev, [`${family.relation(bId, aId, lang)?.label ?? ''}, ${family.relation(aId, bId, lang)?.label ?? ''}`, formatDate(startDate, app.dates.lang, { format: app.dates.format }), ...new Set(labels)].filter(Boolean).join(' · '))
      },
      enterTie(pos) { if (!view.isFar()) setHoveredTie(pos) },
      leaveTie() { setHoveredTie(null); setTip((now) => now?.tieId && !now.pinned ? null : now) },
      tipTie(ev, pos, pin = false) {
        if (!pin && (tip?.pinned || selectedTieId === pos.id)) return
        const years = tieYears(pos.tie, app.dates), note = pos.tie.note?.trim()
        const text = [tieTitle(pos, byId, t), ...(!pos.stub ? [years, note && (note.length > 180 ? `${note.slice(0, 180)}…` : note)] : [])].filter(Boolean).join(' · ')
        const point = 'clientX' in ev && (!pin || ev.detail !== 0) ? { x: ev.clientX, y: ev.clientY } : (() => {
          const r = world.current!.getBoundingClientRect(), scale = view.zoom()
          return { x: r.left + pos.mid.x * scale, y: r.top + pos.mid.y * scale }
        })()
        setTip({ ...point, text, tieId: pos.id, pinned: pin })
      },
      openTieStub(id) { setSel(null); setTip(null); setHoveredTie(null); app.focus(id, { center: true }) },
      tipDot(ev) { if (app.canEdit) tipAt(ev, t('Add a child of this couple')) },
      hideTip() { setTip(null) },
      openMarks(...args) {
        openMarks(...args)
        setTip((now) => (now?.tieId && now.pinned ? null : now))
      },
      leavePill,
      leaveMarks,
      pick,
      startDot(e, u) { startLink(e, { parents: [u.union.aId, u.union.bId] }, u.x, u.y, () => app.quickAdd('child', u.union.aId, u.union.bId)) },
      addChild(u) { app.quickAdd('child', u.union.aId, u.union.bId) },
    }

  return acts
}
