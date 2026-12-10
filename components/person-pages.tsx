'use client'
// The Biography tab: a person's pages the way writing apps with many pages keep them (Notion, Google Docs' tabs, Apple Notes).
// Wide enough (an expanded card, or a wide one), it has two panes: the tree of pages on the left, always in sight, and the open
// page on the right. Narrow, it is one pane at a time: the list of pages, and the page with a way back to the list and the path
// to it. Either way the text stands in a reading column of its own width and never stretches across a wide card.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, ArrowRight, BookOpen, FilePlus2, History, List, PanelLeftClose, PanelLeftOpen, Plus, Search, TableOfContents } from 'lucide-react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { api, useApp } from '@/lib/client'
import { announceRebase } from '@/lib/autosave'
import { cn } from '@/lib/utils'
import { ancestors, flatten, isWithin, rootPage, type Heading, type Placement } from '@/lib/page-tree'
import { type PageMeta, type Person } from '@/lib/types'
import { PageTree, type PageActions } from './page-tree'
import { PageCrumbs } from './page-crumbs'
import { PageIcon } from './page-icon'
import { goToHeading, Outline, useActiveHeading } from './page-index'
import { PanelEdge, useStoredSize } from './panel-size'
import { sync } from '@/lib/sync'
import { usePendingIds } from '@/lib/sync/react'

const PageEditor = dynamic(() => import('./page-editor'), { ssr: false, loading: () => <div className="h-40" /> })

const NONE: Heading[] = []
const TREE_HOME = 248
/** Narrower than this, two panes would squeeze the text: one pane at a time. */
const ROOM_FOR_TWO = 720
/** A rail at least this wide has room for the date of each page's last change. */
const ROOM_FOR_DATES = 300
/** With this many pages, the list offers a field to find one. */
const FIND_FROM = 6

type View = 'list' | 'page'
type Place = { id: string | null; view: View }

// Where each person's biography was left, in this browser: the page, and whether the list or the page was in front.
const LAST = (personId: string) => `pages-last:${personId}`
function readLast(personId: string): Partial<Place> {
  try {
    const v = JSON.parse(localStorage.getItem(LAST(personId)) ?? 'null')
    return v && typeof v === 'object' ? { id: typeof v.id === 'string' ? v.id : null, view: v.view === 'list' ? 'list' : v.view === 'page' ? 'page' : undefined } : {}
  } catch {
    return {}
  }
}
function writeLast(personId: string, place: Place) {
  try { localStorage.setItem(LAST(personId), JSON.stringify(place)) } catch {}
}

function IconButton({ label, pressed, onClick, children, className }: { label: string; pressed?: boolean; onClick?: () => void; children: React.ReactNode; className?: string }) {
  return (
    <button
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      onClick={onClick}
      className={cn('grid size-7 flex-none place-items-center rounded-md text-ink-soft hover:bg-muted hover:text-ink aria-pressed:bg-accent aria-pressed:text-ink [@media(pointer:coarse)]:size-9', className)}
    >{children}</button>
  )
}

/** A ref that also tells the element's width, known before the first paint, so the layout does not jump from one pane to two. */
function useMeasured() {
  const ref = useRef<HTMLDivElement | null>(null)
  const [el, setEl] = useState<HTMLDivElement | null>(null)
  const [width, setWidth] = useState(0)
  const attach = useCallback((node: HTMLDivElement | null) => { ref.current = node; setEl(node) }, [])
  useLayoutEffect(() => {
    if (!el) return
    // eslint-disable-next-line react-hooks/set-state-in-effect -- measured before paint on purpose, so the layout does not jump
    setWidth(el.getBoundingClientRect().width)
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width))
    ro.observe(el)
    return () => ro.disconnect()
  }, [el])
  return { ref, attach, width }
}

/** The new page nobody has typed in yet, kept where a closing card can still reach it. */
function useUntouched() {
  const held = useRef<{ id: string; back: Place } | null>(null)
  return useMemo(() => ({ get: () => held.current, set: (v: { id: string; back: Place } | null) => { held.current = v } }), [])
}

