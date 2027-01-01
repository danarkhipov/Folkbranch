'use client'
// The frame of the app: its bars, the chart or the map, and what stands on an empty archive. Split from family-app.tsx.
import { FileUp, UserPlus } from 'lucide-react'
import type { RefObject } from 'react'
import { DOCK_GAP, SHELL_ID } from '@/lib/app-box'
import type { Graph, Me } from '@/lib/types'
import { may } from '@/lib/access/policy'
import { Button } from '@/components/ui/button'
import { BackupNotice } from './backup/backup-notice'
import { UpdateBanner } from './update-banner'
import { SaveTrouble } from './save-trouble'
import { UndoKeys } from './undo-keys'
import { GraphCanvas, type CanvasHandle } from './graph-canvas'
import { GenogramLegend } from './genogram-chart'
import { FamilyPage, ScopeCaption, ViewMenu, ViewSettings } from './chart-view-menu'
import { ViewTools } from './view-tools'
import { ConnectionNotice, MainBar, AssistantEntry, BottomRow, PendingWrites, ViewBar, type Side } from './chart-bars'
import type { ChartScope } from './chart-scope'
import { sideRoom } from './use-bar-room'
import { MapScreen } from './app-windows'
import { NARROW } from './use-assistant-switch'
import type { useChartOptions } from './use-chart-options'
import type { useMapView } from './use-map-view'
import type { Panels } from './use-panels'
import type { useAssistantDock } from './panel-size'
import type { Present } from '@/lib/use-live'

export interface FrameProps {
  me: Me; t: (key: string) => string; familyName: string; graph: Graph; browserDemo: boolean; canEdit: boolean
  panels: Panels; view: ReturnType<typeof useMapView>; options: ReturnType<typeof useChartOptions>; scope: ChartScope
  dock: ReturnType<typeof useAssistantDock>; aiOn: boolean; onAssistant: () => void
  /** Which stage of the opening the app has reached (use-opening.ts). */
  come: (step: 'bar' | 'tools' | 'all') => boolean
  drawn: boolean; chartHere: boolean; opened: boolean; onChartHere: () => void
  ground: React.HTMLAttributes<HTMLDivElement>; chartScope: ChartScope; canvas: RefObject<CanvasHandle | null>
  focus: (id: string | null) => void; panelOpen: boolean; present: Present[]; navRef: RefObject<HTMLElement | null>
  barsHidden: boolean; hideBars: (hidden: boolean) => void; draftOps: number; tour: boolean
  /** What opens over the chart (app-windows.tsx): inside the shell, so it is inert with it and takes its measures. */
  children: React.ReactNode
}

