'use client'
import { FloatScope, useFloat } from '@/components/ui/float'
import { useChangedCards } from './chart-changes'
import { appHeight, appWidth, inApp } from '@/lib/app-box'
import { useCallback, useEffect, forwardRef, memo, useImperativeHandle, useMemo, useRef, useState } from 'react'
import { cardBox, chartLayout } from '@/lib/graph/layout'
import { sheetProps, useChartStyle } from './chart-style'
import { frameProps } from './chart-frame'
import { avatarUrl, useApp, useFocusId } from '@/lib/client'
import { chartFaces, DOT_ZOOM } from '@/lib/chart-faces'
import { cn } from '@/lib/utils'
import { useChartLight } from './chart-light'
import { useCardMove } from './chart-move'
import type { ChartScope } from './chart-scope'
import { useLinkDrawing } from './chart-links'
import { useLineSelection } from './chart-selection'
import { ChartCards, IN_FULL, KEPT } from './chart-cards'
import { useChartView } from './chart-view'
import { birthRanges } from '@/lib/graph/row-years'
import { RowYears } from './chart-views/row-years'
import { ChartPaper } from './chart-paper'
import { useArrival } from './use-opening'
import { useChartFocusDom } from '@/lib/chart-focus'
import { Lines, TieLines } from './graph-parts'
import { HitAreas, HitTails, FamilyDots, UnionEndMarks } from './graph-hits'
import { useChartActions, type Tip } from './use-chart-actions'
import { useTieLight } from './use-tie-light'
import { FamilyLineBar, TieLinkbar } from './relationship-hosts'
import { CanvasMenu, menuAt, type CanvasPoint } from './canvas-menu'
import { cardRenderer } from './chart-card-renderer'
import { useChartLayers } from '@/lib/chart-layers'
import { tieKinds } from '@/lib/genogram-ties'
import { layoutTies, type TiePos } from '@/lib/graph/ties'
import { crossedPlates } from '@/lib/graph/crossed-plates'
import { useChartMarks } from './use-marker-kinds'
import { useTieWords } from './tie-controls'
import { MarkerList } from './marker-list'
import { useMarkerList } from './use-marker-list'
import { requestCardTab } from '@/lib/card-tab'
import { useEscape } from '@/components/hooks/use-escape'
const CHART_TIE_KINDS = new Map(tieKinds([]).map((k) => [k.id, k]))

/** From this many people on, the chart is not kept as one layer (globals.css, .world.large). */
const LARGE = 250

export interface CanvasHandle {
  fit: () => void
  zoomBy: (k: number) => void
  center: (id: string) => void
  anchorForEdit: (id: string) => () => void
}

