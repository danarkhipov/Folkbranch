'use client'
import { setPageLang, collator } from '@/lib/languages'
import { UndoKeys } from './undo-keys'
import { SaveTrouble } from './save-trouble'
import type { SignInMethods } from '@/lib/sign-in-methods'
import dynamic from 'next/dynamic'
import { startTransition, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { FileUp, UserPlus, type LucideIcon } from 'lucide-react'
import { App, Presence, api, undoFailure, useProposals, useTr, useWrite, type AppCtx, type QuickType } from '@/lib/client'
import { Family } from '@/lib/kinship'
import type { DateFormat, DateStyle } from '@/lib/dates-format'
import { personName, shownTags, type Graph, type HistoryEntry, type Lang, type Me, type Person } from '@/lib/types'
import { GraphCanvas, type CanvasHandle } from './graph-canvas'
import { GenogramLegend } from './genogram-chart'
import { setLegendOpen, useLegendOpen } from '@/lib/legend-open'
import { ConnectionNotice, MainBar, AssistantEntry, BottomRow, PendingWrites, ViewBar, ViewTools, type Side } from './chart-bars'
import { useChartScope } from './chart-scope'
import { CardHost, loadPanel } from './card-host'
import { SettingsDialog, loadSettings } from './settings/settings-host'
import { selectPerson } from '@/lib/selection'
import type { GuideSection } from './feature-guide'
import { ConfirmDialog } from './confirm-dialog'
import { TieEditorHost } from './genogram-ties'
import { LinkPanelHost } from './link-panel'
import type { SearchHit } from './person-pickers'
import type { AssistantState } from '@/lib/types'
import { useLive } from '@/lib/use-live'
import { useTable } from '@/lib/i18n-load'
import { useAssistantWidth } from './panel-size'
import { APP_MIN, DOCK_GAP, DOCK_MIN, SHELL_ID, appAtLeast, appWidth } from '@/lib/app-box'
import { LoaderScreen } from './ui/loader'
import { showToast, hideToast, type ToastAction, type ToastVariant } from '@/components/ui/toast'
import { startSync, sync } from '@/lib/sync'
import { UpdateBanner } from './update-banner'
import { useGraphWithPending } from '@/lib/sync/react'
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
  providers: SignInMethods
  assistant: AssistantState
  /** This person's own preference: the assistant on their screen (absent: shown). */
  assistantShown?: boolean
}

// Its libraries are heavy and most visits never open it.
const AssistantPanel = dynamic(() => import('./assistant-panel'), { ssr: false })
const AssistantSetup = dynamic(() => import('./assistant-setup'), { ssr: false })
// Opened now and then, and they bring the photo viewer, the importers and the settings along.
const PhotoDialog = dynamic(() => import('./photo-dialog').then((m) => m.PhotoDialog), { ssr: false })
const QuickAdd = dynamic(() => import('./quick-add').then((m) => m.QuickAdd), { ssr: false })
const SearchDialog = dynamic(() => import('./person-pickers').then((m) => m.SearchDialog), { ssr: false })
const FamilyOverview = dynamic(() => import('./family-overview').then((m) => m.FamilyOverview), { ssr: false })
const ImportDialog = dynamic(() => import('./import-dialog').then((m) => m.ImportDialog), { ssr: false })
const HistoryPanel = dynamic(() => import('./side-panels').then((m) => m.HistoryPanel), { ssr: false })
const ReviewPanel = dynamic(() => import('./review-panel').then((m) => m.ReviewPanel), { ssr: false })
const PrintDialog = dynamic(() => import('./print-dialog').then((m) => m.PrintDialog), { ssr: false })
// The card opens on a press, so its tabs need not come with the first screen.
const MapView = dynamic(() => import('./map-view'), { ssr: false })
const FeatureTour = dynamic(() => import('./feature-tour').then((m) => m.FeatureTour), { ssr: false })
const TextDialog = dynamic(() => import('./text-dialog').then((m) => m.TextDialog), { ssr: false })

/** Below this, the chat and the card do not fit side by side. */
const NARROW = 960
/** Long enough to read and to reach the button in it from the keyboard; it stays while in use. */

