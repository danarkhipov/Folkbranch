'use client'
import { CHART_LOOK, NEW_PRINT, STATS_CONSENT } from '@/lib/release-flags'
import { preload } from 'react-dom'
import { setPageLang, collator } from '@/lib/languages'
import { translate } from '@/lib/i18n'
import { takeBack, undoStep, UndoKeys, type UndoEnv } from './undo-keys'
import { recordView } from '@/lib/view-undo'
import { SaveTrouble } from './save-trouble'
import type { SignInMethods } from '@/lib/sign-in-methods'
import { lazyPart } from './lazy'
import { FRAMES } from './window-frames'
import { startTransition, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { FileUp, UserPlus, type LucideIcon } from 'lucide-react'
import { App, Presence, api, apiMade, useProposals, useTr, useWrite, type AppCtx, type QuickType } from '@/lib/client'
import { Family } from '@/lib/kinship'
import type { DateFormat, DateStyle } from '@/lib/dates-format'
import { personName, shownTags, type Graph, type Lang, type Me, type Person } from '@/lib/types'
import { GraphCanvas, type CanvasHandle } from './graph-canvas'
import { GenogramLegend } from './genogram-chart'
import { setLegendOpen, useLegendOpen } from '@/lib/legend-open'
import { ViewMenu } from './chart-view-menu'
import { ConnectionNotice, MainBar, AssistantEntry, BottomRow, PendingWrites, ViewBar, ViewTools, type Side } from './chart-bars'
import { useChartScope } from './chart-scope'
import { sheetProps, useChartStyle, type useChartLook } from './chart-style'
import { LookHost } from './look-host'
import { loadMap } from './load-map'
import { loadViewer } from './load-viewer'
import { CardHost } from './card-host'
import { spareLine, waitForWindow, startWarm, warmData, type WindowData } from './warm-windows'
import { SettingsDialog } from './settings/settings-host'
import { selectPerson } from '@/lib/selection'
import type { GuideSection } from './feature-guide'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/alert-dialog'
import { TieEditorHost, LinkPanelHost } from './relationship-hosts'
import type { SearchHit } from './person-pickers'
import type { AssistantState } from '@/lib/types'
import { useLive } from '@/lib/use-live'
import { useTable } from '@/lib/i18n-load'
import { useAssistantDock } from './panel-size'
import { useAppViewport } from './use-app-viewport'
import { useExclusivePanel } from '@/lib/panel-surface'
import { useOnePanel } from './use-one-panel'
import { DOCK_GAP, SHELL_ID, appAtLeast } from '@/lib/app-box'
import { sideRoom, useBarRoom, useLegendRoom } from './use-bar-room'
import { LoaderScreen } from './ui/loader'
import { handsOff } from '@/lib/hands-off'
import { Waiting } from './ui/window-skeleton'
import { useOpening } from './use-opening'
import { readyToReveal, revealChart } from './chart-reveal'
import { progress, progressNames, STEP } from './ui/loader-progress'
import { startOrderWorker } from '@/lib/graph/order-ahead'
import { showToast, hideToast, type ToastAction, type ToastVariant } from '@/components/ui/toast'
import { startSync, sync } from '@/lib/sync'
import { UpdateBanner } from './update-banner'
import { useGraphWithPending } from '@/lib/sync/react'
import { statsSeen } from '@/lib/stats-seen'
import type { BrowserDemoAssistant } from '@/lib/browser-demo/chat-transport'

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

// Its libraries are heavy and most visits never open it.
import { useChartKeys } from './use-chart-keys'
import { useFileDrop } from './use-file-drop'
import { useFocusReturn } from './use-focus-return'
import { qk } from '@/lib/query-keys'
const ownerSetup: WindowData[] = [
  { queryKey: qk.setup, queryFn: () => api('setup/status') },
  ...(STATS_CONSENT ? [{ queryKey: qk.stats, queryFn: () => api('stats'), staleTime: 60_000 }] : []),
]
const AssistantPanel = lazyPart(() => import('./assistant-panel').then((m) => m.default), { rank: 10, name: 'assistant', frame: FRAMES.assistant })
const AssistantSetup = lazyPart(() => import('./assistant-setup').then((m) => m.default), { rank: 11, name: 'assistant', frame: FRAMES.assistant })
// Opened now and then, and they bring the photo viewer, the importers and the settings along. `rank` is the order in which
// they are fetched ahead, by how often they are pressed: card 1, its pages 2, search 3, settings 4, adding 5, print 6,
// history 7, review 8, map 9, assistant 10, then the rest (components/warm-windows.ts).
const PhotoDialog = lazyPart(loadViewer, { rank: 12, name: 'photo', frame: FRAMES.photo })
const QuickAdd = lazyPart(() => import('./quick-add').then((m) => m.QuickAdd), { rank: 5, name: 'add', frame: FRAMES.quickAdd })
const SearchDialog = lazyPart(() => import('./person-pickers').then((m) => m.SearchDialog), { rank: 3, name: 'search', frame: FRAMES.search })
const FamilyOverview = lazyPart(() => import('./family-overview').then((m) => m.FamilyOverview), { rank: 13, name: 'overview', frame: FRAMES.overview })
const ImportDialog = lazyPart(() => import('./import-dialog').then((m) => m.ImportDialog), { rank: 14, name: 'import', frame: FRAMES.importFile })
const HistoryPanel = lazyPart(() => import('./side-panels').then((m) => m.HistoryPanel), { rank: 7, name: 'history', frame: FRAMES.history })
const ReviewPanel = lazyPart(() => import('./review-panel').then((m) => m.ReviewPanel), { rank: 8, name: 'review', frame: FRAMES.review })
const PrintDialog = lazyPart(() => (NEW_PRINT ? import('./print-dialog') : import('./print-classic')).then((m) => m.PrintDialog), { rank: 6, name: 'print', frame: FRAMES.print })
const MapView = lazyPart(() => loadMap().then((m) => m.default), { rank: 9, name: 'map', frame: FRAMES.map })

// The same mark spans both waits, for the map's code and for its first fitted view.
function MapScreen({ opened, ...props }: Omit<React.ComponentProps<typeof MapView>, 'onShown'> & { opened: boolean }) {
  const [shown, setShown] = useState(false)
  const onShown = useCallback(() => setShown(true), [])
  return <>
    <MapView {...props} onShown={onShown} />
    {opened && !shown && <div className="map-wait fixed inset-0 grid place-items-center pointer-events-none"><Waiting /></div>}
  </>
}

const FeatureTour = lazyPart(() => import('./feature-tour').then((m) => m.FeatureTour), { rank: 21, frame: 'none' })
const TextDialog = lazyPart(() => import('./text-dialog').then((m) => m.TextDialog), { rank: 15, name: 'text', frame: FRAMES.text })

/** Below this, the chat and the card do not fit side by side. */
const NARROW = 1000
/** How long the loader waits at most for the faces in sight once the chart is drawn: the chart grows with them (chart-reveal.ts); past this, over their silhouettes. */
const FACES_MS = 8000

// Fetch the layout worker alongside the translation table, before useTr suspends hydration.
if (typeof window !== 'undefined' && new URLSearchParams(location.search).get('view') !== 'map') startOrderWorker()

export function FamilyApp({ me, lang, archiveLang, dateFormats, familyName, chartLook: lookAtFirst, providers, assistant, assistantShown: assistantPref = true, browserDemo = false, browserAssistant }: Props) {
  // The authenticated page needs both responses. Let the browser fetch them alongside the scripts.
  if (!browserDemo && typeof window === 'undefined') {
    preload('/api/v1/graph', { as: 'fetch', crossOrigin: 'anonymous' })
    preload('/api/v1/views', { as: 'fetch', crossOrigin: 'anonymous' })
  }
  const t = useTr(lang)
  // Data written here keeps the archive's language, so its table is at hand even when it differs from the interface.
  useTable(archiveLang)
  const { data: serverGraph, dataUpdatedAt } = useQuery({ queryKey: qk.graph, queryFn: () => { progress(STEP.data, 0, 1); return api<Graph>('graph').then((g) => { progress(STEP.data, 1, 1); return g }) } })
  const ground = sheetProps(useChartStyle(lookAtFirst).sheet)
  // What the server sent, with this device's changes still on their way on top (lib/sync).
  const graph = useGraphWithPending(serverGraph, dataUpdatedAt)
  const canvas = useRef<CanvasHandle>(null)
  // Who is selected: here for the chart and the bars, which can take a new selection a moment after the card does (lib/selection.ts).
  const [focusId, setFocusIdNow] = useState<string | null>(() => {
    const id = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('p') : null
    selectPerson(id)
    return id
  })
  // Leave the connections to visible portraits. The live handshake catches changes since the initial GET.
  const [drawn, setDrawn] = useState(false)
  const present = useLive(focusId, drawn && !me.guest && !browserDemo)
  useAppViewport()
  const [search, setSearch] = useState(false)
  const [settings, setSettings] = useState(false)
  const [overview, setOverview] = useState(false)
  // Nothing of the bars is drawn before the data comes, so reading this here cannot differ from the server's page.
  const [barsHidden, setBarsHidden] = useState(() => { try { return typeof localStorage !== 'undefined' && localStorage.getItem('bars-hidden') === '1' } catch { return false } })
  const hideBars = (hidden: boolean) => {
    setBarsHidden(hidden)
    if (hidden) setSide(null)
    try { localStorage.setItem('bars-hidden', hidden ? '1' : '0') } catch {}
    // The button just pressed is going away: the keyboard moves to the one that brings it back.
    requestAnimationFrame(() => document.querySelector<HTMLElement>(hidden ? '.show-bars' : '.hide-bars')?.focus({ preventScroll: true }))
  }
  const [searchHit, setSearchHit] = useState<SearchHit | null>(null)
  const [side, setSide] = useState<Side>(null)
  // Mounted on first use and kept, so the conversation survives closing the panel.
  const [assistantUsed, setAssistantUsed] = useState(false)
  // The person's own switch for the assistant (Settings > My account): off, nothing of it is drawn, loaded or asked of the server.
  const [assistantPicked, setAssistantPicked] = useState(assistantPref)
  const aiOn = assistantPicked && !me.guest
  const setAssistantShown = useCallback(async (on: boolean) => {
    setAssistantPicked(on)
    if (!on) { setSide((s) => (s === 'assistant' ? null : s)); setAssistantUsed(false) }
    try { await api('me/assistant-shown', { method: 'PUT', json: { on } }) } catch (e) { setAssistantPicked(!on); throw e }
  }, [setSide])
  const aiOnRef = useRef(aiOn)
  useEffect(() => { aiOnRef.current = aiOn }, [aiOn])
  const { assistantWidth, compact, vw, docked, fullChat, setDockWidth } = useAssistantDock(aiOn && side === 'assistant')
  const toggleAssistant = useCallback(() => {
    if (!aiOnRef.current) return
    setSearch(false)
    setSettings(false)
    setAssistantUsed(true)
    // A narrow window holds one panel at a time.
    if (window.innerWidth < NARROW) { selectPerson(null); setFocusIdNow(null) }
    setPath(null)
    setSide((s) => (s === 'assistant' ? null : 'assistant'))
  }, [setSide])
  const dateFormat = dateFormats.mine ?? dateFormats.archive
  const dates = useMemo<DateStyle>(() => ({ format: dateFormat, lang }), [dateFormat, lang])
  const queries = useQueryClient()
  useEffect(() => {
    document.documentElement.dataset.dateFormat = dateFormat
    // What the server wrote for people (history) reads in the format it was asked in.
    void queries.invalidateQueries({ queryKey: qk.history })
  }, [dateFormat, queries])
  useEffect(() => {
    setPageLang(lang)
    document.documentElement.dataset.archiveLang = archiveLang
    // The offline page has no server to ask: it reads the archive's language from here when the browser names none.
    try { localStorage.setItem('folkbranch-archive-lang', archiveLang) } catch {}
  }, [lang, archiveLang])
  useEffect(() => { if (focusId && window.innerWidth < NARROW) setSide(null) }, [focusId])
  const [textOpen, setTextOpen] = useState(false)
  const { data: drafts = [] } = useProposals(drawn && me.role !== 'reader' && !browserDemo)
  const draftOps = drafts.reduce((n, d) => n + d.ops.length, 0)
  const [settingsAt, setSettingsAt] = useState<GuideSection | 'genogram' | undefined>(undefined)
  const openSettings = (section?: GuideSection | 'genogram') => {
    // The first settings page can ask in parallel with its code, even before background preparation.
    if (!section && !browserDemo && me.role === 'owner' && matchMedia('(min-width: 35rem)').matches) {
      for (const query of ownerSetup) void queries.prefetchQuery(query)
    }
    setSearch(false); setSide(null); setSettingsAt(section); setSettings(true)
  }
  const openSearch = () => { setSide(null); setSettings(false); setSearch(true) }
  // Someone who has just come in is shown what the archive can do, once on this device.
  const [tour, setTour] = useState(false)
  useEffect(() => {
    if (me.role === 'owner' || me.guest) return
    try { if (localStorage.getItem('folkbranch-tour')) return } catch { return }
    const timer = setTimeout(() => setTour(true), 1200)
    return () => clearTimeout(timer)
  }, [me.role, me.guest])
  const endTour = () => { setTour(false); try { localStorage.setItem('folkbranch-tour', '1') } catch {} }
  const [path, setPath] = useState<string[] | null>(null)
  // Tree or map, remembered in the address so a reload keeps it; each switch is a step Back can undo.
  const [mapOn, setMapOn] = useState(() => typeof location !== 'undefined' && new URLSearchParams(location.search).get('view') === 'map')
  const showMap = (on: boolean) => {
    if (on === mapOn) return
    const url = new URL(location.href)
    if (on) url.searchParams.set('view', 'map')
    else url.searchParams.delete('view')
    history.pushState(history.state, '', url)
    // The person selected in the tree is followed on the map; a phone shows them on the map, not under the sheet.
    if (on) setMapCard(!matchMedia('(max-width: 640px)').matches)
    setMapOn(on)
  }
  // The corner's + and − zoom whichever view is shown; on the map they press the map's own buttons, which stay hidden,
  // so a press there still counts as the reader taking over the view.
  const zoomView = (inward: boolean) => {
    if (mapOn) document.querySelector<HTMLElement>(inward ? '.leaflet-control-zoom-in' : '.leaflet-control-zoom-out')?.click()
    else canvas.current?.zoomBy(inward ? 1.33 : 0.75)
  }
  useEffect(() => {
    const back = () => setMapOn(new URLSearchParams(location.search).get('view') === 'map')
    addEventListener('popstate', back)
    return () => removeEventListener('popstate', back)
  }, [])
  // On the map, `p` is who is followed and the card is apart from it: a phone follows with the map left clear, and
  // closing the card goes on following. A link to a person on the map opens a phone on the map, not on the sheet.
  const [mapCard, setMapCard] = useState(() => typeof location === 'undefined' || !(new URLSearchParams(location.search).get('view') === 'map' && matchMedia('(max-width: 640px)').matches))
  // Turned upright with the card and a side panel both open: a narrow window holds one, and the card, with what is typed in it, stays.
  const narrow = vw < NARROW
  useEffect(() => { if (narrow && focusId && (!mapOn || mapCard)) setSide(null) }, [narrow]) // eslint-disable-line react-hooks/exhaustive-deps
  const [groups, setGroups] = useState<string[]>([])
  const [importing, setImporting] = useState(false)
  const [printing, setPrinting] = useState(false)
  const [dropped, setDropped] = useState<File[] | null>(null)
  // For the daily summary, if the owner agreed to one: the server keeps only the date each of these was last opened.
  useEffect(() => {
    if (browserDemo || me.guest) return
    if (mapOn) statsSeen({ used: 'map' })
    if (printing) statsSeen({ used: 'print' })
  }, [mapOn, printing, browserDemo, me.guest])
  useFileDrop(me.role !== 'reader', (files) => { setDropped(files); setImporting(true) })
  const [rootsBelow, setRootsBelow] = useState(true)
  const rootsBelowRef = useRef(rootsBelow)
  rootsBelowRef.current = rootsBelow
  useEffect(() => {
    try { if (localStorage.getItem('chart-direction') === 'down') setRootsBelow(false) } catch {}
  }, [])
  const directChart = (next: boolean) => {
    setRootsBelow(next)
    try { localStorage.setItem('chart-direction', next ? 'up' : 'down') } catch {}
    requestAnimationFrame(() => requestAnimationFrame(() => canvas.current?.fit()))
  }
  // Turned over by hand: Ctrl+Z turns it back (lib/view-undo.ts); the button does the same.
  const flipChart = () => { const was = rootsBelow; recordView(t('Flip the chart'), () => directChart(was), () => directChart(!was)); directChart(!was) }
  const pickGroups = (next: string[]) => { const was = groups; recordView(t('Groups'), () => setGroups(was), () => setGroups(next)); setGroups(next) }
  const [photo, setPhoto] = useState<{ id: string; list?: string[] } | null>(null)
  const [quick, setQuick] = useState<{ type: QuickType; to: string; otherParent?: string } | { type: null; to: null; at?: { x: number; rank: number } } | null>(null)
  const [confirmState, setConfirm] = useState<{ text: string; action: string; note?: string; plain?: boolean; resolve: (v: boolean) => void } | null>(null)
  useOnePanel({ side, setSide, search, setSearch, settings, setSettings, overview, setOverview, printing, setPrinting, importing, setImporting, others: [focusId, mapOn, mapCard, textOpen, !!quick, !!photo] })

  const focus = useCallback((id: string | null, opts?: { center?: boolean }) => {
    // The card opens from the selection at once. The rest, which has a great deal to redraw for a new person, takes it in a
    // render that can wait; on the map the card's switch goes with the same update.
    selectPerson(id)
    if (new URLSearchParams(location.search).get('view') === 'map') { setFocusIdNow(id); setMapCard(true) } else startTransition(() => { setFocusIdNow(id); setMapCard(true) })
    const url = new URL(location.href)
    if (id) url.searchParams.set('p', id)
    else url.searchParams.delete('p')
    history.replaceState(null, '', url)
    if (id && opts?.center !== false) requestAnimationFrame(() => canvas.current?.center(id))
  }, [])

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setSide(null)
        setSettings(false)
        setSearch((s) => !s)
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'j' && aiOnRef.current) {
        e.preventDefault()
        toggleAssistant()
      }
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [])

  const lookupsRef = useRef<{ family: Family; byId?: Map<string, Person> } | null>(null)
  useChartKeys(canvas, lookupsRef, rootsBelowRef)

  useFocusReturn(!!focusId)
  useFocusReturn(!!side)

  const qc = useQueryClient()
  // The notice itself is drawn by the kit's Toast (components/ui/toast.tsx); `setToast` keeps its old shape, `null` hides it.
  const lastToast = useRef<string>(undefined)
  const setToast = useCallback((next: { text: string; actions?: ToastAction[]; stay?: boolean; variant?: ToastVariant; icon?: LucideIcon } | null) => {
    if (!next) return lastToast.current ? hideToast(lastToast.current) : undefined
    const actions = next.actions ?? []
    // Undo wording is the history's own; a notice that stays was an error, one that offers Undo is an undo notice.
    const variant = next.variant ?? (next.stay ? 'error' : actions.some((x) => x.label === t('Undo')) ? 'undo' : 'info')
    lastToast.current = showToast({ text: next.text, actions, variant, icon: next.icon, duration: next.stay ? null : undefined })
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const notify = useCallback((text: string, actions: ToastAction[] = [], how: boolean | { stay?: boolean; variant?: ToastVariant; icon?: LucideIcon } = false) => {
    setToast({ text, actions, ...(typeof how === 'boolean' ? { stay: how } : how) })
  }, [setToast])
  // Every way of undoing ends in one place (components/undo-keys.ts): the keys, the notices' Undo, the History panel.
  const undoEnv = useRef<UndoEnv>({ me, notify, t, qc })
  undoEnv.current = { me, notify, t, qc }
  const undoEntry = useCallback((id: string, opts?: { summary?: string; redo?: boolean }) => takeBack(undoEnv.current, id, opts), [])
  const undoStepOf = useCallback((redo: boolean) => undoStep(undoEnv.current, redo), [])

  // The outbox of this account: started once, it sends what an earlier visit left, and its answers refresh what they touched.
  useEffect(() => {
    if (me.guest || me.role === 'reader') return
    startSync(me.id)
    let later: ReturnType<typeof setTimeout> | undefined
    const off = sync.onResult((m, r) => {
      clearTimeout(later)
      later = setTimeout(() => { qc.invalidateQueries({ queryKey: qk.graph }); qc.invalidateQueries({ queryKey: qk.history }); if (m.entity === 'view') qc.invalidateQueries({ queryKey: qk.views }) }, 100)
      // This change replaced a value someone else had set meanwhile: said once, with the way back.
      const by = r.overwrote?.find((o) => o.by)?.by
      // An item this page removed (a marker, a fact) was changed by someone meanwhile, so it stayed: said, with the way to remove it now.
      if (r.kept?.length && m.entity === 'person') {
        const id = String(m.payload.id)
        notify(t('Something you removed was changed by someone meanwhile, so it was kept.'), [{ label: t('Remove anyway'), run: () => {
          const p = lookupsRef.current?.byId?.get(id) as unknown as Record<string, { id?: string }[]> | undefined
          if (!p) return
          const patch = Object.fromEntries([...new Set(r.kept!.map((k) => k.field))].map((f) => [f, (p[f] ?? []).filter((x) => !r.kept!.some((k) => k.field === f && k.id === x?.id))]))
          const seen = Object.fromEntries(Object.keys(patch).map((f) => [f, p[f]]))
          void sync.mutate('person', 'update', { id, patch, seen }, { key: `person:${id}` })
        } }])
      }
      if (r.overwrote?.length && r.historyId) {
        const id = r.historyId
        notify(by ? t('{name} changed this a moment earlier. Yours is kept.').replace('{name}', by) : t('Someone changed this a moment earlier. Yours is kept.'), [{ label: t('Undo'), run: () => void undoEntry(id) }])
      }
    })
    // The archive was restored or replaced while this page was away: what it had not saved is kept in Settings, Recovery, and the page reads the archive again.
    const offRestored = sync.onRestored(() => {
      void qc.invalidateQueries()
      notify(t('The archive was restored while this page was open. What you had not saved is kept in Settings, Recovery.'), [], { stay: true })
    })
    return () => { off(); offRestored(); clearTimeout(later) }
  }, [me.id]) // eslint-disable-line react-hooks/exhaustive-deps

  // Rebuilt when the family changes, not on each click.
  const lookups = useMemo(() => (graph ? { byId: new Map(graph.persons.map((p) => [p.id, p])), family: new Family(graph) } : null), [graph])
  lookupsRef.current = lookups
  // The app runs: half of starting it (the other half is asking for the archive, just below).
  useEffect(() => { progress(STEP.start, 1, 2) }, [])
  // `t` is a new function at every render; with it in the scope's callbacks the whole context would be new as often.
  const words = useMemo(() => translate.bind(null, lang), [lang])
  const scope = useChartScope(graph, lookups?.family, focusId, () => requestAnimationFrame(() => requestAnimationFrame(() => canvas.current?.fit())), words)
  // What the other screens list: the part of the family the chart is showing, so a relative of one side is not buried in the other's.
  const viewGraph = scope.shown ?? graph
  const inView = useMemo(() => (graph && viewGraph && viewGraph !== graph ? new Set(viewGraph.persons.map((p) => p.id)) : null), [graph, viewGraph])
  const viewLabel = scope.scope === 'all' ? t('Some branches are collapsed') : `${t(({ ancestors: 'Ancestors', descendants: 'Descendants', near: 'Closest family' } as Record<string, string>)[scope.scope])}${scope.rootId && lookups?.byId.get(scope.rootId) ? `: ${personName(lookups.byId.get(scope.rootId)!) || t('Untitled')}` : ''}`
  const ctx = useMemo<AppCtx | null>(() => {
    if (!graph || !lookups) return null
    return {
      me, lang, archiveLang, dates, dateFormats, familyName, assistantShown: aiOn, setAssistantShown, t, graph, focusId, focus,
      canEdit: me.role !== 'reader',
      rootsBelow,
      ...lookups,
      openPhoto: (id, list) => setPhoto({ id, list }),
      confirm: (text, action, note, plain) => new Promise((resolve) => setConfirm({ text, action, note, plain, resolve })),
      quickAdd: (type, to, otherParent) => setQuick({ type, to, otherParent }),
      view: viewGraph!,
      inView,
      viewInfo: inView ? { label: viewLabel, reset: scope.showAll } : null,
      commands: { addPerson: (at) => setQuick({ type: null, to: null, at }), importFile: () => { setDropped(null); setImporting(true) }, search: openSearch, flip: flipChart, deletePerson: (id) => void deleteAsked(id), clearAll: () => void clearAsked(), settings: (section) => openSettings(section) },
      notify,
      undoEntry,
      undoStep: undoStepOf,
    }
  }, [graph, lookups, me, lang, archiveLang, dates, dateFormats, familyName, aiOn, setAssistantShown, focusId, focus, rootsBelow, viewGraph, inView, viewLabel, scope.showAll]) // eslint-disable-line react-hooks/exhaustive-deps

  // The order worker's script comes beside the archive, so it is there when the archive is.
  useEffect(() => { if (!mapOn) startOrderWorker() }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const come = useOpening({ graph: viewGraph, pins: scope.known ? scope.pins : undefined, rootsBelow, chart: !mapOn })
  // The chart's people are all here (the map has its own mark while it opens).
  const [chartHere, setChartHere] = useState(false)
  const onChartHere = useCallback(() => setChartHere(true), [])
  // The loader is off the screen and the chart has come in. What is fetched ahead waits for that: it must cost neither a frame.
  const [opened, setOpened] = useState(false)
  const reveal = useCallback((ms: number) => revealChart(ms, () => setOpened(true)), [])
  // Once the first screen is drawn a press or a hover on what opens a window asks for its file at once, and once the loader has
  // gone every window's file is fetched ahead (what this person cannot open is left out; components/warm-windows.ts).
  // Not a file of its own: asked for at this moment on a slow line, it waited behind every face on the screen.
  useEffect(() => {
    if (drawn) return startWarm(new Set([...(aiOn ? [] : ['assistant']), ...(me.role === 'reader' ? ['add', 'import', 'merge', 'tie'] : [])]), { background: opened && !browserDemo })
  }, [drawn, opened, aiOn, me.role, browserDemo])
  // The other main view should not wait behind the editor or a service worker. The demo
  // serves its own files but needs the same imports to have run before the first switch.
  useEffect(() => {
    if (!opened || mapOn || !spareLine()) return
    let stopped = false
    void handsOff({ wait: waitForWindow, stop: () => stopped }).then(() => {
      if (!stopped && spareLine() && navigator.onLine) void MapView.preload().catch(() => {})
    })
    return () => { stopped = true }
  }, [opened, mapOn])
  // And what History, Review and Settings read as they open (the demo answers from this browser and needs none of it).
  useEffect(() => {
    if (!opened || browserDemo || me.guest) return
    const read = (queryKey: readonly string[], path: string) => ({ queryKey, queryFn: () => api(path) })
    return warmData(queries, [
      // The places of a life, read by every card: without them its lines grew under the reader.
      read(qk.places, 'places'), read(qk.chronicleSwitches, 'chronicle/switches'), read(qk.repositories, 'repositories'),
      read(qk.history, 'history'),
      ...(me.role === 'reader' ? [] : [read(qk.gaps, 'gaps')]),
      ...(me.role === 'owner' ? ownerSetup : []),
    ])
  }, [opened, browserDemo, me.guest, me.role, queries])
  // Prepare authenticated tabs after the first paint, on desktop and touch devices.
  useEffect(() => {
    if (!opened || browserDemo || me.guest) return
    // Absent over plain HTTP: there is nothing to wait for then (components/offline-session.ts).
    const worker = 'serviceWorker' in navigator ? navigator.serviceWorker : null
    const warm = () => {
      if (!spareLine() || !navigator.onLine || (worker && !worker.controller)) return
      void import('./offline-session').then(m => m.prepareSession(lang)).catch(() => {})
    }
    const timer = setTimeout(warm, 3000)
    window.addEventListener('online', warm)
    worker?.addEventListener('controllerchange', warm)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('online', warm)
      worker?.removeEventListener('controllerchange', warm)
    }
  }, [opened, browserDemo, me.guest, lang])
  useEffect(() => {
    if (!come('all') || drawn || !(chartHere || mapOn)) return
    const stop = new AbortController()
    // The faces come under the loader too, so they are not seen to arrive one by one over a chart that stands already.
    let frame = requestAnimationFrame(() => { frame = requestAnimationFrame(() => void readyToReveal(FACES_MS, stop.signal).then(() => { if (!stop.signal.aborted) setDrawn(true) })) })
    return () => { stop.abort(); cancelAnimationFrame(frame) }
  }, [come, drawn, chartHere, mapOn])

  // Through the outbox (docs/UPDATE-SAFETY.md): kept on this device, sent when it can, and applied only to the card as it was seen
  // here; a card changed or linked meanwhile comes back as a question instead of being deleted blindly.
  const delPerson = useWrite(async (id: string) => {
    const g = lookupsRef.current && graph
    const p = g ? g.persons.find((x) => x.id === id) : undefined
    const links = g ? g.parentChild.filter((l) => l.parentId === id || l.childId === id).length + g.unions.filter((u) => u.aId === id || u.bId === id).length + (g.ties ?? []).filter((x) => x.aId === id || x.bId === id).length : undefined
    const answer = await sync.mutate('person', 'delete', { id, ...(p ? { seen: { updatedAt: p.updatedAt, links } } : {}) }, { key: `person:${id}` })
    if (answer.status === 'refused') throw Object.assign(new Error(answer.error ?? ''), { status: answer.httpStatus })
    return answer.result
  }, [], undefined, { outbox: true })
  const onDeleteRef = useRef<(id: string) => Promise<void>>(async () => {})
  const deleteAsked = (id: string) => onDeleteRef.current(id)
  const clearAsked = async () => {
    if (!(await ctx?.confirm(t('Delete the whole chart?'), t('Delete everything'), t('All cards and links will be deleted. Photos stay. You can bring it back in History.')))) return
    try {
      const { historyId } = await apiMade('gedcom/import?mode=replace', { method: 'POST', body: '0 HEAD\n0 TRLR' })
      await qc.invalidateQueries()
      focus(null)
      notify(t('The chart is cleared'), historyId ? [{ label: t('Undo'), run: () => void undoEntry(historyId) }] : [])
    } catch (e) { notify((e as Error).message, [], true) }
  }

  const allGroups = useMemo(() => {
    const counts = new Map<string, number>()
    for (const p of graph?.persons ?? []) for (const tag of shownTags(p.tags)) counts.set(tag, (counts.get(tag) ?? 0) + 1)
    return [...counts].sort((a, b) => collator(lang).compare(a[0], b[0]))
  }, [graph, lang])
  const groupIds = useMemo(() => {
    const on = groups.filter((g) => allGroups.some(([name]) => name === g))
    return on.length ? new Set((graph?.persons ?? []).filter((p) => p.tags.some((tag) => on.includes(tag))).map((p) => p.id)) : null
  }, [groups, allGroups, graph])

  const { nav, cardWidth } = useBarRoom([ctx, come('bar')])
  // On a phone the card is a sheet over the whole screen: opening the legend puts the card away, as opening the chat does.
  const legendShown = useLegendOpen(mapOn ? 'map' : 'chart')
  useExclusivePanel('legend', 'view', 'side', legendShown, () => { setLegendOpen('chart', false); setLegendOpen('map', false) })
  const legendWas = useRef(legendShown)
  useEffect(() => { if (legendShown && !legendWas.current && window.innerWidth <= 640) focus(null); legendWas.current = legendShown }, [legendShown]) // eslint-disable-line react-hooks/exhaustive-deps
  useLegendRoom({ shown: legendShown, side, cardWidth, closeSide: () => setSide(null) })
  // The legend sits beside the rail, which keeps left of an open card: where the screen is not wide it would crowd the people, so a card opening closes it.
  useEffect(() => {
    const f = focusId ? ctx?.byId.get(focusId) : undefined
    if (f && !f.hidden && (!mapOn || mapCard) && !appAtLeast(1280)) { setLegendOpen('chart', false); setLegendOpen('map', false) }
  }, [ctx, focusId, mapOn, mapCard])
  // The chart is handed the same scope object until something it draws changes (it skips renders that are none of its business).
  const chartScope = useMemo(() => scope, [scope.shown, scope.pins, scope.folded, scope.toggleCollapse, scope.pin]) // eslint-disable-line react-hooks/exhaustive-deps
  // The layout of the tree runs as it is drawn, so the mark stays until its first frame is on the screen, not just its data.
  const opening = <LoaderScreen key="opening" ready={drawn} onLeaving={reveal} first cover label={t('Loading')} steps={progressNames(t)} />
  if (!ctx || !come('bar')) return <><div className="canvas" {...ground} />{opening}</>
  const focused = focusId ? ctx.byId.get(focusId) : undefined
  const barsLeft = sideRoom(side)
  const panelOpen = !!focused && !focused.hidden && (!mapOn || mapCard)

  const onDelete = async (id: string) => {
    const p = ctx.byId.get(id)
    if (await ctx.confirm(t('Delete person «{name}»?').replace('{name}', () => personName(p!) || t('Untitled')), t('Delete'), t('You can bring it back in History.'))) {
      await delPerson.mutateAsync(id)
      if (focusId === id) focus(null)
    }
  }

  const assistantButton = aiOn && <AssistantEntry open={side === 'assistant'} folded={barsHidden} onClick={toggleAssistant} />
  const phone = vw <= 640
  const whoButton = !mapOn && <ViewMenu scope={scope} phoneBar />
  const chartTools = !mapOn && <ViewBar phone={phone} folded={barsHidden} onHide={() => hideBars(true)} onOverview={() => setOverview(true)} onPrint={() => setPrinting(true)} overviewOpen={overview} printOpen={printing} scope={scope} rootsBelow={rootsBelow} onFlip={flipChart} groups={groups} onGroups={pickGroups} allGroups={allGroups} />
  // The map has no flip, groups or who to show, but the overview and print are still wanted: they are in the menu of a narrow screen only (the wide bottom row stays as it was).
  const menuTools = mapOn ? <ViewBar map phone={phone} folded={barsHidden} onHide={() => hideBars(true)} onOverview={() => setOverview(true)} onPrint={() => setPrinting(true)} overviewOpen={overview} printOpen={printing} scope={scope} rootsBelow={rootsBelow} onFlip={flipChart} groups={groups} onGroups={pickGroups} allGroups={allGroups} /> : chartTools
  onDeleteRef.current = onDelete
  return (
    <>
    <App.Provider value={ctx}>
      <Presence.Provider value={present}>
    {aiOn && assistantUsed && !assistant.ready && !(browserDemo && browserAssistant) && <AssistantSetup browserDemo={browserDemo} state={assistant} open={side === 'assistant'} width={assistantWidth} dock={docked} onWidth={setDockWidth} onClose={() => setSide(null)} />}
    {aiOn && (assistant.ready || (browserDemo && browserAssistant)) && assistantUsed && <AssistantPanel browserAssistant={browserDemo ? browserAssistant : undefined} open={side === 'assistant'} width={assistantWidth} dock={docked} onWidth={setDockWidth} onClose={() => setSide(null)} onPath={setPath} onDirection={directChart} onBranch={(id, s) => { scope.show({ scope: s, rootId: s === 'all' ? null : id }); focus(id) }} />}
      <div id={SHELL_ID} data-settled={chartHere || mapOn ? '' : undefined} className="app-shell" inert={fullChat} style={{ '--lane-left': `${barsLeft}px` } as React.CSSProperties}>
      {!browserDemo && <ConnectionNotice t={t} />}
      <PendingWrites t={t} />
      <UndoKeys />
      <SaveTrouble />
      {!browserDemo && <UpdateBanner />}
      <a href="#chart" className="skip-link bar-btn float" onClick={(e) => { e.preventDefault(); document.querySelector<HTMLElement>('.card-main')?.focus() }}>{t('Skip to the chart')}</a>
      <MainBar compact={compact} phone={phone} whoButton={whoButton} assistantButton={assistantButton} chartTools={menuTools} folded={barsHidden} onHide={() => hideBars(true)} onShow={() => hideBars(false)} guest={!!me.guest} familyName={familyName} present={present} navRef={nav} side={side} draftOps={draftOps} searchOpen={search} settingsOpen={settings} onSearch={openSearch} onSide={(next) => { setSearch(false); setSettings(false); if (next && window.innerWidth < NARROW) { focus(null); setMapCard(false) } setSide(next); setPath(null) }} onSettings={() => openSettings()} />
      <main id="chart" data-opening={drawn ? undefined : ''} aria-label={t('Family chart')}>
      {mapOn ? <MapScreen opened={opened} card={panelOpen} onCard={setMapCard} sideOpen={!!side} root={scope.scope === 'all' ? null : scope.rootId} /> : <>
      {!come('all') ? <div className="canvas" {...ground} /> : <GraphCanvas ref={canvas} opening={!drawn} calm={opened} onOpened={onChartHere} scope={chartScope} pathIds={path} groupIds={groupIds} panelOpen={panelOpen} leftInset={!fullChat && aiOn && side === 'assistant' ? (docked ? docked + DOCK_GAP : assistantWidth + 12) : 0}/>}

      </>}
      </main>
      {come('tools') && <ViewTools phone={vw <= 640} map={mapOn} onChange={showMap} onZoom={zoomView} folded={barsHidden} />}
      {come('tools') && !compact && (!mapOn || aiOn) && <BottomRow left={barsLeft} onMap={mapOn} assistant={assistantButton} tools={chartTools} folded={barsHidden} />}
      {/* After the rail it stands beside, so it is placed once. */}
      {come('all') && !mapOn && !barsHidden && <GenogramLegend />}

      {!ctx.graph.persons.length && ctx.canEdit && (
        <div className="fixed inset-0 grid place-items-center pointer-events-none">
          <div className="flex flex-col items-stretch gap-2.5">
            <Button variant="ghost" size="lg" leading={UserPlus} className="float pointer-events-auto h-12 gap-2 px-5 font-serif text-base font-normal" aria-haspopup="dialog" aria-expanded={!!quick} data-warm="add" onClick={() => setQuick({ type: null, to: null })}>{t('First person in the archive')}</Button>
            <Button variant="ghost" size="lg" leading={FileUp} className="float pointer-events-auto h-12 gap-2 px-5 font-serif text-base font-normal" aria-haspopup="dialog" aria-expanded={importing} data-warm="import" onClick={() => { setDropped(null); setImporting(true) }}>{t('Load a family tree file')}</Button>
            <p className="text-center text-xs text-ink-faint">{t('GEDCOM, Gramps, Excel, CSV or text. You can also drop a file here.')}</p>
          </div>
        </div>
      )}

      {side === 'history' && <HistoryPanel onClose={() => setSide(null)} />}
      {side === 'review' && <ReviewPanel onClose={() => setSide(null)} />}
      <CardHost mapOn={mapOn} mapCard={mapCard} hit={searchHit} onClearHit={() => setSearchHit(null)} onClose={() => (mapOn ? setMapCard(false) : focus(null))} onDelete={onDelete} />

      {search && <SearchDialog open onOpenChange={setSearch} onPick={(id, hit) => { setSearchHit(hit ?? null); focus(id) }} />}
      {quick && <QuickAdd state={quick} anchorForEdit={(id) => canvas.current?.anchorForEdit(id)} onClose={(id) => {
        const at = quick.type === null ? quick.at : undefined
        setQuick(null)
        if (!id) return
        // Stands where the chart was pressed: along the row by its x, and in the generation row that was nearest.
        if (at) void scope.pin(id, at.x, { quiet: true }).then(() => scope.pin(`row:${id}`, at.rank, { quiet: true })).catch(() => {})
        // On the chart, a relation changes the family around the person it was made for.
        if (!quick.to || mapOn) focus(id)
      }} />}
      {photo && <PhotoDialog state={photo} onClose={() => setPhoto(null)} />}
      {overview && <FamilyOverview onClose={() => setOverview(false)} onMap={() => showMap(true)} />}
      {textOpen && <TextDialog open onOpenChange={setTextOpen} />}
      {importing && <ImportDialog open files={dropped} onOpenChange={setImporting} />}
      {tour && <FeatureTour onClose={endTour} onGo={(s) => { endTour(); openSettings(s) }} />}
      {printing && lookups && <PrintDialog graph={scope.shown ?? ctx.graph} whole={ctx.graph} family={lookups.family} focusId={scope.rootId ?? focusId} onClose={() => setPrinting(false)} />}
      <ConfirmDialog open={!!confirmState} title={confirmState?.text} note={confirmState?.note} action={confirmState?.action ?? ''} cancel={t('Cancel')} tone={confirmState?.plain ? 'plain' : 'danger'} onAnswer={(yes) => { confirmState?.resolve(yes); setConfirm(null) }} />
      {/* Relationship lines (genogram ties): the one editor the card, the chart's bars and an Alt-drag open. */}
      <TieEditorHost />
      <LinkPanelHost />{CHART_LOOK && <LookHost />}
      {settings && <SettingsDialog open initial={settingsAt} browserDemo={browserDemo} onOpenChange={setSettings} familyName={familyName} providers={providers} onText={() => setTextOpen(true)} />}
      </div>
      </Presence.Provider>
    </App.Provider>
    {opening}
    </>
  )
}