export const GraphCanvas = memo(forwardRef<CanvasHandle, { pathIds: string[] | null; groupIds: Set<string> | null; panelOpen: boolean; leftInset?: number; scope: ChartScope; /** The app is opening: people come a few at a time, under the loader. */ opening?: boolean; onOpened?: () => void; /** The app has opened and the chart stands: the rest of the family may be drawn around the window. */ calm?: boolean }>(
  function GraphCanvas({ pathIds, groupIds, panelOpen, leftInset = 0, scope, opening = false, onOpened, calm = true }, ref) {
    const app = useApp()
    const focusId = useFocusId()
    const { graph, family, me, lang, t, byId } = app
    const drawn = scope.shown ?? graph
    const chartStyle = useChartStyle()
    const layout = useMemo(() => chartLayout(drawn, app.rootsBelow, scope.pins, chartStyle), [drawn, app.rootsBelow, scope.pins, chartStyle])
    // Genogram markers and the parts of a card this viewer chose to show: a choice of this device (lib/chart-layers.ts).
    const layers = useChartLayers()
    const rows = useMemo(() => layers.rowYears ? birthRanges(layout.cards, byId) : [], [layers.rowYears, layout, byId])
    const tiesOn = layers.ties && layers.markers
    // Scope and folding only affect layout. The server-supplied graph still knows who is at the other end of a stub.
    const tiePositions = useMemo(() => layoutTies(layout, tiesOn ? (graph.ties ?? []).filter((tie) => CHART_TIE_KINDS.has(tie.kind)) : [], CHART_TIE_KINDS, { knownPeople: byId }), [layout, graph.ties, byId, tiesOn])
    const crossed = useMemo(() => crossedPlates(layout, tiePositions, byId), [layout, tiePositions, byId])
    const marks = useChartMarks(drawn.persons, layers)
    const view = useChartView(layout, scope.pins, panelOpen, leftInset + (rows.length ? 43 : 0), focusId, tiePositions, () => app.notify(t('The chart is too large to fit even at the smallest zoom')), marks)
    const tieWords = useTieWords()
    const { canvas, world, clipped, shown, pressed, center, pattern } = view
    // Keep keyboard order stable across pans. Hover and selection reuse the current window.
    const order = useMemo(() => new Map(graph.persons.map((p, i) => [p.id, i])), [graph.persons])
    const cardIds = useMemo(() => [...layout.cards.keys()].sort((a, b) => order.get(a)! - order.get(b)!), [layout, order])
    // The app opens with the whole family on the page, so that no line is seen before its people. Of a large one only those in the
    // window come under the loader; the rest have their places kept (ChartCards' seats) until they are drawn, once it has gone.
    const firstIds = useMemo(() => (opening && cardIds.length > IN_FULL ? cardIds.filter((id) => view.motion.inWindow(cardBox(layout.cards.get(id)!))) : cardIds), [opening, cardIds, layout, view.motion, view.turn])  // eslint-disable-line react-hooks/exhaustive-deps -- the window is another after a jump
    const arrived = useArrival(firstIds.length, opening, onOpened)
    const cardsNow = useMemo(() => (arrived === Infinity ? cardIds : firstIds.slice(0, arrived)), [cardIds, firstIds, arrived])
    const sexOf = useCallback((id: string) => byId.get(id)?.sex ?? 'U', [byId])
    // Only the opening window blocks reveal. Newly mounted cards request their own portraits.
    useEffect(() => {
      const ahead = opening && layers.photos && view.motion.k() >= DOT_ZOOM ? firstIds.flatMap((id) => {
        const p = byId.get(id), c = layout.cards.get(id), src = p?.avatarMediaId ? avatarUrl(p) : ''
        return p && c && src.startsWith('/api/') ? [{ id, url: src + (p.living ? '' : '&tone=past'), x: c.x, y: c.y + 34 }] : []
      }) : []
      chartFaces().expect(ahead, opening)
    }, [firstIds, layout, byId, layers.photos, opening, view.motion])
    const hourglass = scope.scope === 'hourglass' ? scope.rootId : null
    const branchKin = useMemo(() => hourglass && layers.kinship && !focusId ? family.relatives(hourglass, lang) : null, [hourglass, layers.kinship, focusId, family, lang])
    const light = useChartLight(layout, pathIds, groupIds, view.isFar)
    const { kin, near: hoverKin, wave, fromMe, active: lit, hotPairs, lightMode, childNote } = light
    // While a move takes the view to a person, much of a large chart is still on the page; the glow of their family waits for the
    // move's end, when only the cards in view are left to restyle (a class on the chart restyles every card in it).
    const active = shown.settling && shown.cards.size >= 120 ? null : lit
    const [hoveredPerson, setHoveredPerson] = useState<string | null>(null)
    const hoverOut = useRef<ReturnType<typeof setTimeout>>(undefined)
    useEffect(() => () => clearTimeout(hoverOut.current), [])
    useChartFocusDom(world)
    const [hoveredTie, setHoveredTie] = useState<TiePos | null>(null)
    const drawing = useLinkDrawing(layout, view.toChart, () => light.setHoverId(null), view.anchorForEdit)
    const { draft, startEndMove, handlesFor } = drawing
    const [menu, setMenu] = useState<CanvasPoint | null>(null)
    useEffect(() => {
      if (!menu) return
      const close = () => setMenu(null)
      window.addEventListener('wheel', close, { passive: true })
      window.addEventListener('resize', close)
      return () => { window.removeEventListener('wheel', close); window.removeEventListener('resize', close) }
    }, [menu])
    useEscape(() => setMenu(null), { enabled: !!menu })
    const [tip, setTip] = useState<Tip | null>(null)
    // A card's markers in words, grown out of its badge (components/marker-list.tsx); when it is open is decided by
    // one small state machine (lib/marker-hover.ts).
    const markerList = useMarkerList(graph)
    const { markList, closeMarks } = markerList
    // A relationship's tip kept open by a tap goes with the next tap elsewhere, or Escape.
    const pinned = tip?.pinned
    // The words were taken when the badge was tapped: a change to the family (a marker removed, made private) closes them.
    useEffect(() => { setTip((now) => (now?.tieId ? null : now)) }, [graph])
    useFloat(!!pinned, () => setTip(null), { inside: (target) => !!target.closest('.tie-hit') })
    useEscape(() => setTip(null), { enabled: !!pinned })
    const barPress = useRef(0)
    const selection = useLineSelection(layout, () => setTip(null), view.anchorForEdit)
    const { sel, setSel, selIds, selEdges, selUnion, selTie, hoverIds, removeSelected, linkbar } = selection
    const selectedTieId = sel?.kind === 'tie' ? sel.ids[0] : null
    // Opening a person's card puts the line's bar away: it belongs to the chart, the card is the thing being looked at now.
    useEffect(() => { if (focusId) setSel(null) }, [focusId, setSel])
    // The chosen line and its bar stay only while the press is on them, on a line or an end's handle, or in a list they
    // opened; another floating thing puts them away (lib/floats.ts).
    const selFloat = useFloat(!!sel, () => setSel(null), { underWindow: true, inside: (target) => !!target.closest('.tie-bar, .linkbar, .line-hit, .link-handle') })
    const visibleTies = shown.ties
    const compact = shown.edges.length > 160 && view.motion.k() <= 0.1
    const hitStyle = { '--hit-k': view.hitZoom } as React.CSSProperties
    const { selectedTie, litTie, litPairs, litEnds } = useTieLight({ visibleTies, selectedTieId, hoveredTie, setHoveredTie, hoveredPerson, hotPairs, canEdit: app.canEdit, setSel, tipTieId: tip?.tieId, dropTip: () => setTip(null) })

    const { moving, startMove } = useCardMove(layout, scope, view.zoom, view.panBy)
    const changed = useChangedCards(graph)

    // Said once for a few seconds: it covers people's names, and after that everyone knows.
    const [hintSeen, setHintSeen] = useState(false)
    useEffect(() => { if (!clipped) return; const timer = setTimeout(() => setHintSeen(true), 6000); return () => clearTimeout(timer) }, [clipped])
    useImperativeHandle(ref, () => ({ fit: () => view.refit(hourglass), center, zoomBy: view.zoomBy, anchorForEdit: view.anchorForEdit }))

    const acts = useChartActions({ view, light, selection, drawing, markers: markerList, tieWords, scope, startMove, visibleTies, tip, setTip, setHoveredPerson, hoverOut, setHoveredTie, world })

    const card = useMemo(() => cardRenderer({ byId, layout, kin: kin ?? branchKin, hoverKin, litEnds, active, litTie, fromMe, pathIds, focusId, family, childNote, moving, wave, me, draft, changed, scope, app, acts, marks, layers, lang, crossed }),
      [byId, layout, kin, branchKin, hoverKin, litEnds, active, litTie, fromMe, pathIds, focusId, family, childNote, moving, wave, me, draft, changed, scope, app, acts, marks, layers, lang, crossed])

    return (
      <div ref={canvas} className="canvas" {...sheetProps(layout.style.sheet)} onPointerDownCapture={(e) => { if ((e.target as Element).closest?.('.linkbar, .tie-bar')) barPress.current = Date.now(); }} onContextMenu={(e) => { const at = menuAt(e, { canvas: canvas.current, world: world.current, hidden: (id) => !!byId.get(id)?.hidden, layout, toChart: view.toChart, rootsBelow: app.rootsBelow }); if (at) { setTip(null); setMenu(at) }}} onClick={(e) => {
        // A press that began on a line's bar (its menu opening under the finger) is not a click on the empty chart.
        if (Date.now() - barPress.current < 600) return
        if (e.target === canvas.current || e.target === world.current) { app.focus(null); setSel(null) }
      }}>
        <ChartPaper ref={view.paper} pattern={pattern} />
        {/* The window onto the chart: what grows out of the loader as the app opens (components/chart-reveal.ts), and only what is in
            the window, so the browser has the window to paint for it and not the whole family at every size of the growing. */}
        <div className="world-stage">
        <div ref={world} {...frameProps(layout.style)} className={cn('world', layout.cards.size >= LARGE && 'large', view.overview && 'far', (active || litTie) && 'focused', draft && 'linking', !layers.dates && 'no-dates', !layers.kinship && 'no-kin')}>
          <svg className="links" width="1" height="1">
            <Lines compact={compact} families={shown.families} unions={shown.unions} active={active} hotPairs={hotPairs} lightMode={lightMode} selIds={selIds} hoverIds={hoverIds} wave={wave} chart={layout.style} />
            <TieLines ties={visibleTies} hotPairs={litPairs} hoverId={hoveredPerson} selected={selectedTieId ?? null} people={byId} />
          </svg>
          <svg className="tails" style={hitStyle} width="1" height="1">
            <HitTails edges={pressed.edges} acts={acts} motion={view.motion} />
          </svg>
          <ChartCards ids={cardsNow} region={cardIds.length > KEPT ? shown.cards : undefined} sexOf={sexOf} anchor={view.anchor} calm={calm} orderedIds={cardIds} layout={layout} turn={view.turn} gradual={arrived === Infinity} motion={view.motion} card={card} />
          {/* Above the cards, or a card's box would take the click meant for a line passing through it. */}
          <svg className="hits" width="1" height="1">
            {/* Nothing is pressed under the loader: what takes the press comes last. */}
            <g className="targets" style={hitStyle}>
              {arrived === Infinity && <HitAreas layout={layout} edges={pressed.edges} unions={pressed.unions} ties={pressed.ties} groupHeads={pressed.groupHeads} acts={acts} motion={view.motion} canEdit={app.canEdit} people={byId} lang={lang} />}
            </g>
            <g className="dots"><FamilyDots motion={compact && !draft && !wave ? view.motion : undefined} wave={wave} unions={shown.unions} dotR={layout.style.dotR} active={active} canEdit={app.canEdit} acts={acts} drop={draft?.targetUnion ?? null} /></g>
            {sel && handlesFor(selEdges, selUnion).map((h) => (
              <circle key={h.key} cx={h.x} cy={h.y} r={7} className="link-handle link-start" data-link-handle={h.key} onPointerDown={(e) => startEndMove(e, h)}><title>{h.title}</title></circle>
            ))}
            {draft && <path d={`M${draft.x1} ${draft.y1}L${draft.x2} ${draft.y2}`} className="link-draft" />}
          </svg>
          <svg className="union-marks" width="1" height="1" aria-hidden="true"><UnionEndMarks unions={shown.unions} scale={layout.style.endMarkScale} canEdit={app.canEdit} acts={acts} /></svg>
          <FloatScope node={selFloat}>
          {app.canEdit && selTie && selectedTie && <TieLinkbar ref={linkbar} tie={selTie} pos={selectedTie} world={world} onRemove={removeSelected} take={!!sel?.opener} />}
          {sel && sel.kind !== 'tie' && <FamilyLineBar selection={selection} world={world} canvas={canvas} />}
          </FloatScope>
        </div>
        </div>
        {rows.length > 0 && <RowYears rows={rows} inset={leftInset} />}
        {draft && <div className="fixed z-50 pointer-events-none float max-w-[280px] px-2 py-1 text-xs" style={{ left: Math.max(8, Math.min(inApp(draft.cx) + 14, appWidth() - 288)), top: Math.min(draft.cy + 14, appHeight() - 48) }}>{t(draft.label)}</div>}
        {clipped && !hintSeen && !panelOpen && !leftInset && <div className="float chart-hint fixed left-1/2 -translate-x-1/2 bottom-[68px] z-10 px-3 py-1.5 text-xs text-ink-soft pointer-events-none whitespace-nowrap">{t('The chart is wider than the screen: drag to move it')}</div>}
        {tip && <div role={tip.tieId ? 'tooltip' : undefined} className="fixed z-50 pointer-events-none float px-2 py-1 text-xs" style={{ left: Math.max(8, Math.min(inApp(tip.x) + 12, appWidth() - 288)), top: Math.max(8, Math.min(tip.y + 12, appHeight() - 120)), maxWidth: 280, overflowWrap: 'anywhere' }}>{tip.text}</div>}
        {/* On the page itself, not in the chart's layer: the legend and the bars, which sit above the chart, stay under it. */}
        <MarkerList panBy={view.panBy} open={markList} onClose={closeMarks} t={t} onPick={(personId, kind) => {
          closeMarks({ picked: true })
          requestCardTab({ personId, tab: 'genogram', markerKind: kind })
          app.focus(personId)
        }} />
        <CanvasMenu menu={menu} onClose={() => setMenu(null)} add={(type, id) => acts.current.add(type, id)} onShowEveryone={view.refit} />
      </div>
    )
  },
))
