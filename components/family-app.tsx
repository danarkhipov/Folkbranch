'use client'
// The app itself: it asks for the family, holds what is chosen and open, and puts the parts together. Each concern has a
// hook of its own (use-panels, use-map-view, use-chart-options, use-notices and the rest); the screen is app-frame and
// app-windows.
import { startTransition, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { preload } from 'react-dom'
import { may } from '@/lib/access/policy'
import { AppProvider, Presence, api, useProposals, useTr } from '@/lib/client'
import type { BrowserDemoAssistant } from '@/lib/browser-demo/chat-transport'
import type { DateFormat, DateStyle } from '@/lib/dates-format'
import { startOrderWorker } from '@/lib/graph/order-ahead'
import { useTable } from '@/lib/i18n-load'
import { translate } from '@/lib/i18n'
import { qk } from '@/lib/query-keys'
import { selectPerson } from '@/lib/selection'
import type { SignInMethods } from '@/lib/sign-in-methods'
import { statsSeen } from '@/lib/stats-seen'
import { useGraphWithPending } from '@/lib/sync/react'
import type { AssistantState, Graph, Lang, Me } from '@/lib/types'
import { useLive } from '@/lib/use-live'
import { AppFrame } from './app-frame'
import { AppWindows, AssistantHost } from './app-windows'
import { useChartScope } from './chart-scope'
import { sheetProps, useChartStyle, type useChartLook } from './chart-style'
import { focusPerson } from './focus-person'
import type { CanvasHandle } from './graph-canvas'
import { useAssistantDock } from './panel-size'
import { LoaderScreen } from './ui/loader'
import { progress, progressNames, STEP } from './ui/loader-progress'
import { lookupsOf, useAppContext, useViewOfFamily, type Lookups } from './use-app-context'
import { useLoading, useRevealWhenHere, useWarmAhead } from './use-app-loading'
import { useAppViewport } from './use-app-viewport'
import { useAssistantSwitch } from './use-assistant-switch'
import { useBarRoom } from './use-bar-room'
import { useBarsHidden } from './use-bars'
import { useChartDeletes } from './use-chart-deletes'
import { useChartKeys } from './use-chart-keys'
import { useChartOptions } from './use-chart-options'
import { useDocumentSettings } from './use-document-settings'
import { useFileDrop } from './use-file-drop'
import { useFocusReturn } from './use-focus-return'
import { useLegendRules } from './use-legend-rules'
import { useMapView } from './use-map-view'
import { useNotices } from './use-notices'
import { useOnePanel } from './use-one-panel'
import { useOpening } from './use-opening'
import { usePanels } from './use-panels'
import { useFollowedSelection } from './use-selection'
import { useTour } from './use-tour'

interface Props {
  /** This archive lives in the visitor's browser and has no server event stream. */
  browserDemo?: boolean
  browserAssistant?: BrowserDemoAssistant
  me: Me
  /** The language this person reads the interface in. */
  lang: Lang
  /** The language of the archive's data, which the owner sets. */
  archiveLang: Lang
  /** How dates are shown: the archive's choice, and this person's own when they made one. */
  dateFormats: { archive: DateFormat; mine: DateFormat | null }
  familyName: string
  chartLook?: Parameters<typeof useChartLook>[0]
  providers: SignInMethods
  assistant: AssistantState
  /** This person's own preference: the assistant on their screen (absent: shown). */
  assistantShown?: boolean
}

/** From about this many people the browser spends long stretches drawing the chart and may seem stuck (measured: 10,000 open in seconds, 50,000 freeze for a minute). */
export const HUGE_TREE = 15_000

// Fetch the layout worker alongside the translation table, before useTr suspends hydration.
if (typeof window !== 'undefined' && new URLSearchParams(location.search).get('view') !== 'map') startOrderWorker()

/** The family as the screens read it, with this device's changes still on their way on top (lib/sync). */
function useFamily(browserDemo: boolean) {
  // The authenticated page needs both responses. Let the browser fetch them alongside the scripts.
  if (!browserDemo && typeof window === 'undefined') {
    preload('/api/v1/graph', { as: 'fetch', crossOrigin: 'anonymous' })
    preload('/api/v1/views', { as: 'fetch', crossOrigin: 'anonymous' })
  }
  const { data: serverGraph, dataUpdatedAt } = useQuery({ queryKey: qk.graph, queryFn: () => { progress(STEP.data, 0, 1); return api<Graph>('graph').then((g) => { progress(STEP.data, 1, 1); return g }) } })
  const graph = useGraphWithPending(serverGraph, dataUpdatedAt)
  // Rebuilt when the family changes, not on each click.
  const lookups = useMemo(() => (graph ? lookupsOf(graph) : null), [graph])
  return { graph, lookups }
}

export function FamilyApp({ me, lang, archiveLang, dateFormats, familyName, chartLook: lookAtFirst, providers, assistant, assistantShown: assistantPref = true, browserDemo = false, browserAssistant }: Props) {
  const t = useTr(lang)
  // `t` is a new function at every render; this one answers the same and stays.
  const words = useMemo(() => translate.bind(null, lang), [lang])
  // Data written here keeps the archive's language, so its table is at hand even when it differs from the interface.
  useTable(archiveLang)
  const { graph, lookups } = useFamily(browserDemo)
  const lookupsRef = useRef<Lookups | null>(null)
  lookupsRef.current = lookups
  const ground = sheetProps(useChartStyle(lookAtFirst).sheet)
  const canvas = useRef<CanvasHandle>(null)
  const qc = useQueryClient()
  // Who is selected (lib/selection.ts), for the chart and the bars, which can take a new person a moment after the card does.
  const focusId = useFollowedSelection()
  const loading = useLoading()
  const signedIn = may(me, 'app.use'), edits = may(me, 'person.edit'), runsServer = may(me, 'server.manage')
  // Leave the connections to visible portraits. The live handshake catches changes since the initial GET.
  const present = useLive(focusId, loading.drawn && signedIn && !browserDemo)
  useAppViewport()
  const panels = usePanels({ runsServer, browserDemo })
  const map = useMapView(canvas)
  const options = useChartOptions({ canvas, graph, lang, t })
  const assistantSwitch = useAssistantSwitch({ me, preferred: assistantPref, panels, clearPath: useCallback(() => options.setPath(null), []) }) // eslint-disable-line react-hooks/exhaustive-deps
  const dock = useAssistantDock(assistantSwitch.aiOn && panels.side === 'assistant')
  const dateFormat = dateFormats.mine ?? dateFormats.archive
  const dates = useMemo<DateStyle>(() => ({ format: dateFormat, lang }), [dateFormat, lang])
  useDocumentSettings({ dateFormat, lang, archiveLang, queries: qc })
  const { data: drafts = [] } = useProposals(loading.drawn && may(me, 'draft.review') && !browserDemo)
  const { tour, endTour } = useTour(!runsServer && signedIn)
  // For the daily summary, if the owner agreed to one: the server keeps only the date each of these was last opened.
  useEffect(() => {
    if (browserDemo || !signedIn) return
    if (map.mapOn) statsSeen({ used: 'map' })
    if (panels.win === 'print') statsSeen({ used: 'print' })
  }, [map.mapOn, panels.win, browserDemo, signedIn])
  useFileDrop(may(me, 'tree.import'), (files) => panels.openImport(files))
  useOnePanel({ panels, focusId, mapOn: map.mapOn, mapCard: map.mapCard, vw: dock.vw })

  const { setMapCard } = map
  const focus = useCallback((id: string | null, opts?: { center?: boolean }) => {
    // The card opens from the selection at once. The rest, which has a great deal to redraw for a new person, takes it in a
    // render that can wait; on the map the card's switch goes with the same update.
    selectPerson(id)
    if (new URLSearchParams(location.search).get('view') === 'map') setMapCard(true)
    else startTransition(() => setMapCard(true))
    if (id && opts?.center !== false) requestAnimationFrame(() => canvas.current?.center(id))
  }, [setMapCard])
  useChartKeys(canvas, lookupsRef, options.rootsBelowRef)
  // Whose card was open last: the keyboard goes to them when the card closes and nothing else can take it.
  const [lastFocused, setLastFocused] = useState(focusId)
  if (focusId && focusId !== lastFocused) setLastFocused(focusId)
  useFocusReturn(!!focusId, () => { if (lastFocused) focusPerson(lastFocused) })
  useFocusReturn(!!panels.side)

  const { notify, undoEntry, undoStep } = useNotices({ me, qc, t, edits, lookupsRef })
  const deletes = useChartDeletes({ lookupsRef, graph, t, confirm: panels.confirm, notify, undoEntry, focus, focusId })
  const scope = useChartScope(graph, lookups?.family, focusId, () => requestAnimationFrame(() => requestAnimationFrame(() => canvas.current?.fit())), words)
  const view = useViewOfFamily({ graph, lookups, scope, t })
  const ctx = useAppContext({
    fixed: { me, lang, archiveLang, dates, dateFormats, familyName, assistantShown: assistantSwitch.aiOn, setAssistantShown: assistantSwitch.setAssistantShown, t: words, canEdit: edits, rootsBelow: options.rootsBelow, focus, notify, undoEntry, undoStep },
    graph, lookups, view, panels, flip: options.flipChart, deletes: deletes.commands, showAll: scope.showAll,
  })

  const come = useOpening({ graph: view.view, pins: scope.known ? scope.pins : undefined, rootsBelow: options.rootsBelow, chart: map.active === 'tree' })
  useWarmAhead({ drawn: loading.drawn, opened: loading.opened, mapOn: map.mapOn, aiOn: assistantSwitch.aiOn, edits, browserDemo, signedIn, runsServer, lang, queries: qc })
  useRevealWhenHere({ loading, all: come('all'), mapOn: map.active !== 'tree' })
  // The app runs: half of starting it (the other half is asking for the archive).
  useEffect(() => { progress(STEP.start, 1, 2) }, [])
  const [barsHidden, hideBars] = useBarsHidden(() => panels.setSide(null))
  const { nav, cardWidth } = useBarRoom([ctx, come('bar')])
  const focused = focusId ? lookups?.byId.get(focusId) : undefined
  useLegendRules({ mapOn: map.mapOn, mapCard: map.mapCard, focusId, focused, side: panels.side, cardWidth, focus, closeSide: () => panels.setSide(null) })
  // The chart is handed the same scope object until something it draws changes (it skips renders that are none of its business).
  const chartScope = useMemo(() => scope, [scope.shown, scope.pins, scope.folded, scope.toggleCollapse, scope.pin]) // eslint-disable-line react-hooks/exhaustive-deps
  // The layout of the tree runs as it is drawn, so the mark stays until its first frame is on the screen, not just its data.
  const huge = (graph?.persons.length ?? 0) >= HUGE_TREE
  const opening = <LoaderScreen key="opening" ready={loading.drawn} onLeaving={loading.reveal} first cover label={t('Loading')} steps={progressNames(t)} note={huge ? t('This is a very large tree. Drawing it can take a minute or more: keep the tab open.') : undefined} />
  if (!ctx || !lookups || !come('bar')) return <><div className="canvas" {...ground} />{opening}</>
  const panelOpen = !!focused && !focused.hidden && (!map.mapOn || map.mapCard)

  return (
    <>
      <AppProvider value={ctx} focusId={focusId}>
        <Presence.Provider value={present}>
          <AssistantHost state={assistant} on={assistantSwitch.aiOn} used={assistantSwitch.used} browserDemo={browserDemo} browserAssistant={browserAssistant} panels={panels} dock={dock}
            onPath={options.setPath} onDirection={options.directChart} onBranch={(id, s) => { scope.show({ scope: s, rootId: s === 'all' ? null : id }); focus(id) }} />
          <AppFrame me={me} t={t} familyName={familyName} graph={ctx.graph} browserDemo={browserDemo} canEdit={ctx.canEdit} panels={panels} view={map} options={options} scope={scope}
            dock={dock} aiOn={assistantSwitch.aiOn} onAssistant={assistantSwitch.toggle} come={come} drawn={loading.drawn} chartHere={loading.chartHere} opened={loading.opened} onChartHere={loading.onChartHere}
            ground={ground} chartScope={chartScope} canvas={canvas} focus={focus} panelOpen={panelOpen} present={present} navRef={nav} barsHidden={barsHidden} hideBars={hideBars}
            draftOps={drafts.reduce((n, d) => n + d.ops.length, 0)} tour={tour}>
            <AppWindows panels={panels} mapOn={map.mapOn} mapCard={map.mapCard} setMapCard={map.setMapCard} focus={focus} onDelete={deletes.commands.deletePerson} showMap={map.showMap}
              canvas={canvas} scope={scope} graph={ctx.graph} family={lookups.family} focusId={focusId} familyName={familyName} providers={providers} browserDemo={browserDemo} tour={tour} endTour={endTour} t={t} />
          </AppFrame>
        </Presence.Provider>
      </AppProvider>
      {opening}
    </>
  )
}
