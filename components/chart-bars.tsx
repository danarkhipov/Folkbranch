'use client'
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { appRight } from '@/lib/app-box'
import { FlipVertical2, CalendarDays, ChevronRight, GitFork, Map as MapIcon, BookMarked, ClipboardCheck, EyeOff, Search, Tags } from 'lucide-react'
import { showToast, hideToast } from '@/components/ui/toast'
import { useIsMutating } from '@tanstack/react-query'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useApp } from '@/lib/client'
import { useLiveConnected, type Present } from '@/lib/use-live'
import { cn } from '@/lib/utils'
import { AssistantIcon } from './assistant-icon'
import { useUpdate } from './settings/update-notice'
import { AboutLogo } from './about-popover'
import type { ChartScope } from './chart-scope'
import { ViewMenu } from './chart-view-menu'
import { MapLayers } from './map-layers'
import { ChartLayers } from './genogram-chart'
import { setLegendOpen, useLegendOpen } from '@/lib/legend-open'
import { setLegendRight } from './legend-anchor'
import { closeLegend } from './legend-panel'
import { setRootVar, removeRootVar } from '@/lib/root-var'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { SyncIndicator } from './sync-status'
import { ActionIcon } from '@/components/ui/action-button'
import { serverUp } from '@/lib/http'

/** The folded bar holds its logo and a chevron, so it stays a small pill rather than a bare square. */
const FOLDED_WIDTH = 58

export type Side = 'history' | 'review' | 'assistant' | null

/**
 * One and the same bar narrows to a small control around its logo and opens again, so nothing is swapped and nothing jumps.
 * A width can only be animated between numbers, so it is measured first.
 */
function useFoldWidth(navRef: RefObject<HTMLElement | null>, folded: boolean) {
  const first = useRef(true)
  useLayoutEffect(() => {
    const bar = navRef.current
    if (!bar) return
    const instant = first.current
    first.current = false
    if (instant) { if (folded) bar.style.width = `${FOLDED_WIDTH}px`; return }
    if (folded) {
      bar.style.width = `${bar.offsetWidth}px`
      void bar.offsetWidth
      bar.style.width = `${FOLDED_WIDTH}px`
      return
    }
    bar.style.width = ''
    const open = bar.offsetWidth
    bar.style.width = `${FOLDED_WIDTH}px`
    void bar.offsetWidth
    bar.style.width = `${open}px`
    const done = (e: TransitionEvent) => {
      if (e.target !== bar || e.propertyName !== 'width') return
      bar.style.width = ''
      bar.removeEventListener('transitionend', done)
    }
    bar.addEventListener('transitionend', done)
    return () => bar.removeEventListener('transitionend', done)
  }, [navRef, folded])
}

