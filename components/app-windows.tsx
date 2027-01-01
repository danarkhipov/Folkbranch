'use client'
// Everything that opens over the chart: the side panels, the windows and the questions. Each comes as a file of its own.
// Split from family-app.tsx.
import { useCallback, useState, type RefObject } from 'react'
import type { BrowserDemoAssistant } from '@/lib/browser-demo/chat-transport'
import type { Family } from '@/lib/kinship'
import type { SignInMethods } from '@/lib/sign-in-methods'
import type { AssistantState, Graph } from '@/lib/types'
import { ConfirmDialog } from '@/components/ui/alert-dialog'
import { lazyPart } from './lazy'
import { FRAMES } from './window-frames'
import { loadMap } from './map/load-map'
import { loadViewer } from './load-viewer'
import { CardHost } from './card-host'
import { SettingsDialog } from './settings/settings-host'
import { TieEditorHost, LinkPanelHost } from './relationship-hosts'
import { LookHost } from './look-host'
import { Waiting } from './ui/window-skeleton'
import type { CanvasHandle } from './graph-canvas'
import type { ChartScope } from './chart-scope'
import type { Panels } from './use-panels'
import type { useAssistantDock } from './panel-size'

// `rank` is the order in which they are fetched ahead, by how often they are pressed: card 1, its pages 2, search 3,
// settings 4, adding 5, print 6, history 7, review 8, map 9, assistant 10, then the rest (components/warm-windows.ts).
// The assistant's libraries are heavy and most visits never open it.
const AssistantPanel = lazyPart(() => import('./assistant-panel').then((m) => m.default), { rank: 10, name: 'assistant', frame: FRAMES.assistant })
const AssistantSetup = lazyPart(() => import('./assistant-setup').then((m) => m.default), { rank: 11, name: 'assistant', frame: FRAMES.assistant })
const PhotoDialog = lazyPart(loadViewer, { rank: 12, name: 'photo', frame: FRAMES.photo })
const QuickAdd = lazyPart(() => import('./quick-add').then((m) => m.QuickAdd), { rank: 5, name: 'add', frame: FRAMES.quickAdd })
const SearchDialog = lazyPart(() => import('./person-pickers').then((m) => m.SearchDialog), { rank: 3, name: 'search', frame: FRAMES.search })
const FamilyOverview = lazyPart(() => import('./family-overview').then((m) => m.FamilyOverview), { rank: 13, name: 'overview', frame: FRAMES.overview })
const ImportDialog = lazyPart(() => import('./import-dialog').then((m) => m.ImportDialog), { rank: 14, name: 'import', frame: FRAMES.importFile })
const HistoryPanel = lazyPart(() => import('./side-panels').then((m) => m.HistoryPanel), { rank: 7, name: 'history', frame: FRAMES.history })
const ReviewPanel = lazyPart(() => import('./review-panel').then((m) => m.ReviewPanel), { rank: 8, name: 'review', frame: FRAMES.review })
const PrintDialog = lazyPart(() => import('./print/print-dialog').then((m) => m.PrintDialog), { rank: 6, name: 'print', frame: FRAMES.print })
const TextDialog = lazyPart(() => import('./text-dialog').then((m) => m.TextDialog), { rank: 15, name: 'text', frame: FRAMES.text })
const FeatureTour = lazyPart(() => import('./feature-tour').then((m) => m.FeatureTour), { rank: 21, frame: 'none' })
export const MapView = lazyPart(() => loadMap().then((m) => m.default), { rank: 9, name: 'map', frame: FRAMES.map })

/** The map with the same mark over both waits, for its code and for its first fitted view. */
export function MapScreen({ opened, ...props }: Omit<React.ComponentProps<typeof MapView>, 'onShown'> & { opened: boolean }) {
  const [shown, setShown] = useState(false)
  const onShown = useCallback(() => setShown(true), [])
  return <>
    <MapView {...props} onShown={onShown} />
    {opened && !shown && <div className="map-wait fixed inset-0 grid place-items-center pointer-events-none"><Waiting /></div>}
  </>
}

