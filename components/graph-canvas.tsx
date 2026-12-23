'use client'
import { FloatScope, useFloat } from '@/components/ui/float'
import { Button } from '@/components/ui/button'
import { useChangedCards } from './chart-changes'
import { appHeight, appLeft, appRight, appWidth, inApp } from '@/lib/app-box'
import { useCallback, useEffect, forwardRef, memo, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Baby, FileUp, FlipVertical2, UserPlus, UserRound, Users, Heart } from 'lucide-react'
import { cardBox, chartLayout, CARD_W } from '@/lib/graph/layout'
import { sheetProps, useChartStyle } from './chart-style'
import { frameProps } from './chart-frame'
import { avatarUrl, useApp } from '@/lib/client'
import { chartFaces } from '@/lib/chart-faces'
import { yourTerm } from '@/lib/kinship'
import { cn } from '@/lib/utils'
import { personName, unionEnd } from '@/lib/types'
import { useChartLight } from './chart-light'
import { useCardMove } from './chart-move'
import type { ChartScope } from './chart-scope'
import { useLinkDrawing } from './chart-links'
import { useLineSelection } from './chart-selection'
import { ChartCards, IN_FULL } from './chart-cards'
import { useChartView } from './chart-view'
import { ChartPaper } from './chart-paper'
import { useArrival } from './use-opening'
import { TieAddButton, TieLinkbar } from './tie-linkbar'
import { useChartFocusDom } from '@/lib/chart-focus'
import { type ChartActions, Lines, PersonCard, HitAreas, HitTails, FamilyDots, UnionEndMarks, TieLines, pairKey, tieTitle } from './graph-parts'
import { Select } from '@/components/ui/select'
import { setVisibleTieLegend, useChartLayers } from '@/lib/chart-layers'
import { chartMarks } from '@/lib/genogram'
import { formatDate } from '@/lib/dates-format'
import { tieKinds, tieYears } from '@/lib/genogram-ties'
import { layoutTies, tieLegendOf, type TiePos } from '@/lib/graph/ties'
import { useMarkerKinds } from './use-marker-kinds'
import { useTieWords } from './tie-controls'
import { MarkerList } from './marker-list'
import { useMarkerList } from './use-marker-list'
import { requestCardTab } from '@/lib/card-tab'
import { Menu, MenuContent, MenuItem, MenuLabel, MenuSeparator, MenuTrigger } from '@/components/ui/menu'
import { ActionIcon } from '@/components/ui/action-button'
import { useEscape } from '@/components/hooks/use-escape'
const CHART_TIE_KINDS = new Map(tieKinds([]).map((k) => [k.id, k]))

/** From this many people on, the chart is not kept as one layer (globals.css, .world.large). */
const LARGE = 250

/**
 * The bar of a family line stands over the line; by an edge of the screen it moves in, and at the top it goes under the
 * line. It is inside the scaled chart, so a move of the screen's pixels is divided by the scale.
 */
function keepOnScreen(bar: HTMLElement) {
  bar.style.removeProperty('--dx')
  bar.style.removeProperty('--dy')
  const r = bar.getBoundingClientRect()
  const k = Number(bar.style.getPropertyValue('--k')) || 1
  const left = appLeft() + 8, right = appRight() - 8
  // The line has been panned away: its bar goes with it, not stays at the edge.
  if (r.right < left || r.left > right || r.bottom + r.height + 16 < 0 || r.top > appHeight()) return
  const dx = r.left < left ? left - r.left : r.right > right ? right - r.right : 0
  const dy = r.top < 8 ? Math.max(8 - r.top, r.height + 16) : r.bottom > appHeight() - 8 ? appHeight() - 8 - r.bottom : 0
  if (dx) bar.style.setProperty('--dx', `${dx / k}px`)
  if (dy) bar.style.setProperty('--dy', `${dy / k}px`)
}

export interface CanvasHandle {
  fit: () => void
  zoomBy: (k: number) => void
  center: (id: string) => void
  anchorForEdit: (id: string) => () => void
}