export function MainBar({ compact, assistantButton, chartTools, folded, onHide, onShow, guest, familyName, present, mode, navRef, side, draftOps, searchOpen, settingsOpen, onSearch, onSide, onSettings }: { compact: boolean; assistantButton: React.ReactNode; chartTools: React.ReactNode; folded: boolean; onHide: () => void; onShow: () => void;  guest: boolean; familyName: string; present: Present[]; mode: 'full' | 'no-name' | 'compact'; navRef: RefObject<HTMLElement | null>; side: Side; draftOps: number; searchOpen: boolean; settingsOpen: boolean; onSearch: () => void; onSide: (next: Side) => void; onSettings: () => void }) {
  const { t, canEdit, me } = useApp()
  // The owner sees a dot on Settings when a newer release is out; nobody else is asked about it.
  const newer = useUpdate(me.role === 'owner').data?.newer
  const [more, setMore] = useState(false)
  const choose = (next: Side) => { setMore(false); onSide(next) }
  const actions = <>
        {!guest && canEdit && <Button variant="bar" className="relative" aria-expanded={side === 'review'} title={t('Edits to approve, unfinished cards and similar people.')} data-hint={t('Edits to approve, unfinished cards and similar people.')} aria-label={t('Review')} onClick={() => choose(side === 'review' ? null : 'review')}><ClipboardCheck size={16} /> <span className="nav-label">{t('Review')}</span>{draftOps > 0 && <span className="absolute right-1 top-1 min-w-4 rounded-full bg-rust px-1 text-center text-xs leading-4 text-white">{draftOps}</span>}</Button>}
        {!guest && <Button variant="bar" aria-expanded={side === 'history'} title={t('Who changed what. Any change can be rolled back.')} data-hint={t('Who changed what. Any change can be rolled back.')} aria-label={t('History')} onClick={() => choose(side === 'history' ? null : 'history')}><ActionIcon action="history" size={16} /> <span className="nav-label">{t('History')}</span></Button>}
  </>
  useFoldWidth(navRef, folded)
  useBottomClearance(navRef, compact ? 'main' : null)
  return (
    <>
      <nav aria-label={t('Main menu')} ref={navRef} className={cn('float main-bar fixed left-3 top-3 z-10 flex items-center p-1', mode !== 'full' && mode, folded && 'folded')}>
        <AboutLogo folded={folded} />
        <ChevronRight size={14} className="bar-open" aria-hidden="true" />
        <Button variant="bare" className="show-bars" inert={!folded} title={t('Show panels')} data-hint={t('Bring the control panels back.')} aria-label={t('Show panels')} onClick={onShow} />
        <div className="bar-rest flex items-center gap-0.5" inert={folded}>
        <span className="family-name font-serif font-medium text-base px-2.5 max-w-[220px] truncate">{familyName}</span>
        {!guest && <SyncIndicator />}
        {!compact && present.length > 0 && <span className="presence" title={`${t('In the archive now_now')}: ${present.map((o) => o.name).join(', ')}`} aria-label={`${t('In the archive now_now')}: ${present.map((o) => o.name).join(', ')}`} role="img">{present.slice(0, 3).map((o) => <span key={o.id}>{o.name.slice(0, 1).toUpperCase()}</span>)}{present.length > 3 && <span>+{present.length - 3}</span>}</span>}
        <span className="sep w-px h-5 bg-border mx-0.5" />
        <Button variant="bar" aria-haspopup="dialog" aria-expanded={searchOpen} title={t('Search people')} data-hint={t('Find someone by name and show them on the chart.')} aria-label={t('Search people')} onClick={onSearch}><Search size={16} /> <span className="nav-label">{t('Search')}</span></Button>
        {compact ? <>
          {assistantButton}
          {(!guest || chartTools) && <Popover open={more} onOpenChange={setMore}>
            <PopoverTrigger asChild>
              <Button variant="bar" className="more-trigger" aria-label={t('More')} title={t('More')}>
                <ActionIcon action="more" size={20} />
                {draftOps > 0 && <span className="size-2 rounded-full bg-rust" />}
              </Button>
            </PopoverTrigger>
            <PopoverContent side="top" sideOffset={10} className="mobile-actions w-[min(20rem,calc(100vw-16px))] p-2" aria-label={t('More')}
              onClick={event => {
                const button = (event.target as Element).closest('button')
                if (button && event.currentTarget.contains(button) && !button.hasAttribute('aria-haspopup')) setMore(false)
              }}>
              {actions}
              {chartTools}
            </PopoverContent>
          </Popover>}
        </> : actions}
        {!guest && <Button variant="bar" className="relative" aria-haspopup="dialog" aria-expanded={settingsOpen} title={t('Account, people and access, files, connections.')} data-hint={t('Account, people and access, files, connections.')} aria-label={newer ? `${t('Settings')}. ${t('A new version is out')}` : t('Settings')} onClick={onSettings}><ActionIcon action="settings" size={16} /> <span className="nav-label">{t('Settings')}</span>{newer && <span aria-hidden className="absolute right-1 top-1 size-2 rounded-full bg-[var(--accent)]" />}</Button>}
        <Button variant="bar" className="hide-bars" title={t('Hide panels')} data-hint={t('One button stays and the chart fills the screen.')} aria-label={t('Hide panels')} onClick={onHide}><EyeOff size={16} /></Button>
        {guest && <span className="nav-label px-2 text-xs text-ink-soft whitespace-nowrap">{t('Viewing by link')}</span>}
        </div>
      </nav>
    </>
  )
}