/** The chat (or how to connect it), docked at the left. */
export function AssistantHost({ state, on, used, browserDemo, browserAssistant, panels, dock, onPath, onDirection, onBranch }: {
  state: AssistantState; on: boolean; used: boolean; browserDemo: boolean; browserAssistant?: BrowserDemoAssistant; panels: Panels
  dock: ReturnType<typeof useAssistantDock>; onPath: (path: string[] | null) => void; onDirection: (rootsBelow: boolean) => void; onBranch: React.ComponentProps<typeof AssistantPanel>['onBranch']
}) {
  if (!on || !used) return null
  const shared = { open: panels.side === 'assistant', width: dock.assistantWidth, dock: dock.docked, onWidth: dock.setDockWidth, onClose: () => panels.setSide(null) }
  if (!state.ready && !(browserDemo && browserAssistant)) return <AssistantSetup browserDemo={browserDemo} state={state} {...shared} />
  return <AssistantPanel browserAssistant={browserDemo ? browserAssistant : undefined} {...shared} onPath={onPath} onDirection={onDirection} onBranch={onBranch} />
}

export function AppWindows({ panels, mapOn, mapCard, setMapCard, focus, onDelete, showMap, canvas, scope, graph, family, focusId, familyName, providers, browserDemo, tour, endTour, t }: {
  panels: Panels; mapOn: boolean; mapCard: boolean; setMapCard: (on: boolean) => void; focus: (id: string | null) => void; onDelete: (id: string) => void; showMap: (on: boolean) => void
  canvas: RefObject<CanvasHandle | null>; scope: ChartScope; graph: Graph; family: Family; focusId: string | null; familyName: string; providers: SignInMethods; browserDemo: boolean
  tour: boolean; endTour: () => void; t: (key: string) => string
}) {
  const { side, setSide, win, close, searchHit, setSearchHit, quick, setQuick, photo, setPhoto, textOpen, setTextOpen, dropped, question, setQuestion } = panels
  const clearHit = useCallback(() => setSearchHit(null), [setSearchHit])
  const closeCard = useCallback(() => (mapOn ? setMapCard(false) : focus(null)), [mapOn, setMapCard, focus])
  return (
    <>
      {side === 'history' && <HistoryPanel onClose={() => setSide(null)} />}
      {side === 'review' && <ReviewPanel onClose={() => setSide(null)} />}
      {/* Its functions stay the same ones, so the card is not drawn again for what opens around it. */}
      <CardHost mapOn={mapOn} mapCard={mapCard} hit={searchHit} onClearHit={clearHit} onClose={closeCard} onDelete={onDelete} />
      {win === 'search' && <SearchDialog open onOpenChange={(o) => { if (!o) close('search') }} onPick={(id, hit) => { setSearchHit(hit ?? null); focus(id) }} />}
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
      {win === 'overview' && <FamilyOverview onClose={() => close('overview')} onMap={() => showMap(true)} />}
      {textOpen && <TextDialog open onOpenChange={setTextOpen} />}
      {win === 'import' && <ImportDialog open files={dropped} onOpenChange={(o) => { if (!o) close('import') }} />}
      {tour && <FeatureTour onClose={endTour} onGo={(s) => { endTour(); panels.openSettings(s) }} />}
      {win === 'print' && <PrintDialog graph={scope.shown ?? graph} whole={graph} family={family} focusId={scope.rootId ?? focusId} onClose={() => close('print')} />}
      <ConfirmDialog open={!!question} title={question?.text} note={question?.note} action={question?.action ?? ''} cancel={t('Cancel')} tone={question?.plain ? 'plain' : 'danger'} onAnswer={(yes) => { question?.resolve(yes); setQuestion(null) }} />
      {/* Relationship lines (genogram ties): the one editor the card, the chart's bars and an Alt-drag open. */}
      <TieEditorHost />
      <LinkPanelHost /><LookHost />
      {win === 'settings' && <SettingsDialog open initial={panels.settingsAt} browserDemo={browserDemo} onOpenChange={(o) => { if (!o) close('settings') }} familyName={familyName} providers={providers} onText={() => setTextOpen(true)} />}
    </>
  )
}