/** The list of pages: a heading with the count, a way to find a page and to see the latest changed first, and the tree. */
function Overview({ pages, selected, actions, rail, dates, onHide }: { pages: PageMeta[]; selected?: string; actions: PageActions; rail: boolean; dates: boolean; onHide?: () => void }) {
  const { t, canEdit } = useApp()
  const [query, setQuery] = useState('')
  const [order, setOrder] = useStoredSize('pages-order', 0, (n) => (n === 1 ? 1 : 0))
  const recent = order === 1
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className={cn('flex h-10 flex-none items-center gap-0.5', rail ? 'ps-3 pe-1.5' : 'px-3')}>
        <h2 className={cn('min-w-0 flex-1 truncate', rail ? 'text-xs font-medium text-ink-faint' : 'text-sm font-medium text-ink')}>
          {t('Pages')} <span className="ps-0.5 text-xs font-normal text-ink-faint tabular-nums">{pages.length}</span>
        </h2>
        <IconButton label={t('Recently changed')} pressed={recent} onClick={() => setOrder(recent ? 0 : 1)}><History size={15} /></IconButton>
        {canEdit && <IconButton label={t('New page')} onClick={() => actions.add()}><Plus size={16} /></IconButton>}
        {onHide && <IconButton label={t('Hide the page list')} onClick={onHide}><PanelLeftClose size={15} /></IconButton>}
      </div>
      {pages.length >= FIND_FROM && (
        <label className={cn('relative block flex-none pb-1.5', rail ? 'px-1.5' : 'px-2')}>
          <Search size={14} aria-hidden className="pointer-events-none absolute start-4 top-[calc(50%-3px)] -translate-y-1/2 text-ink-faint" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape' && query) { e.preventDefault(); e.stopPropagation(); setQuery('') }
              // Down from the field goes into the list.
              if (e.key === 'ArrowDown') { e.preventDefault(); e.currentTarget.closest('[data-pages-overview]')?.querySelector<HTMLElement>('[role=treeitem]')?.focus() }
            }}
            placeholder={t('Find a page')}
            aria-label={t('Find a page')}
            className="h-8 w-full rounded-md border border-transparent bg-muted ps-8 pe-2 text-sm text-ink outline-none placeholder:text-ink-faint focus:border-border focus:bg-card"
          />
        </label>
      )}
      <div className={cn('flex min-h-0 flex-1 flex-col overflow-auto pb-2', rail ? 'px-1.5' : 'px-2')}>
        <PageTree pages={pages} selected={selected} actions={actions} label={t('Pages')} query={query} order={recent ? 'recent' : 'tree'} dates={dates} />
        {!!query.trim() && !pages.some((p) => (p.title || t('Untitled')).toLowerCase().includes(query.trim().toLowerCase())) && (
          <p className="px-2 py-3 text-sm text-ink-faint">{t('No page has that in its title')}</p>
        )}
      </div>
    </div>
  )
}

