'use client'
import { SelectionActions } from '@/components/ui/selection-actions'
import { may } from '@/lib/access/policy'
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type RefObject } from 'react'
import { appHeight } from '@/lib/app-box'
import { useBarMode, type Side } from './use-bar-room'
import { FlipVertical2, CalendarDays, ChevronsRight, ClipboardCheck, Palette, Eye, EyeOff, Search, Tags } from 'lucide-react'
import { showToast, hideToast } from '@/components/ui/toast'
import { onlineManager, useIsMutating } from '@tanstack/react-query'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useApp, useT } from '@/lib/client'
import { type Present } from '@/lib/use-live'
import { cn } from '@/lib/utils'
import { AssistantIcon } from './assistant-icon'
import { useUpdate } from './settings/update-notice'
import { AboutLogo, AboutRow } from './about-popover'
import type { ChartScope } from './chart-scope'
import { ViewMenu } from './chart-view-menu'
import { openLook, useLookOpen } from './look-host'
import { RowLabel } from './row-label'
import { useLegendRight } from './legend-anchor'
import { setRootVar, removeRootVar } from '@/lib/root-var'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { SyncIndicator, SyncRow, syncBadgeKind, useSyncState } from './sync-status'
import { ActionIcon } from '@/components/ui/action-button'
import { isRestarting, subscribeRestarting } from '@/lib/sync/restarting'
import { percent, subscribeUploads, unseenUploads } from '@/lib/upload'

/** The folded bar holds its logo and a chevron, so it stays a small pill rather than a bare square. */
const foldedWidth = () => matchMedia('(pointer: coarse)').matches ? 84 : 80

export type { Side } from './use-bar-room'

/**
 * One and the same bar narrows to a small control around its logo and opens again, so nothing is swapped and nothing jumps.
 * A width can only be animated between numbers, so it is measured first.
 */