/** Closing a panel puts the keyboard back where it was, not at the top of the page. */
function useFocusReturn(open: boolean) {
  const from = useRef<HTMLElement | null>(null)
  const was = useRef(open)
  useEffect(() => {
    if (open === was.current) return
    was.current = open
    if (open) { from.current = document.activeElement as HTMLElement | null; return }
    const back = from.current
    requestAnimationFrame(() => {
      if (back?.isConnected && (document.activeElement === document.body || !document.activeElement)) back.focus({ preventScroll: true })
    })
  }, [open])
}

export function FamilyApp({ me, lang, archiveLang, dateFormats, familyName, providers, assistant, assistantShown: assistantPref = true, browserDemo = false, browserAssistant }: Props) {
  const t = useTr(lang)
  // Data written here keeps the archive's language, so its table is at hand even when it differs from the interface.
  useTable(archiveLang)
  const { data: serverGraph, dataUpdatedAt } = useQuery({ queryKey: ['graph'], queryFn: () => api<Graph>('graph') })
  // What the server sent, with this device's changes still on their way on top (lib/sync).
  const graph = useGraphWithPending(serverGraph, dataUpdatedAt)
  const canvas = useRef<CanvasHandle>(null)
  // Who is selected: here for the chart and the bars, which can take a new selection a moment after the card does (lib/selection.ts).
  const [focusId, setFocusIdNow] = useState<string | null>(() => {
    const id = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('p') : null
    selectPerson(id)
    return id
  })
  const present = useLive(focusId, !me.guest && !browserDemo)
  const [search, setSearch] = useState(false)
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
  const [assistantWidth, setAssistantWidth] = useAssistantWidth()
  // On a wide window the chat docks: a column at the left that pushes the whole app right, so the two stand side by side.
  const [vw, setVw] = useState(() => (typeof window === 'undefined' ? 1280 : window.innerWidth))
  useEffect(() => {
    const on = () => setVw(window.innerWidth)
    on(); window.addEventListener('resize', on)
    return () => window.removeEventListener('resize', on)
  }, [])
  // The chat's width as a docked column (0: the window is too narrow, the chat is a sheet over the app), never leaving the app less than APP_MIN.
  const docked = vw >= DOCK_MIN ? Math.max(340, Math.min(assistantWidth, vw - APP_MIN - DOCK_GAP)) : 0
  const dock = aiOn && side === 'assistant' ? docked : 0
  useLayoutEffect(() => {
    // The strip the app steps aside for: the floating chat and its margin (12 at the window's edge, 12 to the app).
    document.documentElement.style.setProperty('--dock-w', `${dock ? dock + DOCK_GAP : 0}px`)
    return () => { document.documentElement.style.removeProperty('--dock-w') }
  }, [dock])
  const setDockWidth = (w: number) => setAssistantWidth(docked ? Math.min(w, vw - APP_MIN - DOCK_GAP) : w)
  const toggleAssistant = useCallback(() => {
    if (!aiOnRef.current) return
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
    void queries.invalidateQueries({ queryKey: ['history'] })
  }, [dateFormat, queries])
  useEffect(() => {
    setPageLang(lang)
    document.documentElement.dataset.archiveLang = archiveLang
    // The offline page has no server to ask: it reads the archive's language from here when the browser names none.
    try { localStorage.setItem('folkbranch-archive-lang', archiveLang) } catch {}
  }, [lang, archiveLang])
  useEffect(() => { if (focusId && window.innerWidth < NARROW) setSide((s) => (s === 'assistant' ? null : s)) }, [focusId])
  const [textOpen, setTextOpen] = useState(false)
  const { data: drafts = [] } = useProposals(me.role !== 'reader' && !browserDemo)
  const draftOps = drafts.reduce((n, d) => n + d.ops.length, 0)
  const [settings, setSettings] = useState(false)
  const [settingsAt, setSettingsAt] = useState<GuideSection | 'genogram' | undefined>(undefined)
  const openSettings = (section?: GuideSection | 'genogram') => { setSettingsAt(section); setSettings(true) }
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
  const [groups, setGroups] = useState<string[]>([])
  const [importing, setImporting] = useState(false)
  const [printing, setPrinting] = useState(false)
  const [dropped, setDropped] = useState<File[] | null>(null)
  // The windows a person is likely to open next are fetched while they look at the chart, so one replaces another with no empty moment between.
  useEffect(() => {
    const warm = () => { performance.mark('folkbranch-warm'); void import('./import-dialog'); void import('./quick-add'); void loadSettings(); void import('./text-dialog'); void loadPanel(); void import('./person-pickers') }
    const id = typeof requestIdleCallback === 'function' ? requestIdleCallback(warm, { timeout: 2500 }) : (setTimeout(warm, 800) as unknown as number)
    return () => { if (typeof cancelIdleCallback === 'function') cancelIdleCallback(id); else clearTimeout(id) }
  }, [])
  // A file dropped on the chart opens the import; inside the editor it stays a picture in the text.
  useEffect(() => {
    const isFile = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files') && !(e.target as HTMLElement).closest?.('.panel, .assistant, [role=dialog]')
    const over = (e: DragEvent) => { if (isFile(e)) e.preventDefault() }
    const drop = (e: DragEvent) => {
      if (!isFile(e) || me.role === 'reader') return
      e.preventDefault()
      setDropped([...e.dataTransfer!.files])
      setImporting(true)
    }
    window.addEventListener('dragover', over)
    window.addEventListener('drop', drop)
    return () => { window.removeEventListener('dragover', over); window.removeEventListener('drop', drop) }
  }, [me.role])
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
  const flipChart = () => directChart(!rootsBelow)
  const [photo, setPhoto] = useState<{ id: string; list?: string[] } | null>(null)
  const [quick, setQuick] = useState<{ type: QuickType; to: string; otherParent?: string } | { type: null; to: null; at?: { x: number; rank: number } } | null>(null)
  const [confirmState, setConfirm] = useState<{ text: string; action: string; note?: string; plain?: boolean; resolve: (v: boolean) => void } | null>(null)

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
        setSearch((s) => !s)
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'j' && aiOnRef.current) {
        e.preventDefault()
        toggleAssistant()
      }
      // Esc closes the assistant, unless something opened over it (a dialog, a menu) has its own use for the key.
      if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('[role=dialog], [role=menu], [role=listbox], [data-radix-popper-content-wrapper]')) setSide((s) => (s === 'assistant' ? null : s))
      const typing = (e.target as HTMLElement).closest?.('input, textarea, select, [contenteditable=true], [role=dialog]')
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && !typing && me.role !== 'reader') {
        e.preventDefault()
        undoRef.current()
      }
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [])

  // On the chart, arrows walk the family: up and down through generations, sideways to a spouse or a brother or sister.
  const lookupsRef = useRef<{ family: Family; byId?: Map<string, Person> } | null>(null)
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement
      // Zoom works anywhere on the chart, for those who cannot pinch or scroll.
      if (!e.metaKey && !e.ctrlKey && !e.altKey && !target.closest?.('input, textarea, select, [contenteditable=true], [role=dialog], [role=listbox], [role=menu], aside')) {
        if (e.key === '+' || e.key === '=') { e.preventDefault(); return canvas.current?.zoomBy(1.33) }
        if (e.key === '-' || e.key === '−') { e.preventDefault(); return canvas.current?.zoomBy(0.75) }
        if (e.key === '0') { e.preventDefault(); return canvas.current?.fit() }
      }
      const here = target.closest?.<HTMLElement>('.pcard[data-person]')
      const family = lookupsRef.current?.family
      if (!here || !family || !e.key.startsWith('Arrow') || !target.matches('.card-main')) return
      const id = here.dataset.person!
      const parents = family.parents.get(id) ?? []
      const children = family.children.get(id) ?? []
      const side = [...(family.spouses.get(id) ?? []), ...parents.flatMap((p) => family.children.get(p) ?? []).filter((c) => c !== id)]
      const older = rootsBelowRef.current ? e.key === 'ArrowDown' : e.key === 'ArrowUp'
      const younger = rootsBelowRef.current ? e.key === 'ArrowUp' : e.key === 'ArrowDown'
      const next = older ? parents[0] : younger ? children[0] : e.key === 'ArrowRight' ? side[0] : side.at(-1)
      if (!next) return
      e.preventDefault()
      canvas.current?.center(next)
      requestAnimationFrame(() => requestAnimationFrame(() => document.querySelector<HTMLElement>(`.pcard[data-person="${next}"] .card-main`)?.focus({ preventScroll: true })))
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [])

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
  const undoLast = useCallback(async () => {
    const rows = await api<HistoryEntry[]>('history?limit=20')
    const last = rows.find((r) => !r.undoneAt && !r.undoOf)
    if (!last) return notify(t('No changes yet'))
    try {
      await api(`history/${last.id}/undo`, { json: {} })
    } catch (e) {
      return notify(undoFailure(e, t))
    }
    await qc.invalidateQueries()
    notify(`${t('Undone')}: ${last.summary}`)
  }, [notify, qc]) // eslint-disable-line react-hooks/exhaustive-deps
  const undoRef = useRef(undoLast)
  undoRef.current = undoLast

  // The outbox of this account: started once, it sends what an earlier visit left, and its answers refresh what they touched.
  useEffect(() => {
    if (me.guest || me.role === 'reader') return
    startSync(me.id)
    let later: ReturnType<typeof setTimeout> | undefined
    const off = sync.onResult((m, r) => {
      clearTimeout(later)
      later = setTimeout(() => { qc.invalidateQueries({ queryKey: ['graph'] }); qc.invalidateQueries({ queryKey: ['history'] }); if (m.entity === 'view') qc.invalidateQueries({ queryKey: ['views'] }) }, 100)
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
        notify(by ? t('{name} changed this a moment earlier. Yours is kept.').replace('{name}', by) : t('Someone changed this a moment earlier. Yours is kept.'), [{ label: t('Undo'), run: async () => { try { await api(`history/${id}/undo`, { json: {} }); await qc.invalidateQueries() } catch (e) { notify(undoFailure(e, t)) } } }])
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
  const scope = useChartScope(graph, lookups?.family, focusId, () => requestAnimationFrame(() => requestAnimationFrame(() => canvas.current?.fit())))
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
      commands: { addPerson: (at) => setQuick({ type: null, to: null, at }), importFile: () => { setDropped(null); setImporting(true) }, search: () => setSearch(true), flip: flipChart, deletePerson: (id) => void deleteAsked(id), clearAll: () => void clearAsked(), settings: (section) => openSettings(section) },
      notify,
      undoLast,
    }
  }, [graph, lookups, me, lang, archiveLang, dates, dateFormats, familyName, aiOn, setAssistantShown, focusId, focus, rootsBelow, viewGraph, inView, viewLabel, scope.showAll]) // eslint-disable-line react-hooks/exhaustive-deps

  const [drawn, setDrawn] = useState(false)
  useEffect(() => {
    if (!ctx || drawn) return
    let frame = requestAnimationFrame(() => { frame = requestAnimationFrame(() => setDrawn(true)) })
    return () => cancelAnimationFrame(frame)
  }, [ctx, drawn])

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
      await api('gedcom/import?mode=replace', { method: 'POST', body: '0 HEAD\n0 TRLR' })
      await qc.invalidateQueries()
      focus(null)
      notify(t('The chart is cleared'), [{ label: t('Undo'), run: () => void undoLast() }])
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

  // When the card leaves too little room, the family name goes first and the labels last.
  const nav = useRef<HTMLElement>(null)
  const barFull = useRef(720)
  const barName = useRef(90)
  const [barMode, setBarMode] = useState<'full' | 'no-name' | 'compact'>('full')
  useEffect(() => {
    let card = document.querySelector<HTMLElement>('aside.panel')
    const measure = () => {
      const bar = nav.current
      if (bar && !bar.classList.contains('compact') && !bar.classList.contains('no-name') && !bar.classList.contains('folded') && !bar.style.width) {
        barFull.current = bar.offsetWidth
        barName.current = (bar.querySelector<HTMLElement>('.family-name')?.offsetWidth ?? 90) + 30 // the name, its divider, tighter buttons
      }
      const room = appWidth() - (card?.offsetWidth ?? 0) - 32
      setBarMode(room >= barFull.current ? 'full' : room >= barFull.current - barName.current ? 'no-name' : 'compact')
    }
    // With a card already in the page it is read in the next frame, not as the card is attached (the page would be laid out for it twice).
    let first = 0
    if (card) first = requestAnimationFrame(measure)
    else measure()
    const seen = new ResizeObserver(measure)
    if (card) seen.observe(card)
    // The docked chat narrows the app without the window changing.
    const shell = document.getElementById(SHELL_ID)
    if (shell) seen.observe(shell)
    // The card is loaded after the page (a link with ?p=, a first click): wait for it, so the bar yields to it at once.
    let frame = 0, tries = 0
    const wait = () => {
      if (card || tries++ > 120) return
      card = document.querySelector<HTMLElement>('aside.panel')
      if (card) { seen.observe(card); measure() } else frame = requestAnimationFrame(wait)
    }
    if (focusId) wait()
    window.addEventListener('resize', measure)
    return () => { cancelAnimationFrame(first); cancelAnimationFrame(frame); seen.disconnect(); window.removeEventListener('resize', measure) }
  }, [focusId, ctx, mapCard])
  // On a phone the card is a sheet over the whole screen: opening the legend puts the card away, as opening the chat does.
  const legendShown = useLegendOpen(mapOn ? 'map' : 'chart')
  const legendWas = useRef(legendShown)
  useEffect(() => { if (legendShown && !legendWas.current && window.innerWidth <= 640) focus(null); legendWas.current = legendShown }, [legendShown]) // eslint-disable-line react-hooks/exhaustive-deps
  // The legend sits beside the rail, which keeps left of an open card: where the screen is not wide it would crowd the people, so a card opening closes it.
  useEffect(() => {
    const f = focusId ? ctx?.byId.get(focusId) : undefined
    if (f && !f.hidden && (!mapOn || mapCard) && !appAtLeast(1280)) { setLegendOpen('chart', false); setLegendOpen('map', false) }
  }, [ctx, focusId, mapOn, mapCard])
  // The chart is handed the same scope object until something it draws changes (it skips renders that are none of its business).
  const chartScope = useMemo(() => scope, [scope.shown, scope.pins, scope.folded, scope.toggleCollapse, scope.pin]) // eslint-disable-line react-hooks/exhaustive-deps
  // The layout of the tree runs as it is drawn, so the mark stays until its first frame is on the screen, not just its data.
  const opening = <LoaderScreen key="opening" ready={drawn} first cover label={t('Loading')} />
  if (!ctx) return <><div className="canvas" />{opening}</>
  const focused = focusId ? ctx.byId.get(focusId) : undefined
  const barsLeft = side === 'history' ? 440 : side === 'review' ? 408 : 12
  const panelOpen = !!focused && !focused.hidden && (!mapOn || mapCard)


  const onDelete = async (id: string) => {
    const p = ctx.byId.get(id)
    if (await ctx.confirm(t('Delete person «{name}»?').replace('{name}', () => personName(p!) || t('Untitled')), t('Delete'), t('You can bring it back in History.'))) {
      await delPerson.mutateAsync(id)
      if (focusId === id) focus(null)
    }
  }

  onDeleteRef.current = onDelete
  return (
    <>
    <App.Provider value={ctx}>
      <Presence.Provider value={present}>
    {aiOn && !assistant.ready && !(browserDemo && browserAssistant) && <AssistantSetup browserDemo={browserDemo} state={assistant} open={side === 'assistant'} width={assistantWidth} dock={docked} onWidth={setDockWidth} onClose={() => setSide(null)} />}
    {aiOn && (assistant.ready || (browserDemo && browserAssistant)) && assistantUsed && <AssistantPanel browserAssistant={browserDemo ? browserAssistant : undefined} open={side === 'assistant'} width={assistantWidth} dock={docked} onWidth={setDockWidth} onClose={() => setSide(null)} onPath={setPath} onDirection={directChart} onBranch={(id, s) => { scope.show({ scope: s, rootId: s === 'all' ? null : id }); focus(id) }} />}
      <div id={SHELL_ID} className="app-shell">
      {!browserDemo && <ConnectionNotice t={t} />}
      <PendingWrites t={t} />
      <UndoKeys />
      <SaveTrouble />
      {!browserDemo && <UpdateBanner />}
      <a href="#chart" className="skip-link bar-btn float" onClick={(e) => { e.preventDefault(); document.querySelector<HTMLElement>('.card-main')?.focus() }}>{t('Skip to the chart')}</a>
      <MainBar folded={barsHidden} onHide={() => hideBars(true)} onShow={() => hideBars(false)} guest={!!me.guest} familyName={familyName} present={present} mode={barMode} navRef={nav} side={side} draftOps={draftOps} searchOpen={search} settingsOpen={settings} onSearch={() => setSearch(true)} onSide={(next) => { setSide(next); setPath(null) }} onSettings={() => openSettings()} />
      <main id="chart" aria-label={t('Family chart')}>
      {mapOn ? <MapView card={panelOpen} onCard={setMapCard} sideOpen={!!side} root={scope.scope === 'all' ? null : scope.rootId} /> : <>
      <GraphCanvas ref={canvas} scope={chartScope} pathIds={path} groupIds={groupIds} panelOpen={panelOpen} leftInset={aiOn && side === 'assistant' ? (docked ? docked + DOCK_GAP : assistantWidth + 12) : 0}/>

      </>}
      </main>
      <ViewTools map={mapOn} onChange={showMap} onZoom={zoomView} folded={barsHidden} card={panelOpen} />
      {(!mapOn || aiOn) && <BottomRow left={barsLeft} onMap={mapOn}>
        {aiOn && <AssistantEntry open={side === 'assistant'} folded={barsHidden} onClick={toggleAssistant} />}
        {!mapOn && <ViewBar folded={barsHidden} onHide={() => hideBars(true)} onOverview={() => setOverview(true)} onPrint={() => setPrinting(true)} overviewOpen={overview} printOpen={printing} scope={scope} rootsBelow={rootsBelow} onFlip={flipChart} groups={groups} onGroups={setGroups} allGroups={allGroups} crowded={panelOpen || (!!side && side !== 'assistant')} />}
      </BottomRow>}
      {!mapOn && !barsHidden && <GenogramLegend />}

      {!ctx.graph.persons.length && ctx.canEdit && (
        <div className="fixed inset-0 grid place-items-center pointer-events-none">
          <div className="flex flex-col items-stretch gap-2.5">
            <button className="float pointer-events-auto px-5 h-12 flex items-center gap-2 font-serif text-base hover:bg-muted" aria-haspopup="dialog" aria-expanded={!!quick} onClick={() => setQuick({ type: null, to: null })}><UserPlus size={17} /> {t('First person in the archive')}</button>
            <button className="float pointer-events-auto px-5 h-12 flex items-center gap-2 font-serif text-base hover:bg-muted" aria-haspopup="dialog" aria-expanded={importing} onClick={() => { setDropped(null); setImporting(true) }}><FileUp size={17} /> {t('Load a family tree file')}</button>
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
        if (at) void scope.pin(id, at.x).then(() => scope.pin(`row:${id}`, at.rank)).catch(() => {})
        // On the chart, a relation changes the family around the person it was made for.
        if (!quick.to || mapOn) focus(id)
      }} />}
      {photo && <PhotoDialog state={photo} onClose={() => setPhoto(null)} />}
      {overview && <FamilyOverview onClose={() => setOverview(false)} onMap={() => showMap(true)} />}
      {textOpen && <TextDialog open onOpenChange={setTextOpen} />}
      {importing && <ImportDialog open files={dropped} onOpenChange={setImporting} />}
      {tour && <FeatureTour onClose={endTour} onGo={(s) => { endTour(); openSettings(s) }} />}
      {printing && lookups && <PrintDialog graph={scope.shown ?? ctx.graph} whole={ctx.graph} family={lookups.family} focusId={scope.rootId ?? focusId} onClose={() => setPrinting(false)} />}
      <ConfirmDialog state={confirmState} onClose={() => setConfirm(null)} />
      {/* Relationship lines (genogram ties): the one editor the card, the chart's bars and an Alt-drag open. */}
      <TieEditorHost />
      <LinkPanelHost />
      {settings && <SettingsDialog open initial={settingsAt} browserDemo={browserDemo} onOpenChange={setSettings} familyName={familyName} providers={providers} onText={() => setTextOpen(true)} />}
      </div>
      </Presence.Provider>
    </App.Provider>
    {opening}
    </>
  )
}