/** The page before and after this one in the list, in one quiet bar at the foot of the page area, whatever the length of the text. */
function Neighbours({ pages, page, onOpen }: { pages: PageMeta[]; page: PageMeta; onOpen: (id: string) => void }) {
  const { t } = useApp()
  const order = flatten(pages).map((r) => r.page)
  const at = order.findIndex((p) => p.id === page.id)
  const prev = order[at - 1]
  const next = order[at + 1]
  if (!prev && !next) return null
  const side = (p: PageMeta | undefined, dir: 'prev' | 'next') => p
    ? (
      <button onClick={() => onOpen(p.id)} title={`${dir === 'prev' ? t('Previous page') : t('Next page')}: ${p.title || t('Untitled')}`} aria-label={`${dir === 'prev' ? t('Previous page') : t('Next page')}: ${p.title || t('Untitled')}`} className={cn('flex h-8 min-w-0 max-w-[48%] items-center gap-1.5 rounded-md px-2 text-xs text-ink-faint hover:bg-muted hover:text-ink [@media(pointer:coarse)]:h-10', dir === 'next' && 'ms-auto')}>
        {dir === 'prev' && <ArrowLeft size={13} className="flex-none rtl:-scale-x-100" />}
        <PageIcon icon={p.icon} size={13} />
        <span className="min-w-0 truncate">{p.title || t('Untitled')}</span>
        {dir === 'next' && <ArrowRight size={13} className="flex-none rtl:-scale-x-100" />}
      </button>
    )
    : null
  return (
    <nav aria-label={t('Pages nearby')} data-page-neighbours="" className="flex h-9 flex-none items-center justify-between gap-2 border-t border-border/70 bg-[#fffdf8] px-2 [@media(pointer:coarse)]:h-11">
      {side(prev, 'prev')}
      {side(next, 'next')}
    </nav>
  )
}