export function AppFrame({ canvas, navRef, ...p }: FrameProps) {
  const { me, t, panels, view, options, scope, dock, aiOn, come, drawn, barsHidden, hideBars } = p
  const { side, setSide, win, setWin, open, openSettings } = panels
  const { mapOn, active } = view
  const extra = active === 'fan' || active === 'timeline'
  const { vw, compact, assistantWidth, docked, fullChat } = dock
  const signedIn = may(me, 'app.use')
  const barsLeft = sideRoom(side)
  const phone = vw <= 640
  const assistantButton = aiOn && <AssistantEntry open={side === 'assistant'} folded={barsHidden} onClick={p.onAssistant} />
  const whoButton = <ViewMenu scope={scope} phoneBar map={mapOn} />
  const chartTools = <ViewBar map={mapOn} compact={compact} phone={phone} folded={barsHidden} onHide={() => hideBars(true)} onOverview={() => setWin('overview')} onPrint={() => setWin('print')} overviewOpen={win === 'overview'} printOpen={win === 'print'} scope={scope} rootsBelow={options.rootsBelow} onFlip={options.flipChart} groups={options.groups} onGroups={options.pickGroups} allGroups={options.allGroups} />
  const pickSide = (next: Side) => { setWin((now) => (now === 'search' || now === 'settings' ? null : now)); if (next && window.innerWidth < NARROW) { p.focus(null); view.setMapCard(false) } setSide(next); options.setPath(null) }
  return (
    <ViewSettings hideLiving={!may(me, 'archive.download')}><div id={SHELL_ID} data-settled={p.chartHere || active !== 'tree' ? '' : undefined} className="app-shell" inert={fullChat} style={{ '--lane-left': `${barsLeft}px` } as React.CSSProperties}>
      {!p.browserDemo && <ConnectionNotice t={t} />}
      <PendingWrites t={t} />
      <UndoKeys />
      <SaveTrouble />
      {!p.browserDemo && <UpdateBanner />}
      {!p.browserDemo && may(me, 'server.manage') && win !== 'settings' && !p.tour && <BackupNotice open={() => openSettings('data')} />}
      <a href="#chart" className="skip-link bar-btn float" onClick={(e) => { e.preventDefault(); document.querySelector<HTMLElement>('.card-main')?.focus() }}>{t('Skip to the chart')}</a>
      <MainBar compact={compact} phone={phone} whoButton={whoButton} assistantButton={assistantButton} chartTools={chartTools} folded={barsHidden} onHide={() => hideBars(true)} onShow={() => hideBars(false)} guest={!signedIn} familyName={p.familyName} present={p.present} navRef={navRef} side={side} draftOps={p.draftOps} searchOpen={win === 'search'} settingsOpen={win === 'settings'} onSearch={() => open('search')} onSide={pickSide} onSettings={() => openSettings()} />
      <main id="chart" data-opening={drawn ? undefined : ''} aria-label={t('Family chart')}>
        <FamilyPage active={active} root={scope.rootId} />
        {extra ? null : mapOn ? <MapScreen opened={p.opened} card={p.panelOpen} onCard={view.setMapCard} sideOpen={!!side} root={scope.scope === 'all' ? null : scope.rootId} />
          : !come('all') ? <div className="canvas" {...p.ground} />
            : <GraphCanvas ref={canvas} opening={!drawn} calm={p.opened} onOpened={p.onChartHere} scope={p.chartScope} pathIds={options.path} groupIds={options.groupIds} panelOpen={p.panelOpen} leftInset={!fullChat && aiOn && side === 'assistant' ? (docked ? docked + DOCK_GAP : assistantWidth + 12) : 0} />}
      </main>
      {come('tools') && <ViewTools phone={phone} active={active} onChange={view.showView} onZoom={view.zoomView} folded={barsHidden}>{!extra && <ScopeCaption />}</ViewTools>}
      {come('tools') && !extra && !compact && <BottomRow left={barsLeft} onMap={mapOn} assistant={assistantButton} tools={chartTools} folded={barsHidden} />}
      {/* After the rail it stands beside, so it is placed once. */}
      {come('all') && active === 'tree' && !barsHidden && <GenogramLegend />}
      {!p.graph.persons.length && p.canEdit && <FirstPerson t={t} panels={panels} />}
      {p.children}
    </div></ViewSettings>
  )
}

/** The two ways into an empty archive. */
function FirstPerson({ t, panels }: { t: (key: string) => string; panels: Panels }) {
  const big = 'float pointer-events-auto h-12 gap-2 px-5 font-serif text-base font-normal'
  return (
    <div className="fixed inset-0 grid place-items-center pointer-events-none">
      <div className="flex flex-col items-stretch gap-2.5">
        <Button variant="ghost" size="lg" leading={UserPlus} className={big} aria-haspopup="dialog" aria-expanded={!!panels.quick} data-warm="add" onClick={() => panels.setQuick({ type: null, to: null })}>{t('First person in the archive')}</Button>
        <Button variant="ghost" size="lg" leading={FileUp} className={big} aria-haspopup="dialog" aria-expanded={panels.win === 'import'} data-warm="import" onClick={() => panels.openImport()}>{t('Load a family tree file')}</Button>
        <p className="text-center text-xs text-ink-faint">{t('GEDCOM, Gramps, Excel, CSV or text. You can also drop a file here.')}</p>
      </div>
    </div>
  )
}