function useFoldWidth(navRef: RefObject<HTMLElement | null>, folded: boolean) {
  const first = useRef(true)
  useLayoutEffect(() => {
    const bar = navRef.current
    if (!bar) return
    const width = foldedWidth()
    const instant = first.current
    first.current = false
    if (instant) { if (folded) bar.style.width = `${width}px`; return }
    if (folded) {
      bar.style.width = `${bar.offsetWidth}px`
      void bar.offsetWidth
      bar.style.width = `${width}px`
      return
    }
    bar.style.width = ''
    const open = bar.offsetWidth
    bar.style.width = `${width}px`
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

/**
 * The More menu and its button, on a phone. The button carries what the bar's own save indicator would say (a phone's bar has
 * no room for it): nothing when all is saved, a faint ring while saving, a dot when changes wait, a red mark when someone must
 * act. The first row of the menu says it in words.
 */
function PhoneMore({ open, onOpen, newer, children }: { open: boolean; onOpen: (open: boolean) => void; newer: boolean; children: React.ReactNode }) {
  const t = useT()
  const st = useSyncState()
  const kind = syncBadgeKind(st)
  const label = kind ? `${t('More')}. ${st.text}` : newer ? `${t('More')}. ${t('A new version is out')}` : t('More')
  return (
    <>
      {st.canEdit && <span role="status" aria-live="polite" className="sr-only">{st.said}</span>}
      <Popover surface="main" open={open} onOpenChange={onOpen}>
        <PopoverTrigger asChild>
          <Button variant="bar" className="more-trigger relative" data-sync-badge={kind ?? undefined} aria-label={label} title={label}>
            <ActionIcon action="more" size={22} />
            {kind ? <span className="bar-badge" data-kind={kind} aria-hidden>{kind === 'trouble' ? '!' : null}</span> : newer && <span className="bar-badge" data-kind="on" aria-hidden />}
          </Button>
        </PopoverTrigger>
        <PopoverContent listTitle={t('More')} side="top" sideOffset={10} size="lg" className="mobile-actions p-2" aria-label={t('More')}
          onClick={event => {
            const button = (event.target as Element).closest('button')
            if (button && event.currentTarget.contains(button) && !button.hasAttribute('aria-haspopup')) onOpen(false)
          }}>
          {st.canEdit && <SyncRow st={st} />}
          {children}
        </PopoverContent>
      </Popover>
    </>
  )
}

export function MainBar({ compact, phone, assistantButton, chartTools, whoButton, folded, onHide, onShow, guest, familyName, present, navRef, side, draftOps, searchOpen, settingsOpen, onSearch, onSide, onSettings }: { compact: boolean; phone: boolean; assistantButton: React.ReactNode; chartTools: React.ReactNode; whoButton: React.ReactNode; folded: boolean; onHide: () => void; onShow: () => void;  guest: boolean; familyName: string; present: Present[]; navRef: RefObject<HTMLElement | null>; side: Side; draftOps: number; searchOpen: boolean; settingsOpen: boolean; onSearch: () => void; onSide: (next: Side) => void; onSettings: () => void }) {
  const { t, canEdit, me } = useApp()
  const mode = useBarMode()
  // The owner sees a dot on Settings when a newer release is out; nobody else is asked about it.
  const newer = useUpdate(may(me, 'server.manage')).data?.newer
  const [more, setMore] = useState(false)
  const choose = (next: Side) => { setMore(false); onSide(next) }
  const review = !guest && canEdit && <Button variant="bar" className="relative" aria-expanded={side === 'review'} aria-controls="side-review" title={t('Edits to approve, unfinished cards and similar people.')} data-hint={t('Edits to approve, unfinished cards and similar people.')} aria-label={t('Review')} data-warm="review" onClick={() => choose(side === 'review' ? null : 'review')}><ClipboardCheck size={phone ? 18 : 16} /> <span className="nav-label">{t('Review')}</span>{draftOps > 0 && <span className={phone ? 'bar-badge' : 'absolute right-1 top-1 min-w-4 rounded-full bg-rust px-1 text-center text-xs leading-4 text-white'} data-kind={phone ? 'count' : undefined}>{draftOps}</span>}</Button>
  const historyButton = (inMenu: boolean) => !guest && <Button variant="bar" aria-expanded={side === 'history'} aria-controls="side-history" title={t('Who changed what. Any change can be rolled back.')} data-hint={t('Who changed what. Any change can be rolled back.')} aria-label={t('History')} data-warm="history" onClick={() => choose(side === 'history' ? null : 'history')}><ActionIcon action="history" size={phone && !inMenu ? 18 : 16} /> <span className="nav-label">{t('History')}</span></Button>
  const settingsButton = (inMenu: boolean) => !guest && <Button variant="bar" className="relative" aria-haspopup="dialog" aria-expanded={settingsOpen} title={t('Account, people and access, files, connections.')} data-hint={t('Account, people and access, files, connections.')} aria-label={newer ? `${t('Settings')}. ${t('A new version is out')}` : t('Settings')} data-warm="settings" onClick={() => { if (inMenu) setMore(false); onSettings() }}><ActionIcon action="settings" size={inMenu ? 16 : phone ? 18 : 16} /> <span className="nav-label">{t('Settings')}</span>{newer && <span aria-hidden className={inMenu ? 'bar-badge in-row' : 'absolute right-1 top-1 size-2 rounded-full bg-[var(--accent)]'} data-kind={inMenu ? 'on' : undefined} />}</Button>
  const actions = <>{review}{historyButton(false)}</>
  useFoldWidth(navRef, folded)
  useLayoutEffect(() => {
    const bar = navRef.current
    if (!bar) return
    const measure = () => {
      const box = bar.getBoundingClientRect()
      setRootVar('--main-bar-bottom', `${Math.ceil(box.bottom + 8)}px`)
    }
    const observer = new ResizeObserver(measure)
    observer.observe(bar)
    addEventListener('resize', measure)
    measure()
    return () => { observer.disconnect(); removeEventListener('resize', measure); removeRootVar('--main-bar-bottom') }
  }, [navRef, compact])
  useBottomClearance(navRef, compact ? 'main' : null)

  // A phone: five places in a row, the assistant in the middle, two on each side; nothing else is in the bar (no logo, no save
  // indicator: the logo's card is a row of the menu, saving shows on the More button). The family filter stays in the same slot on the map.
  // Readers get History or Settings in the place of Review.
  type Place = 'who' | 'review' | 'history' | 'settings' | null
  const left2: Place = whoButton ? 'who' : !guest ? 'history' : null
  const right1: Place = !guest && canEdit ? 'review' : !guest ? (left2 === 'history' ? 'settings' : 'history') : null
  const inBar = (place: Place) => place !== null && (left2 === place || right1 === place)
  const piece = (place: Place) => place === 'who' ? whoButton : place === 'review' ? review : place === 'history' ? historyButton(false) : place === 'settings' ? settingsButton(false) : null
  const search = <Button variant="bar" aria-haspopup="dialog" aria-expanded={searchOpen} title={t('Search people')} data-hint={t('Find someone by name and show them on the chart.')} aria-label={t('Search people')} data-warm="search" onClick={onSearch}><Search size={phone ? 18 : 16} /> <span className="nav-label">{t('Search')}</span></Button>
  const slot = (n: number, node: React.ReactNode, name: string) => node ? <div className="bar-slot" style={{ gridColumn: n }} data-slot-name={name}>{node}</div> : null
  // Hiding the panels frees nothing on a phone (the bar stays), so the menu has no such row; the chart's own tools come first, then the account's.
  const account = !guest && (!inBar('history') || !inBar('settings'))
  const phoneMenu = <>
    {chartTools}
    {chartTools && account && <span className="menu-sep" aria-hidden />}
    {!inBar('history') && historyButton(true)}
    {!inBar('settings') && settingsButton(true)}
    <span className="menu-sep" aria-hidden />
    <AboutRow />
  </>
  const ai = !!assistantButton
  return (
    <>
      <nav aria-label={t('Main menu')} ref={navRef} className={cn('float main-bar fixed left-3 top-3 z-10 flex items-center p-1', mode !== 'full' && mode, folded && 'folded', phone && 'phone-bar', phone && (ai ? 'with-ai' : 'no-ai'))}>
        {!phone && <AboutLogo folded={folded} />}
        {phone ? <Eye size={20} className="bar-open" aria-hidden="true" /> : <ChevronsRight size={17} strokeWidth={2.25} className="bar-open" aria-hidden="true" />}
        <Button variant="bare" className="show-bars" inert={!folded} title={t('Show panels')} data-hint={t('Bring the control panels back.')} aria-label={t('Show panels')} onClick={onShow} />
        <div className="bar-rest flex items-center gap-0.5" inert={folded}>
        {phone ? <>
          {slot(1, search, 'search')}
          {slot(2, piece(left2), 'left')}
          {ai && slot(3, assistantButton, 'assistant')}
          {slot(ai ? 4 : 3, piece(right1), 'right')}
          {slot(ai ? 5 : 4, <PhoneMore open={more} onOpen={setMore} newer={!!newer}>{phoneMenu}</PhoneMore>, 'more')}
        </> : <>
        <span className="family-name font-serif font-medium text-base px-2.5 max-w-[220px] truncate">{familyName}</span>
        {!guest && <SyncIndicator />}
        {!compact && present.length > 0 && <span className="presence" title={`${t('In the archive now_now')}: ${present.map((o) => o.name).join(', ')}`} aria-label={`${t('In the archive now_now')}: ${present.map((o) => o.name).join(', ')}`} role="img">{present.slice(0, 3).map((o) => <span key={o.id}>{o.name.slice(0, 1).toUpperCase()}</span>)}{present.length > 3 && <span>+{present.length - 3}</span>}</span>}
        <span className="sep w-px h-5 bg-border mx-0.5" />
        {search}
        {compact ? <>
          {assistantButton}
          {(!guest || chartTools) && <Popover surface="main" open={more} onOpenChange={setMore}>
            <PopoverTrigger asChild>
              <Button variant="bar" className="more-trigger" aria-label={t('More')} title={t('More')}>
                <ActionIcon action="more" size={20} />
                {draftOps > 0 && <span className="size-2 rounded-full bg-rust" />}
              </Button>
            </PopoverTrigger>
            <PopoverContent listTitle={t('More')} side="top" sideOffset={10} size="lg" className="mobile-actions p-2" aria-label={t('More')}
              onClick={event => {
                const button = (event.target as Element).closest('button')
                if (button && event.currentTarget.contains(button) && !button.hasAttribute('aria-haspopup')) setMore(false)
              }}>
              {actions}
              {chartTools}
            </PopoverContent>
          </Popover>}
        </> : actions}
        {settingsButton(false)}
        <Button variant="bar" className="hide-bars" title={t('Hide panels')} data-hint={t('One button stays and the chart fills the screen.')} aria-label={t('Hide panels')} onClick={onHide}><EyeOff size={16} /></Button>
        {guest && <span className="nav-label px-2 text-xs text-ink-soft whitespace-nowrap">{t('Viewing by link')}</span>}
        </>}
        </div>
      </nav>
    </>
  )
}

/** Only about how the chart looks; it steps aside for a panel on the left. On a phone, who to show is on the bar and the panels are not hidden. On the map (`map`) only what still means something there stays: the family overview and print or picture of the chart. */
export function ViewBar({ phone, map, compact, folded, onHide, onOverview, onPrint, overviewOpen, printOpen, scope, rootsBelow, onFlip, groups, onGroups, allGroups }: { phone?: boolean; map?: boolean; compact?: boolean; folded: boolean; onHide: () => void; onOverview: () => void; onPrint: () => void; overviewOpen: boolean; printOpen: boolean; scope: ChartScope; rootsBelow: boolean; onFlip: () => void; groups: string[]; onGroups: (next: string[]) => void; allGroups: [string, number][] }) {
  const { t, me } = useApp()
  const lookOpen = useLookOpen()
  return (
      <div aria-label={t('Chart view')} role="toolbar" inert={folded} className={cn('float view-bar flex items-center gap-0.5 p-1', folded && 'folded')}>
        {!map && <Button variant="bar" title={t(rootsBelow ? 'Elders at the bottom now. Show elders on top' : 'Elders on top now. Show elders at the bottom')} aria-label={t('Flip the chart')} onClick={onFlip}><FlipVertical2 size={15} /><RowLabel on={rootsBelow}>{t('Flip the chart')}</RowLabel></Button>}
        {!phone && <ViewMenu scope={scope} map={map} />}
        {!map && allGroups.length > 0 && (
          <Popover surface="bottom">
            <PopoverTrigger asChild><Button variant="bar" on={groups.length > 0} title={t('Groups')} data-hint={t('Highlight people with the chosen tags.')} aria-label={t('Groups')}><Tags size={15} /><RowLabel>{t('Groups')}</RowLabel>{groups.length > 0 && <span className="group-count">{groups.length}</span>}</Button></PopoverTrigger>
            <PopoverContent size="md" side="top" align="start" collisionPadding={8} className="flex max-h-[min(22rem,var(--radix-popover-content-available-height))] flex-col overflow-hidden p-0 text-sm">
              <div className="shrink-0 border-b px-3 py-1">
                <SelectionActions count={groups.length} total={allGroups.length} onAll={() => onGroups(allGroups.map(([name]) => name))} onClear={() => onGroups([])} />
              </div>
              <div className="min-h-0 overflow-auto overscroll-contain p-2">
              {allGroups.map(([name, count]) => (
                <label key={name} className="flex items-center gap-2 min-h-7 px-1 rounded hover:bg-muted cursor-pointer pointer-coarse:min-h-11">
                  <Checkbox checked={groups.includes(name)} onChange={(e) => onGroups(e.target.checked ? [...groups, name] : groups.filter((g) => g !== name))} />
                  <span className="truncate flex-1">{name}</span>
                  <span className="text-ink-faint">{count}</span>
                </label>
              ))}
              </div>
            </PopoverContent>
          </Popover>
        )}
        {!map && may(me, 'settings.edit') && <Button variant="bar" className="look-btn" aria-haspopup="dialog" aria-expanded={lookOpen} title={t('Lines, portraits and paper: how the chart looks for the whole family.')} aria-label={t('Chart style')} data-warm="look" onClick={() => openLook()}><Palette size={15} /><RowLabel>{t('Chart style')}</RowLabel></Button>}
        {(!map || compact) && <Button variant="bar" aria-haspopup="dialog" aria-expanded={overviewOpen} title={t('Family overview')} data-hint={t('Coming dates, the family at a glance, places and archives.')} aria-label={t('Family overview')} data-warm="overview" onClick={onOverview}><CalendarDays size={15} /><RowLabel>{t('Family overview')}</RowLabel></Button>}
        {(!map || compact) && <Button variant="bar" aria-haspopup="dialog" aria-expanded={printOpen} title={t('Print or picture')} data-hint={t('On one sheet, on several sheets, or as a picture to send.')} aria-label={t('Print or picture')} data-warm="print" onClick={onPrint}><ActionIcon action="print" size={15} /><RowLabel>{t('Print or picture')}</RowLabel></Button>}
        {!phone && !map && <Button variant="bar" className="hide-here" title={t('Hide panels')} aria-label={t('Hide panels')} onClick={onHide}><EyeOff size={15} /><RowLabel>{t('Hide panels')}</RowLabel></Button>}
      </div>
  )
}

/**
 * Saves still on their way, counted where they can be seen. Without a connection a save waits instead of failing, and
 * closing the tab then would lose it: the browser asks first. "Will be sent when the connection returns" is said only when
 * there is no connection; on a slow one it is simply still saving. A file on its way shows its own progress (in its
 * gallery, or here once that is closed).
 */
export function PendingWrites({ t }: { t: (key: string) => string }) {
  const waiting = useIsMutating()
  const saves = useIsMutating({ predicate: (m) => m.options.mutationKey?.[0] !== 'upload' })
  const online = useSyncExternalStore((fn) => onlineManager.subscribe(fn), () => onlineManager.isOnline(), () => true)
  const restarting = useSyncExternalStore(subscribeRestarting, isRestarting, () => false)
  const unseen = useSyncExternalStore(subscribeUploads, unseenUploads, unseenUploads)[0]
  const cut = !online || restarting
  const count = cut ? waiting : saves
  const [long, setLong] = useState(false)
  useEffect(() => {
    if (!waiting) return
    // A save that lands in a moment needs no word; one that waits says so.
    const timer = setTimeout(() => setLong(true), 1500)
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => { clearTimeout(timer); setLong(false); window.removeEventListener('beforeunload', warn) }
  }, [waiting])
  const text = cut
    ? `${t('Not saved')}: ${count}. ${t('Keep this page open: the edits will be sent when the connection returns')}`
    : `${t('Still saving')}: ${count}. ${t('Keep this page open')}`
  const shown = !!count && long
  useEffect(() => {
    if (shown) showToast({ id: 'pending-writes', variant: 'progress', text, duration: null })
    else hideToast('pending-writes')
  }, [shown, text])
  const upload = unseen ? `${t('Uploading photo')}${unseen.count > 1 ? ` ${unseen.index} ${t('of')} ${unseen.count}` : ''}: ${percent(unseen)}%` : ''
  useEffect(() => {
    if (upload) showToast({ id: 'uploading', variant: 'progress', text: upload, actions: [{ label: t('Cancel'), run: () => unseenUploads()[0]?.cancel() }], duration: null })
    else hideToast('uploading')
  }, [upload]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { hideToast('pending-writes'); hideToast('uploading') }, [])
  return null
}

/**
 * The assistant has an entry of its own, not a place among the bar's tabs: just «AI» and a spark, the one button of the
 * app that wears the accent. Idle it carries a slow sheen; open it is filled and the spark turns once. It follows the
 * bars when they are hidden. Its full name is the label and the tooltip.
 */
export function AssistantEntry({ open, folded, onClick }: { open: boolean; folded: boolean; onClick: () => void }) {
  const t = useT()
  return (
    <Button variant="bare" type="button" inert={folded} className={cn('bar-btn float assistant-entry', open && 'is-open', folded && 'folded')} aria-expanded={open} aria-controls="assistant-panel" title={t('AI assistant')} data-hint={t('Ask about the family or ask for edits. Opens a chat.')} aria-label={t('AI assistant')} data-warm="assistant" onClick={onClick}>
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
      const atTop = placement === 'main' && top < appHeight() / 2
      setRootVar('--bottom-bar-top', atTop ? '0px' : `${Math.max(0, Math.round(appHeight() - top))}px`)
    }
    set()
    const ro = new ResizeObserver(set)
    ro.observe(el)
    addEventListener('resize', set)
    return () => { ro.disconnect(); removeEventListener('resize', set); removeRootVar('--bottom-bar-top') }
  }, [row, placement])
}

/**
 * The row stands in a lane that ends where the rail begins, wherever the rail is (an open card moves it left). When the
 * chart's own buttons do not fit the lane, they fold into one button that opens them above it (globals.css decides, by the
 * lane's width). The row itself is only as wide as its buttons: tips and bars keep clear of it, not of the whole lane.
 */
export function BottomRow({ left, onMap, assistant, tools, folded }: { left: number; onMap?: boolean; assistant: React.ReactNode; tools: React.ReactNode; folded: boolean }) {
  const t = useT()
  const row = useRef<HTMLDivElement>(null)
  useBottomClearance(row, onMap ? 'map' : 'tree')
  const right = useLegendRight()
  const [unfolded, setUnfolded] = useState(false)
  return (
    <div className={cn('bottom-lane fixed bottom-3 z-10', onMap && 'on-map')} style={{ left, right }}>
    <div ref={row} className={cn('bottom-row flex w-fit items-end gap-2', onMap && 'on-map')}>
      {assistant}
      {tools}
      {tools && <Popover surface="bottom" open={unfolded} onOpenChange={setUnfolded}>
        <PopoverTrigger asChild>
          <Button variant="bar" className={cn('float view-fold', folded && 'folded')} inert={folded} aria-label={t('Chart view')} title={t('Chart view')}><ActionIcon action="more" size={20} /></Button>
        </PopoverTrigger>
        <PopoverContent side="top" align="end" collisionPadding={8} sideOffset={8} size="auto" className="mobile-actions p-1" aria-label={t('Chart view')}
          onClick={event => {
            // A button that opens a menu or list of its own (it has a state) leaves this one open; any other has done its work.
            const button = (event.target as Element).closest('button')
            if (button && event.currentTarget.contains(button) && !button.hasAttribute('data-state')) setUnfolded(false)
          }}>
          {tools}
        </PopoverContent>
      </Popover>}
    </div>
    </div>
  )
}

export { ConnectionNotice } from './connection-notice'