/** Only about how the chart looks; it steps aside for a panel on the left. */
export function ViewBar({ folded, onHide, onOverview, onPrint, overviewOpen, printOpen, scope, rootsBelow, onFlip, groups, onGroups, allGroups, crowded }: { folded: boolean; onHide: () => void; onOverview: () => void; onPrint: () => void; overviewOpen: boolean; printOpen: boolean; scope: ChartScope; rootsBelow: boolean; onFlip: () => void; groups: string[]; onGroups: (next: string[]) => void; allGroups: [string, number][]; crowded: boolean }) {
  const { t } = useApp()
  return (
      <div aria-label={t('Chart view')} role="toolbar" inert={folded} className={cn('float view-bar flex items-center gap-0.5 p-1', crowded && 'crowded', folded && 'folded')}>
        <Button variant="bar" title={t(rootsBelow ? 'Elders at the bottom now. Show elders on top' : 'Elders on top now. Show elders at the bottom')} aria-label={t('Flip the chart')} onClick={onFlip}><FlipVertical2 size={15} /></Button>
        <ViewMenu scope={scope} />
        {allGroups.length > 0 && (
          <Popover>
            <PopoverTrigger asChild><Button variant="bar" on={groups.length > 0} title={t('Groups')} data-hint={t('Highlight people with the chosen tags.')} aria-label={t('Groups')}><Tags size={15} />{groups.length > 0 && ` ${groups.length}`}</Button></PopoverTrigger>
            <PopoverContent side="top" align="start" className="w-56 text-sm flex flex-col gap-0.5 p-2 max-h-72 overflow-auto">
              {allGroups.map(([name, count]) => (
                <label key={name} className="flex items-center gap-2 min-h-7 px-1 rounded hover:bg-muted cursor-pointer pointer-coarse:min-h-11">
                  <Checkbox checked={groups.includes(name)} onChange={(e) => onGroups(e.target.checked ? [...groups, name] : groups.filter((g) => g !== name))} />
                  <span className="truncate flex-1">{name}</span>
                  <span className="text-ink-faint">{count}</span>
                </label>
              ))}
              {groups.length > 0 && <Button variant="bar" className="self-start mt-1" onClick={() => onGroups([])}>{t('Show everyone')}</Button>}
            </PopoverContent>
          </Popover>
        )}
        <Button variant="bar" aria-haspopup="dialog" aria-expanded={overviewOpen} title={t('Family overview')} data-hint={t('Coming dates, the family at a glance, places and archives.')} aria-label={t('Family overview')} onClick={onOverview}><CalendarDays size={15} /></Button>
        <Button variant="bar" aria-haspopup="dialog" aria-expanded={printOpen} title={t('Print or picture')} data-hint={t('On one sheet, on several sheets, or as a picture to send.')} aria-label={t('Print or picture')} onClick={onPrint}><ActionIcon action="print" size={15} /></Button>
        <Button variant="bar" className="hide-here" title={t('Hide panels')} aria-label={t('Hide panels')} onClick={onHide}><EyeOff size={15} /></Button>
      </div>
  )
}

/**
 * Edits waiting to reach the server, counted where they can be seen. Without a connection a save waits instead of
 * failing, and closing the tab then would lose it: the browser asks first.
 */
export function PendingWrites({ t }: { t: (key: string) => string }) {
  const waiting = useIsMutating()
  const [long, setLong] = useState(false)
  useEffect(() => {
    if (!waiting) return
    // A save that lands in a moment needs no word; one that waits says so.
    const timer = setTimeout(() => setLong(true), 1500)
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => { clearTimeout(timer); setLong(false); window.removeEventListener('beforeunload', warn) }
  }, [waiting])
  const text = `${t('Not saved')}: ${waiting}. ${t('Keep this page open: the edits will be sent when the connection returns')}`
  const shown = !!waiting && long
  useEffect(() => {
    if (shown) showToast({ id: 'pending-writes', variant: 'progress', text, duration: null })
    else hideToast('pending-writes')
  }, [shown, text])
  useEffect(() => () => hideToast('pending-writes'), [])
  return null
}

/**
 * The assistant has an entry of its own, not a place among the bar's tabs: just «AI» and a spark, the one button of the
 * app that wears the accent. Idle it carries a slow sheen; open it is filled and the spark turns once. It follows the
 * bars when they are hidden. Its full name is the label and the tooltip.
 */
export function AssistantEntry({ open, folded, onClick }: { open: boolean; folded: boolean; onClick: () => void }) {
  const { t } = useApp()
  return (
    <Button variant="bare" type="button" inert={folded} className={cn('bar-btn float assistant-entry', open && 'is-open', folded && 'folded')} aria-expanded={open} title={t('AI assistant')} data-hint={t('Ask about the family or ask for edits. Opens a chat.')} aria-label={t('AI assistant')} onClick={onClick}>
      <AssistantIcon /><span className="assistant-entry-label" aria-hidden="true">{t('AI')}</span>
    </Button>
  )
}