export function Pages({ person, startAt }: { person: Person; full?: boolean; startAt?: string; onDetails?: () => void }) {
  const { t, canEdit, confirm, notify } = useApp()
  const key = ['pages', person.id]
  const { data: listed = [], isFetched } = useQuery({ queryKey: key, queryFn: () => api<PageMeta[]>(`persons/${person.id}/pages`) })
  // A page deleted on this device and not yet on the server (offline) is gone from the list already, with the pages inside it.
  const deleting = usePendingIds('page', 'delete')
  const pages = useMemo(() => (deleting.size ? listed.filter((p) => ![...deleting].some((d) => p.id === d || isWithin(listed, d, p.id))) : listed), [listed, deleting])
  const [last] = useState(() => (startAt ? {} : readLast(person.id)))
  const [openId, setOpenId] = useState<string | null>(startAt ?? last.id ?? null)
  /** Which pane is in front when there is room for one only; unset until the pages are known. */
  const [chosenView, setView] = useState<View | null>(startAt ? 'page' : last.view ?? null)
  /** Which way the panes slide on the last change: forward into a page, or back to the list. */
  const [motion, setMotion] = useState<'in' | 'back' | null>(null)
  const [fresh, setFresh] = useState<string | null>(null)
  /** A page made with "New page" that nobody has typed in yet, and the place to return to if it is left as it is. */
  const untouched = useUntouched()
  const [headings, setHeadings] = useState<Heading[]>(NONE)
  const [railState, setRailState] = useStoredSize('pages-sidebar', 1, (n) => (n === 2 ? 2 : 1))
  const [treeW, setTreeW] = useStoredSize('pages-tree-width', TREE_HOME, (w) => Math.round(Math.max(180, Math.min(w, 440))))
  const [contentsOpen, setContentsOpen] = useState(false)
  const { ref: root, attach, width } = useMeasured()
  const box = useRef<HTMLDivElement>(null)
  const focusRowAfter = useRef<string | null>(null)
  const roomForTwo = width >= ROOM_FOR_TWO
  const twoPane = roomForTwo && railState === 1
  const order = flatten(pages)
  const selected = pages.find((p) => p.id === openId) ?? order[0]?.page
  // The tab opens on a page, the first of the biography unless the person was left elsewhere; the list is one step away.
  const view: View = twoPane ? 'page' : chosenView ?? 'page'
  const shown = view === 'page' ? headings : NONE
  const active = useActiveHeading(box, shown)
  const qc = useQueryClient()
  const refresh = () => { qc.invalidateQueries({ queryKey: key }); qc.invalidateQueries({ queryKey: ['history'] }) }
  /** Shows a change in the list at once; the server's answer follows. */
  const patchList = (id: string, change: Partial<PageMeta>) => qc.setQueryData<PageMeta[]>(key, (old) => old?.map((p) => (p.id === id ? { ...p, ...change } : p)))

  useEffect(() => {
    if (!isFetched || !pages.length) return
    writeLast(person.id, { id: selected?.id ?? null, view: chosenView ?? view })
  }, [isFetched, pages.length, person.id, selected?.id, chosenView, view])

  // Back on the list, the page just left is where the keyboard is.
  useEffect(() => {
    const id = focusRowAfter.current
    if (view !== 'list' || !id) return
    focusRowAfter.current = null
    const row = root.current?.querySelector<HTMLElement>(`[data-tree-row="${CSS.escape(id)}"]`)
    row?.focus({ preventScroll: true })
    row?.scrollIntoView({ block: 'nearest' })
  }, [view])

  /** A new page left blank is not kept: it goes without a trace, and the place before it comes back. */
  const dropUntouched = (): Place | null => {
    const u = untouched.get()
    if (!u) return null
    untouched.set(null)
    qc.setQueryData<PageMeta[]>(key, (old) => old?.filter((p) => p.id !== u.id))
    // Only while it is still blank: text put in it from another window, or restored, is never deleted with it.
    api(`pages/${u.id}?ifBlank=1`, { method: 'DELETE' }).catch(() => {}).then(refresh)
    return u.back
  }
  // Closing the card or the tab with the blank page still open is leaving it too.
  const leaving = useRef(dropUntouched)
  useEffect(() => { leaving.current = dropUntouched })
  useEffect(() => () => { leaving.current() }, [])
  useEffect(() => {
    if (!fresh) return
    // Escape on a blank new page gives it up and goes back to where it was made, rather than closing the whole card.
    const escape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || untouched.get()?.id !== fresh || !root.current?.contains(e.target as Node)) return
      e.preventDefault()
      e.stopPropagation()
      const back = dropUntouched()
      setOpenId(back?.id ?? null)
      if (back?.view === 'list') { setMotion('back'); setView('list') }
      setFresh(null)
    }
    window.addEventListener('keydown', escape, true)
    return () => window.removeEventListener('keydown', escape, true)
  })

  const open = (id: string) => {
    if (untouched.get()?.id !== id) dropUntouched()
    if (view === 'list') setMotion('in')
    setOpenId(id)
    setView('page')
    setFresh(null)
  }
  const toList = () => {
    dropUntouched()
    focusRowAfter.current = selected?.id ?? null
    setMotion('back')
    setView('list')
  }
  const add = async (parentPageId?: string) => {
    try {
      const back: Place = untouched.get()?.back ?? { id: selected?.id ?? null, view }
      // A page made inside the blank new page makes it a page with something in it: it is kept.
      if (parentPageId && untouched.get()?.id === parentPageId) untouched.set(null)
      dropUntouched()
      const p = await api<PageMeta>('pages', { json: { personId: person.id, title: '', parentPageId } })
      refresh()
      untouched.set({ id: p.id, back })
      if (view === 'list') setMotion('in')
      setOpenId(p.id)
      setView('page')
      setFresh(p.id)
    } catch {
      notify(t('Could not save'))
    }
  }
  const remove = async (p: PageMeta) => {
    // The main page holds all the others: it goes only when it is the last one.
    if (pages.length > 1 && rootPage(pages)?.id === p.id) return
    const inside = pages.filter((x) => x.id !== p.id && isWithin(pages, p.id, x.id)).length
    const note = inside ? t('The pages inside it are deleted too: {count}. This can be undone in the change history.').replace('{count}', String(inside)) : undefined
    if (await confirm(t('Delete «{name}»?').replace('{name}', () => p.title || t('Untitled')), t('Delete'), note)) {
      // Through the outbox: kept on this device, sent when it can, and applied only to the page as it was seen here (docs/UPDATE-SAFETY.md).
      const ids = [p.id, ...pages.filter((x) => x.id !== p.id && isWithin(pages, p.id, x.id)).map((x) => x.id)]
      const answer = await sync.mutate('page', 'delete', { id: p.id, seen: { updatedAt: p.updatedAt, ids } }, { key: `page:${p.id}` })
      if (answer.status === 'refused') notify(`${t('Could not save')}: ${answer.error ?? ''}`)
      if (untouched.get()?.id === p.id) untouched.set(null)
      if (selected && isWithin(pages, p.id, selected.id)) {
        // The open page went: its parent comes forward, or the list when there is none.
        const parent = ancestors(pages, p.id).at(-1)
        setOpenId(parent?.id ?? null)
        if (!parent && !twoPane) setView('list')
      }
      refresh()
    }
  }
  const move = async (id: string, to: Placement) => {
    patchList(id, to)
    try {
      const r = await api<{ updatedAt?: number }>(`pages/${id}/move`, { json: to })
      announceRebase(id, r?.updatedAt)
    } catch {
      notify(t('Could not move the page'))
    }
    refresh()
  }
  const setIcon = async (p: PageMeta, icon: string) => {
    patchList(p.id, { icon })
    try {
      const r = await api<{ updatedAt?: number }>(`pages/${p.id}`, { method: 'PATCH', json: { icon } })
      announceRebase(p.id, r?.updatedAt)
    } catch {
      notify(t('Could not save'))
    }
    refresh()
  }
  const rename = async (p: PageMeta, title: string) => {
    patchList(p.id, { title })
    try {
      const r = await api<{ updatedAt?: number }>(`pages/${p.id}`, { method: 'PATCH', json: { title } })
      // An open editor of this page learns the new version and name: its next save must not undo the rename, nor be refused for it.
      announceRebase(p.id, r?.updatedAt, title)
    } catch {
      notify(t('Could not save'))
    }
    refresh()
  }
  const duplicate = async (p: PageMeta) => {
    try {
      const copy = await api<PageMeta>(`pages/${p.id}/duplicate`, { json: { title: t('{name} (copy)').replace('{name}', () => p.title || t('Untitled')) } })
      refresh()
      // On the list, the copy appears in it; with the page in front, the copy opens.
      if (view === 'page') open(copy.id)
      else setOpenId(copy.id)
    } catch {
      notify(t('Could not save'))
    }
  }
  const focusTitle = () => {
    const el = box.current?.querySelector<HTMLTextAreaElement>('[data-page-title]')
    if (view !== 'page' || !el) return false
    el.focus()
    el.select()
    return true
  }
  const actions: PageActions = { open, add, remove, move, rename, duplicate, icon: setIcon, focusTitle }

  if (!pages.length) {
    if (!isFetched) return <div ref={attach} className="h-full min-h-0" />
    return (
      <div ref={attach} className="flex h-full min-h-0 flex-col items-center justify-center gap-3 px-6 pb-16 text-center" data-pages-empty="">
        <span aria-hidden className="grid size-12 place-items-center rounded-full bg-muted text-ink-soft"><BookOpen size={22} /></span>
        {canEdit
          ? (
            <>
              <p className="font-serif text-lg font-medium text-ink">{t('Tell their story')}</p>
              <p className="max-w-xs text-sm text-ink-faint">{t('A biography can have many pages: one for each part of a life, and pages inside pages.')}</p>
              <button className="bar-btn on mt-1" onClick={() => add()}><FilePlus2 size={14} /> {t('Write the first page')}</button>
            </>
          )
          : <p className="text-sm text-ink-faint">{t('No pages yet')}</p>}
      </div>
    )
  }

  const crumbs = selected ? ancestors(pages, selected.id) : []
  const goTo = (id: string) => { setContentsOpen(false); goToHeading(box.current, id) }
  const slide = motion === 'in' ? 'motion-safe:slide-in-from-end-6' : motion === 'back' ? 'motion-safe:slide-in-from-start-6' : ''
  const animate = motion && 'motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-200 motion-safe:ease-out'

  // The way to the list and the path to a nested page stand over the page only when there is something to say: a first page
  // with nothing above it opens clean, its title at the top.
  const listWay = !twoPane && (pages.length > 1 || canEdit)
  const showHeader = !!selected && (crumbs.length > 0 || (!twoPane && roomForTwo) || listWay || shown.length >= 2)
  const header = selected && showHeader && (
    <div data-page-header="" className="flex h-10 flex-none items-center gap-0.5 px-2">
      {!twoPane && roomForTwo && <IconButton label={t('Show the page list')} onClick={() => setRailState(1)}><PanelLeftOpen size={16} /></IconButton>}
      {crumbs.length > 0 ? <PageCrumbs pages={pages} page={selected} onOpen={open} /> : <div className="min-w-0 flex-1" />}
      {listWay && <IconButton label={t('All pages')} onClick={toList}><List size={16} /></IconButton>}
      {shown.length >= 2 && (
        <Popover open={contentsOpen} onOpenChange={setContentsOpen}>
          <PopoverTrigger asChild>
            <button aria-label={t('Contents')} title={t('Contents')} className="grid size-7 flex-none place-items-center rounded-md text-ink-soft hover:bg-muted hover:text-ink data-[state=open]:bg-accent @5xl/pages:hidden [@media(pointer:coarse)]:size-9"><TableOfContents size={16} /></button>
          </PopoverTrigger>
          <PopoverContent align="end" className="max-h-[min(60dvh,26rem)] w-[min(18rem,calc(var(--app-w)-2rem))] overflow-auto p-1.5">
            <p className="px-2 pb-1 pt-0.5 text-xs text-ink-faint">{t('Contents')}</p>
            <Outline headings={shown} active={active} onGo={goTo} />
          </PopoverContent>
        </Popover>
      )}
    </div>
  )

  return (
    <div ref={attach} className="flex h-full min-h-0">
      {twoPane && (
        <div data-pages-overview="" className="relative flex min-h-0 flex-none flex-col border-e border-border bg-muted/35" style={{ width: treeW }}>
          <Overview pages={pages} selected={selected?.id} actions={actions} rail dates={treeW >= ROOM_FOR_DATES} onHide={() => setRailState(2)} />
          <PanelEdge edge="right" label="Page list width" width={treeW} home={TREE_HOME} onWidth={setTreeW} />
        </div>
      )}
      {view === 'list' && (
        <div key="list" data-pages-overview="" className={cn('flex min-h-0 min-w-0 flex-1 flex-col', animate, slide)}>
          <div className="mx-auto flex min-h-0 w-full max-w-(--reading-width) flex-1 flex-col">
            <Overview pages={pages} selected={selected?.id} actions={actions} rail={false} dates />
          </div>
        </div>
      )}
      {view === 'page' && selected && (
        <div key="page" className={cn('@container/pages flex min-w-0 flex-1 flex-col', !twoPane && animate, !twoPane && slide)}>
          {header}
          <div ref={box} className="min-h-0 flex-1 overflow-auto">
            <div className="flex justify-center gap-8 @[40rem]/pages:px-6">
              <article data-page-column="" className="min-w-0 max-w-(--reading-width) flex-1 pb-16">
                <PageEditor key={selected.id} pageId={selected.id} personId={person.id} onChanged={refresh} onHeadings={setHeadings} focusTitle={fresh === selected.id} onEdited={() => { if (untouched.get()?.id === selected.id) untouched.set(null) }} pages={pages} actions={actions} />
              </article>
              {shown.length >= 2 && (
                <aside className="hidden w-52 flex-none @5xl/pages:block">
                  <div className="sticky top-0 max-h-[calc(100dvh-12rem)] overflow-auto pb-6 pt-3">
                    <p className="px-2 pb-1 text-xs font-medium text-ink-faint">{t('Contents')}</p>
                    <Outline headings={shown} active={active} onGo={goTo} />
                  </div>
                </aside>
              )}
            </div>
          </div>
          <Neighbours pages={pages} page={selected} onOpen={open} />
        </div>
      )}
    </div>
  )
}