/** How many faces of those not on the page yet come ahead (see below). */
const AHEAD = 2000

export const GraphCanvas = memo(forwardRef<CanvasHandle, { pathIds: string[] | null; groupIds: Set<string> | null; panelOpen: boolean; leftInset?: number; scope: ChartScope; /** The app is opening: people come a few at a time, under the loader. */ opening?: boolean; onOpened?: () => void; /** The app has opened and the chart stands: the rest of the family may be drawn around the window. */ calm?: boolean }>(
  function GraphCanvas({ pathIds, groupIds, panelOpen, leftInset = 0, scope, opening = false, onOpened, calm = true }, ref) {
    const app = useApp()
    const { graph, family, focusId, me, lang, t, byId } = app
    const drawn = scope.shown ?? graph
    const chartStyle = useChartStyle()
    const layout = useMemo(() => chartLayout(drawn, app.rootsBelow, scope.pins, chartStyle), [drawn, app.rootsBelow, scope.pins, chartStyle])
    // Genogram markers and the parts of a card this viewer chose to show: a choice of this device (lib/chart-layers.ts).
    const layers = useChartLayers()
    const tiesOn = layers.ties && layers.markers
    // Scope and folding only affect layout. The server-supplied graph still knows who is at the other end of a stub.
    const tiePositions = useMemo(() => layoutTies(layout, tiesOn ? (graph.ties ?? []).filter((tie) => CHART_TIE_KINDS.has(tie.kind)) : [], CHART_TIE_KINDS, { knownPeople: byId }), [layout, graph.ties, byId, tiesOn])
    const view = useChartView(layout, scope.pins, panelOpen, leftInset, focusId, tiePositions, () => app.notify(t('The chart is too large to fit even at the smallest zoom')))
    const { byId: kindById } = useMarkerKinds()
    const tieWords = useTieWords()
    const marks = useMemo(() => chartMarks(drawn.persons, kindById, layers), [drawn, kindById, layers])
    const { canvas, world, clipped, shown, center, repaper } = view
    // Another pattern is drawn where the chart stands; a zoom only moves it.
    const pattern = layout.style.sheet?.pattern ?? 'dots'
    useLayoutEffect(repaper, [pattern]) // eslint-disable-line react-hooks/exhaustive-deps
    // Nothing is pressed while the chart moves, so what takes the press is drawn anew only when it stands.
    const [pressed, setPressed] = useState(shown)
    if (pressed !== shown && (!shown.settling || pressed.layout !== layout)) setPressed(shown)
    // Keep keyboard order stable across pans. Hover and selection reuse the current window.
    const order = useMemo(() => new Map(graph.persons.map((p, i) => [p.id, i])), [graph.persons])
    const cardIds = useMemo(() => [...layout.cards.keys()].sort((a, b) => order.get(a)! - order.get(b)!), [layout, order])
    // The app opens with the whole family on the page, so that no line is seen before its people. Of a large one only those in the
    // window come under the loader; the rest have their places kept (ChartCards' seats) until they are drawn, once it has gone.
    const firstIds = useMemo(() => (opening && cardIds.length > IN_FULL ? cardIds.filter((id) => view.motion.inWindow(cardBox(layout.cards.get(id)!))) : cardIds), [opening, cardIds, layout, view.motion, view.turn])  // eslint-disable-line react-hooks/exhaustive-deps -- the window is another after a jump
    const arrived = useArrival(firstIds.length, opening, onOpened)
    const cardsNow = useMemo(() => (arrived === Infinity ? cardIds : firstIds.slice(0, arrived)), [cardIds, firstIds, arrived])
    const sexOf = useCallback((id: string) => byId.get(id)?.sex ?? 'U', [byId])
    // Prepare the entire chart during opening. Later edits only need the nearby spare queue.
    useEffect(() => {
      if (!layers.photos) return
      const { x, y } = view.motion.middle()
      const ahead = cardIds.flatMap((id) => {
        const p = byId.get(id), c = layout.cards.get(id), src = p?.avatarMediaId ? avatarUrl(p) : ''
        return p && c && src.startsWith('/api/') ? [{ id, url: src + (p.living ? '' : '&tone=past'), x: c.x, y: c.y + 34, far: Math.hypot(c.x - x, c.y - y) }] : []
      })
      ahead.sort((a, b) => a.far - b.far)
      chartFaces().expect(opening ? ahead : ahead.slice(0, AHEAD), opening)
    }, [cardIds, layout, byId, layers.photos, view.motion, opening])
    const light = useChartLight(layout, pathIds, groupIds, view.isFar)
    const { kin, near: hoverKin, wave, fromMe, active: lit, hotPairs, lightMode, childNote, hoverSoon, setHoverFamily } = light
    // While a move takes the view to a person, much of a large chart is still on the page; the glow of their family waits for the
    // move's end, when only the cards in view are left to restyle (a class on the chart restyles every card in it).
    const active = shown.settling && shown.cards.size >= 120 ? null : lit
    const [hoveredPerson, setHoveredPerson] = useState<string | null>(null)
    const hoverOut = useRef<ReturnType<typeof setTimeout>>(undefined)
    useEffect(() => () => clearTimeout(hoverOut.current), [])
    useChartFocusDom(world)
    const [hoveredTie, setHoveredTie] = useState<TiePos | null>(null)
    const { draft, startLink, startFromPerson, startEndMove, handlesFor } = useLinkDrawing(layout, view.toChart, () => light.setHoverId(null), view.anchorForEdit)
    const [menu, setMenu] = useState<{ x: number; y: number; id?: string; at?: { x: number; rank: number } } | null>(null)
    useEffect(() => {
      if (!menu) return
      const close = () => setMenu(null)
      window.addEventListener('wheel', close, { passive: true })
      window.addEventListener('resize', close)
      return () => { window.removeEventListener('wheel', close); window.removeEventListener('resize', close) }
    }, [menu])
    useEscape(() => setMenu(null), { enabled: !!menu })
    const [tip, setTip] = useState<{ x: number; y: number; text: string; tieId?: string; pinned?: boolean } | null>(null)
    // A card's markers in words, grown out of its badge (components/marker-list.tsx); when it is open is decided by
    // one small state machine (lib/marker-hover.ts).
    const { markList, openMarks, leavePill, leaveMarks, closeMarks } = useMarkerList(graph)
    // A relationship's tip kept open by a tap goes with the next tap elsewhere, or Escape.
    const pinned = tip?.pinned
    // The words were taken when the badge was tapped: a change to the family (a marker removed, made private) closes them.
    useEffect(() => { setTip((now) => (now?.tieId ? null : now)) }, [graph])
    useFloat(!!pinned, () => setTip(null), { inside: (target) => !!target.closest('.tie-hit') })
    useEscape(() => setTip(null), { enabled: !!pinned })
    const barPress = useRef(0)
    const { sel, setSel, selIds, selEdges, selUnion, selTie, tiePair, hoverIds, setHoverIds, pick, removeSelected, patchSelected, linkbar } = useLineSelection(layout, () => setTip(null), view.anchorForEdit)
    const selectedTieId = sel?.kind === 'tie' ? sel.ids[0] : null
    // Opening a person's card puts the line's bar away: it belongs to the chart, the card is the thing being looked at now.
    useEffect(() => { if (app.focusId) setSel(null) }, [app.focusId, setSel])
    // The chosen line and its bar stay only while the press is on them, on a line or an end's handle, or in a list they
    // opened; another floating thing puts them away (lib/floats.ts).
    const selFloat = useFloat(!!sel, () => setSel(null), { underWindow: true, inside: (target) => !!target.closest('.tie-bar, .linkbar, .line-hit, .link-handle') })
    // The bar over a family line keeps one size on the screen: the chart's scale is not inherited (a pan would restyle
    // every card), so the bar is handed it as the chart moves.
    useEffect(() => {
      const bar = linkbar.current, w = world.current
      if (!sel || sel.kind === 'tie' || !bar || !w) return
      const set = () => {
        bar.style.setProperty('--k', canvas.current?.style.getPropertyValue('--k') || '1')
        keepOnScreen(bar)
      }
      set()
      const mo = new MutationObserver(set)
      mo.observe(w, { attributes: true, attributeFilter: ['style'] })
      w.addEventListener('transitionend', set)
      addEventListener('resize', set)
      return () => { mo.disconnect(); w.removeEventListener('transitionend', set); removeEventListener('resize', set) }
    }, [sel, linkbar, world, canvas])
    const visibleTies = shown.ties
    const selectedTie = selectedTieId ? visibleTies.find((pos) => pos.id === selectedTieId && !pos.stub) : undefined
    const litTie = hoveredTie && visibleTies.includes(hoveredTie) ? hoveredTie.tie : null
    const { litPairs, litEnds } = useMemo(() => {
      const pairs = new Set(hotPairs), ends = new Set<string>()
      for (const { tie } of visibleTies) {
        if (tie === litTie || tie.aId === hoveredPerson || tie.bId === hoveredPerson) {
          pairs.add(pairKey(tie.aId, tie.bId)); ends.add(tie.aId); ends.add(tie.bId)
        }
      }
      return { litPairs: pairs, litEnds: ends }
    }, [hotPairs, litTie, visibleTies, hoveredPerson])
    useEffect(() => {
      if (selectedTieId && (!selectedTie || !app.canEdit)) setSel(null)
      if (hoveredTie && !visibleTies.includes(hoveredTie)) setHoveredTie(null)
    }, [app.canEdit, selectedTieId, selectedTie, setSel, hoveredTie, visibleTies])
    useEffect(() => { setVisibleTieLegend(tieLegendOf(visibleTies)) }, [visibleTies])
    useEffect(() => () => setVisibleTieLegend(), [])
    useEffect(() => {
      if (tip?.tieId && !visibleTies.some((pos) => pos.id === tip.tieId)) setTip(null)
    }, [tip?.tieId, visibleTies])
    const parentKinds = new Set(selEdges.flatMap((e) => e.links.map((l) => l.kind)))
    const parentKind = parentKinds.size === 1 ? parentKinds.values().next().value ?? '' : ''

    const { moving, startMove } = useCardMove(layout, scope, view.zoom, view.panBy)
    const changed = useChangedCards(graph)

    // Said once for a few seconds: it covers people's names, and after that everyone knows.
    const [hintSeen, setHintSeen] = useState(false)
    useEffect(() => { if (!clipped) return; const timer = setTimeout(() => setHintSeen(true), 6000); return () => clearTimeout(timer) }, [clipped])
    useImperativeHandle(ref, () => ({ fit: view.refit, center, zoomBy: view.zoomBy, anchorForEdit: view.anchorForEdit }))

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
        if (type === 'parent' && (family.parents.get(id) ?? []).length >= 2) return app.notify(t('This person already has two parents'))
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
      openMarks(pill, lines, mode, personId, name, focusRow, pointerType) {
        openMarks(pill, lines, mode, personId, name, focusRow, pointerType)
        setTip((now) => (now?.tieId && now.pinned ? null : now))
      },
      leavePill,
      leaveMarks,
      pick,
      startDot(e, u) { startLink(e, { parents: [u.union.aId, u.union.bId] }, u.x, u.y, () => app.quickAdd('child', u.union.aId, u.union.bId)) },
      addChild(u) { app.quickAdd('child', u.union.aId, u.union.bId) },
    }

    return (
      <div ref={canvas} className="canvas" {...sheetProps(layout.style.sheet)} onPointerDownCapture={(e) => { if ((e.target as Element).closest?.('.linkbar, .tie-bar')) barPress.current = Date.now(); }} onContextMenu={(e) => {
        const card = (e.target as HTMLElement).closest?.('.pcard') as HTMLElement | null
        const id = card?.dataset.person
        const pointer = (e.nativeEvent as PointerEvent).pointerType
        if (card && (pointer === 'touch' || pointer === 'pen')) { e.preventDefault(); return }
        if (!id && e.target !== canvas.current && e.target !== world.current) return
        if (id && byId.get(id)?.hidden) return
        e.preventDefault(); setTip(null)
        // Where a person added from this menu should stand: the chart's x, and the generation row nearest to the press.
        const point = view.toChart(e.clientX, e.clientY)
        const tops = [...new Set([...layout.cards.values()].map((c) => c.y))].sort((a, b) => a - b)
        const nearest = tops.length ? tops.reduce((best, y, i) => (Math.abs(y + 40 - point.y) < Math.abs(tops[best] + 40 - point.y) ? i : best), 0) : 0
        const rank = app.rootsBelow ? tops.length - 1 - nearest : nearest
        setMenu({ x: Math.min(inApp(e.clientX), appWidth() - 250), y: Math.min(e.clientY, appHeight() - (id ? 320 : 260)), id, at: id ? undefined : { x: point.x, rank } })
      }} onClick={(e) => {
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
            <Lines families={shown.families} unions={shown.unions} active={active} hotPairs={hotPairs} lightMode={lightMode} selIds={selIds} hoverIds={hoverIds} wave={wave} chart={layout.style} />
            <TieLines ties={visibleTies} hotPairs={litPairs} hoverId={hoveredPerson} selected={selectedTieId ?? null} people={byId} />
            <HitTails edges={pressed.edges} acts={acts} />
          </svg>
          <ChartCards ids={cardsNow} sexOf={sexOf} anchor={view.anchor} calm={calm} order={order} layout={layout} turn={view.turn} gradual={arrived === Infinity} motion={view.motion} card={(id, look) => {
            const p = byId.get(id)
            const c = layout.cards.get(id)
            if (!p || !c) return null
            const k = kin?.get(p.id)
            const tieEnd = litEnds.has(p.id)
            const isActive = active?.has(p.id) || tieEnd
            const mine = fromMe?.get(p.id)
            const near = hoverKin?.get(p.id)
            const label = k && !pathIds ? k.label + (focusId && family.children.get(focusId)?.includes(p.id) ? childNote(focusId, p.id) : '') : near
            return (
              <PersonCard
                key={p.id}
                p={p}
                left={c.x - CARD_W / 2 + (moving?.id === p.id ? moving.dx : 0)}
                top={c.y}
                wait={wave?.arrival.get(p.id)}
                selected={p.id === focusId}
                className={cn('pcard', `sex-${p.sex}`, !p.living && 'dead', p.certainty === 'assumed' && 'assumed', p.hidden && 'hidden-p', p.id === focusId && 'focus', p.id === me.personId && 'isme', (active || litTie) && !isActive && 'dim', tieEnd && 'tie-end-lit', draft?.target === p.id && 'drop-target', moving?.id === p.id && 'moving', changed.has(p.id) && 'just-changed')}
                folded={scope.folded.get(p.id)}
                label={label}
                mine={!label && mine ? yourTerm(mine.label, p.sex, lang) : undefined}
                canEdit={app.canEdit}
                rootsBelow={app.rootsBelow}
                lang={lang}
                dates={app.dates}
                acts={acts}
                marks={marks.get(p.id)}
                detail={look.detail}
                lbl={look.lbl}
                mk={look.mk}
                face={look.face}
                photo={layers.photos}
                faces={layout.style.faces}
              />
            )
          }} />
          {/* Above the cards, or a card's box would take the click meant for a line passing through it. */}
          <svg className="hits" width="1" height="1">
            {/* Nothing is pressed under the loader: what takes the press comes last. */}
            {arrived === Infinity && <HitAreas layout={layout} edges={pressed.edges} unions={pressed.unions} ties={pressed.ties} groupHeads={pressed.groupHeads} acts={acts} canEdit={app.canEdit} people={byId} lang={lang} />}
            <g className="dots"><FamilyDots wave={wave} unions={shown.unions} dotR={layout.style.dotR} active={active} canEdit={app.canEdit} acts={acts} drop={draft?.targetUnion ?? null} /></g>
            {sel && handlesFor(selEdges, selUnion).map((h) => (
              <circle key={h.key} cx={h.x} cy={h.y} r={7} className="link-handle link-start" data-link-handle={h.key} onPointerDown={(e) => startEndMove(e, h)}><title>{h.title}</title></circle>
            ))}
            {draft && <path d={`M${draft.x1} ${draft.y1}L${draft.x2} ${draft.y2}`} className="link-draft" />}
          </svg>
          <svg className="union-marks" width="1" height="1" aria-hidden="true"><UnionEndMarks unions={shown.unions} scale={layout.style.endMarkScale} canEdit={app.canEdit} acts={acts} /></svg>
          <FloatScope node={selFloat}>
          {app.canEdit && selTie && selectedTie && <TieLinkbar ref={linkbar} tie={selTie} pos={selectedTie} world={world} onRemove={removeSelected} />}
          {sel && (selEdges.length > 0 || selUnion) && (
            <div ref={linkbar} className="float linkbar" style={{ left: sel.ax, top: sel.ay }} onPointerDown={(e) => e.stopPropagation()} onMouseDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()}>
              {selEdges.length > 0 && (
                <>
                  <Select size="quiet" aria-label={t('Relationship')} value={parentKind} onChange={(kind) => patchSelected({ kind })} options={[...(!parentKind ? [{ value: '', label: t('Relationship'), disabled: true }] : []), { value: 'birth', label: t('birth_masculine') }, { value: 'adopted', label: t('adopted_masculine') }, { value: 'foster', label: t('foster') }, { value: 'step', label: t('step') }]} />
                  {selEdges.length > 1 && <span className="linkbar-count">{t('Selected')}: {selEdges.length}</span>}
                </>
              )}
              {selUnion && (
                <>
                  <Select size="quiet" aria-label={t('Relationship')} value={selUnion.union.kind} onChange={(kind) => patchSelected({ kind })} options={[{ value: 'marriage', label: t('marriage') }, { value: 'civil', label: t('civil union') }]} />
                  <Select size="quiet" aria-label={t('Union status')} value={unionEnd(selUnion.union)} onChange={(endKind) => patchSelected(endKind ? { endKind, ...(selUnion.union.endDate ? {} : { endDate: '?' }) } : { endKind: '', endDate: '' })} options={[{ value: '', label: t('No end') }, { value: 'separated', label: t('separated') }, { value: 'divorced', label: t('divorced') }, { value: 'widowed', label: t('widowed') }]} />
                </>
              )}
              {tiePair && layers.markers && layers.ties && <TieAddButton a={tiePair[0]} b={tiePair[1]} />}
              {/* eslint-disable-next-line no-restricted-syntax -- chart-internal (docs/UI-KIT.md 2.4): the kit's IconButton here moved the view on a relationship edit (tests/ui/gaps.mjs); the icon is the registry's */}
              <Button variant="bare" className="linkbar-del" title={t('Remove relation (Delete)')} aria-label={t('Remove relation')} onClick={removeSelected}><ActionIcon action="delete" size={14} /></Button>
            </div>
          )}
          </FloatScope>
        </div>
        </div>
        {draft && <div className="fixed z-50 pointer-events-none float max-w-[280px] px-2 py-1 text-xs" style={{ left: Math.max(8, Math.min(inApp(draft.cx) + 14, appWidth() - 288)), top: Math.min(draft.cy + 14, appHeight() - 48) }}>{t(draft.label)}</div>}
        {clipped && !hintSeen && !panelOpen && !leftInset && <div className="float chart-hint fixed left-1/2 -translate-x-1/2 bottom-[68px] z-10 px-3 py-1.5 text-xs text-ink-soft pointer-events-none whitespace-nowrap">{t('The chart is wider than the screen: drag to move it')}</div>}
        {tip && <div role={tip.tieId ? 'tooltip' : undefined} className="fixed z-50 pointer-events-none float px-2 py-1 text-xs" style={{ left: Math.max(8, Math.min(inApp(tip.x) + 12, appWidth() - 288)), top: Math.max(8, Math.min(tip.y + 12, appHeight() - 120)), maxWidth: 280, overflowWrap: 'anywhere' }}>{tip.text}</div>}
        {/* On the page itself, not in the chart's layer: the legend and the bars, which sit above the chart, stay under it. */}
        <MarkerList panBy={view.panBy} open={markList} onClose={closeMarks} t={t} onPick={(personId, kind) => {
          closeMarks({ picked: true })
          requestCardTab({ personId, tab: 'genogram', markerKind: kind })
          app.focus(personId)
        }} />
        {/* A right click or a long press on the chart: the kit's Menu, anchored at the point (non-modal, so the chart keeps its wheel and drag). */}
        <Menu open={!!menu} onOpenChange={(o) => { if (!o) setMenu(null) }} modal={false}>
          <MenuTrigger asChild><span aria-hidden className="pointer-events-none fixed size-0" style={{ left: menu?.x ?? 0, top: menu?.y ?? 0 }} /></MenuTrigger>
          <MenuContent data-canvas-menu align="start" side="bottom" sideOffset={0} className="z-[60] min-w-56" onContextMenu={(e) => e.preventDefault()}>
            {menu?.id ? (
              <>
                <MenuLabel className="max-w-64 break-anywhere font-normal">{personName(byId.get(menu.id)!) || t('Untitled')}</MenuLabel>
                <MenuItem icon={UserRound} onSelect={() => { const id = menu.id!; setMenu(null); app.focus(id, { center: true }) }}>{t('Open the card')}</MenuItem>
                {app.canEdit && (
                  <>
                    <MenuItem icon={Users} onSelect={() => { const id = menu.id!; setMenu(null); acts.current.add('parent', id) }}>{t('Add parent')}</MenuItem>
                    <MenuItem icon={Heart} onSelect={() => { const id = menu.id!; setMenu(null); acts.current.add('spouse', id) }}>{t('Add spouse')}</MenuItem>
                    <MenuItem icon={Baby} onSelect={() => { const id = menu.id!; setMenu(null); acts.current.add('child', id) }}>{t('Add child')}</MenuItem>
                    <MenuSeparator />
                    <MenuItem action="delete" onSelect={() => { const id = menu.id!; setMenu(null); app.commands.deletePerson(id) }}>{t('Delete person')}</MenuItem>
                  </>
                )}
              </>
            ) : menu && (
              <>
                {app.canEdit && <MenuItem icon={UserPlus} data-warm="add" onSelect={() => { const at = menu.at; setMenu(null); app.commands.addPerson(at) }}>{t('Add a person with no relation')}</MenuItem>}
                {app.canEdit && <MenuItem icon={FileUp} data-warm="import" onSelect={() => { setMenu(null); app.commands.importFile() }}>{t('Add people from a file')}</MenuItem>}
                <MenuItem action="search" data-warm="search" onSelect={() => { setMenu(null); app.commands.search() }}>{t('Find a person')}</MenuItem>
                <MenuItem action="fit" onSelect={() => { setMenu(null); view.refit() }}>{t('Show everyone')}</MenuItem>
                <MenuItem icon={FlipVertical2} onSelect={() => { setMenu(null); app.commands.flip() }}>{t('Flip the chart')}</MenuItem>
                {me.role === 'owner' && graph.persons.length > 0 && (
                  <>
                    <MenuSeparator />
                    <MenuItem action="delete" onSelect={() => { setMenu(null); app.commands.clearAll() }}>{t('Delete the whole chart')}</MenuItem>
                  </>
                )}
              </>
            )}
          </MenuContent>
        </Menu>
      </div>
    )
  },
))