// The main bar replaces the bottom row on phones. Short landscape windows
// also use compact controls, but their main bar stays at the top.
function useBottomClearance(row: RefObject<HTMLElement | null>, placement: 'main' | 'map' | 'tree' | null) {
  useLayoutEffect(() => {
    const el = row.current
    if (!placement || !el) return
    const set = () => {
      const top = el.getBoundingClientRect().top
      const atTop = placement === 'main' && top < innerHeight / 2
      setRootVar('--bottom-bar-top', atTop ? '0px' : `${Math.max(0, Math.round(innerHeight - top))}px`)
    }
    set()
    const ro = new ResizeObserver(set)
    ro.observe(el)
    addEventListener('resize', set)
    return () => { ro.disconnect(); removeEventListener('resize', set); removeRootVar('--bottom-bar-top') }
  }, [row, placement])
}

export function BottomRow({ left, onMap, children }: { left: number; onMap?: boolean; children: React.ReactNode }) {
  const row = useRef<HTMLDivElement>(null)
  useBottomClearance(row, onMap ? 'map' : 'tree')
  return <div ref={row} className={cn('bottom-row fixed bottom-3 z-10 flex items-end gap-2', onMap && 'on-map')} style={{ left }}>{children}</div>
}

/**
 * The view's corner, bottom right, the same in the tree and on the map as on map apps: zoom in, zoom out, then tree or
 * map. Tree or map is how the whole family is shown, not one more panel, so it lives here and not in the top bar; both
 * choices show at once and the current one stays marked, arrows move between them and one Tab reaches the pair. It
 * keeps to the left of an open person card. A phone, zoomed with fingers, keeps only tree or map, top right.
 */
export function ViewTools({ phone, map, onChange, onZoom, folded, card }: { phone: boolean; map: boolean; onChange: (map: boolean) => void; onZoom: (inward: boolean) => void; folded: boolean; card: boolean }) {
  const { t } = useApp()
  const box = useRef<HTMLDivElement>(null)
  const pick = useRef<HTMLDivElement>(null)
  const [right, setRight] = useState(12)
  // An open card covers the right edge, so the corner moves to its left and follows it as it is resized.
  useLayoutEffect(() => {
    let panel: HTMLElement | null = null, ro: ResizeObserver | null = null, raf = 0, tries = 0
    // The card stands 12 px from the right edge, so its width is all that is needed (and a width does not change as the card slides in).
    const set = () => setRight(panel && !matchMedia('(max-width: 640px)').matches && !panel.classList.contains('full') ? panel.offsetWidth + 20 : 12)
    // The card is loaded on demand and may come a few frames after it is asked for.
    // Once found, its size is read when the observer reports it, after the page is laid out: reading it here would lay the page out first.
    const find = () => {
      panel = card ? document.querySelector<HTMLElement>('aside.panel') : null
      if (panel) { ro = new ResizeObserver(set); ro.observe(panel); return }
      if (card && tries++ < 60) raf = requestAnimationFrame(find)
      set()
    }
    find()
    const late = setTimeout(() => { if (!panel) { cancelAnimationFrame(raf); find() } }, 400)
    addEventListener('resize', set)
    return () => { ro?.disconnect(); cancelAnimationFrame(raf); clearTimeout(late); removeEventListener('resize', set) }
  }, [card])
  // The map's timeline keeps clear of the corner: the room it takes with its gap is published, none while hidden.
  useLayoutEffect(() => {
    const el = box.current!
    const set = () => {
      const shown = !folded && getComputedStyle(el).position === 'fixed'
      setRootVar('--view-tools-w', shown && !matchMedia('(max-width: 640px)').matches ? `${el.offsetWidth + 8}px` : '0px')
      setRootVar('--view-tools-h', shown ? `${el.offsetHeight + 8}px` : '0px')
    }
    set()
    const ro = new ResizeObserver(set)
    ro.observe(el)
    addEventListener('resize', set)
    return () => { ro.disconnect(); removeEventListener('resize', set); removeRootVar('--view-tools-w'); removeRootVar('--view-tools-h') }
  }, [folded])
  // The legend panel opens to the left of the rail, wherever the rail is: its distance from the edge is published.
  useLayoutEffect(() => {
    const el = box.current!
    const set = () => setLegendRight(Math.round(appRight() - el.getBoundingClientRect().left) + 8)
    // The observer reports once as it starts, after the page is laid out; reading here, as the card is just in, would lay it out first.
    const ro = new ResizeObserver(set)
    ro.observe(el)
    addEventListener('resize', set)
    return () => { ro.disconnect(); removeEventListener('resize', set) }
  }, [right, map])
  useEffect(() => () => setLegendRight(null), [])
  const options = [[false, t('Tree'), t('Back to the family tree.')], [true, t('Map'), t('Who lived where, year by year.')]] as const
  const keys = (e: React.KeyboardEvent) => {
    const next = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? true : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? false : null
    if (next === null) return
    e.preventDefault()
    if (next !== map) onChange(next)
    pick.current?.querySelectorAll<HTMLButtonElement>('[role=radio]')[next ? 1 : 0]?.focus()
  }
  return (
    <div ref={box} inert={folded} className={cn('float view-tools fixed bottom-3 z-10 flex flex-col p-1', folded && 'folded')} style={{ right }}>
      {map ? <MapLayers phone={phone} /> : <ChartLayers phone={phone} />}
      <LegendButton map={map} />
      <span className="mx-1 my-1 h-px bg-border" aria-hidden />
      <Button variant="bar" className="view-zoom" title={t('Zoom in_near')} data-hint={t('Show people larger.')} aria-label={t('Zoom in_near')} onClick={() => onZoom(true)}><ActionIcon action="zoomIn" size={16} /></Button>
      <Button variant="bar" className="view-zoom" title={t('Zoom out_far')} data-hint={t('Fit more people on screen.')} aria-label={t('Zoom out_far')} onClick={() => onZoom(false)}><ActionIcon action="zoomOut" size={16} /></Button>
      <span className="view-zoom mx-1 my-1 h-px bg-border" aria-hidden />
      <div ref={pick} role="radiogroup" aria-label={t('How to show')} onKeyDown={keys} className="flex flex-col gap-0.5">
        {options.map(([on, label, hint]) => (
          <Button key={label} variant="bar" icon role="radio" aria-label={label} aria-checked={map === on} tabIndex={map === on ? 0 : -1} title={hint} data-hint={hint} on={map === on} onClick={() => { if (map !== on) onChange(on) }}>
            {on ? <MapIcon size={16} /> : <GitFork size={16} className="rotate-180" />}
          </Button>
        ))}
      </div>
    </div>
  )
}

/**
 * The legend's one button, on the rail under the layers, the same on the chart and on the map. It opens the legend
 * beside the rail and closes it again.
 */
function LegendButton({ map }: { map: boolean }) {
  const { t } = useApp()
  const view = map ? 'map' : 'chart'
  const open = useLegendOpen(view)
  return (
    <Button variant="bar" icon className="legend-toggle" on={open} aria-label={t('Legend_panel')} aria-expanded={open} aria-controls="view-legend"
      title={open ? t('Fold the legend') : t('Show the legend')} data-hint={map ? t('What the marks on the map mean') : t('What the lines, rings and colors mean.')} onClick={() => setLegendOpen(view, !open)} onKeyDown={(e) => { if (e.key === 'Escape' && open) { e.stopPropagation(); closeLegend(view) } }}>
      <BookMarked size={16} />
    </Button>
  )
}

/** Says so when the server cannot be reached, so nobody types into a chart that will not save. */
export function ConnectionNotice({ t }: { t: (key: string) => string }) {
  const [down, setDown] = useState(false)
  const live = useLiveConnected()
  useEffect(() => {
    const check = () => document.hidden ? undefined : serverUp().then((up) => setDown(!up))
    // An open live line already proves the server is there, so it is asked only while that line is down.
    const timer = live ? undefined : setInterval(check, 15_000)
    window.addEventListener('online', check)
    window.addEventListener('offline', check)
    return () => {
      clearInterval(timer)
      window.removeEventListener('online', check)
      window.removeEventListener('offline', check)
    }
  }, [live])
  const shown = down && !live
  const text = t('Cannot reach the server. The chart is as last loaded, and new edits may not save')
  useEffect(() => {
    if (shown) showToast({ id: 'connection', variant: 'error', text, duration: null })
    else hideToast('connection')
  }, [shown, text])
  useEffect(() => () => hideToast('connection'), [])
  return null
}
