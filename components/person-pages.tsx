'use client'
// The Biography tab: a person's pages the way writing apps with many pages keep them (Notion, Google Docs' tabs, Apple Notes).
// Wide enough (an expanded card, or a wide one), it has two panes: the tree of pages on the left, always in sight, and the open
// page on the right. Narrow, it is one pane at a time: the list of pages, and the page with a way back to the list and the path
// to it. On a phone the page is always there and the list is a sheet over it. Either way the text stands in a reading column of its own width and never stretches across a wide card.
import { flushSync } from 'react-dom'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { lazyPart } from './lazy'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { BookOpen, FilePlus2, FileText, PanelLeftClose, PanelLeftOpen, TableOfContents } from 'lucide-react'
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@/components/ui/menu'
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
import { CloseButton, IconButton as KitIconButton } from '@/components/ui/icon-button'
import { ActionIcon } from '@/components/ui/action-button'
import { Button } from '@/components/ui/button'
import { SearchField } from '@/components/ui/search-field'
import { qk } from '@/lib/query-keys'
import { useEscape } from '@/components/hooks/use-escape'
import { holdKeyboard, useKeyboardCover } from './editor-keyboard'
import { isPhone, usePhone } from '@/components/hooks/use-phone'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { toTabs } from './card-scroll'
import { NoAnswer, unanswered } from '@/components/ui/no-answer'
// Warm the editor on intent to open Biography. Keep its early rank for idle and offline preparation.
const PageEditor = lazyPart(() => import('./page-editor').then((m) => m.default), { frame: 'fill', rank: 2, name: 'pages' })

const NONE: Heading[] = []
const TREE_HOME = 280
/** What the open page keeps for itself, however wide the list is dragged. */
const PAGE_MIN = 440
/** Narrower than this, two panes would squeeze the text: one pane at a time. */
const ROOM_FOR_TWO = 720
/** A rail at least this wide has room for the date of each page's last change. */
const ROOM_FOR_DATES = 380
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

/** The pane's small buttons: the kit's IconButton (28 px, 44 under a finger) with the pane's own icons. */
function IconButton({ label, pressed, onClick, children, className }: { label: string; pressed?: boolean; onClick?: () => void; children: React.ReactNode; className?: string }) {
  return <KitIconButton aria-label={label} size="xs" pressed={pressed} onClick={onClick} className={cn('flex-none text-ink-soft [&_svg]:size-[15px]', className)}>{children}</KitIconButton>
}

/** A ref that also tells the element's width, known before the first paint, so the layout does not jump from one pane to two. */
function useMeasured(full?: boolean) {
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
    // Read anew as the card is opened to the full window, so its list of pages is there at once, not a frame after its text. (Drawing
    // it from within the observer brings in others to watch in the middle of the browser's reports: an error of its own.)
  }, [el, full])
  return { ref, attach, width }
}

/** The new page nobody has typed in yet, kept where a closing card can still reach it. */
function useUntouched() {
  const held = useRef<{ id: string; back: Place } | null>(null)
  return useMemo(() => ({ get: () => held.current, set: (v: { id: string; back: Place } | null) => { held.current = v } }), [])
}

/**
 * The "+" by the list's heading, the way Notion's sidebar has it: a small menu with "New page" (a page of its own, inside the main
 * page, like every page) and "New subpage" inside the page that is open. With nothing open but the main page the two are one thing,
 * and the "+" makes the page at once.
 */
function NewPageMenu({ pages, selected, actions }: { pages: PageMeta[]; selected?: string; actions: PageActions }) {
  const { t } = useApp()
  // After a choice the cursor goes to the new page's title, not back to this button (which would put a tablet's keyboard away).
  const chose = useRef(false)
  const make = (parent?: string) => { chose.current = true; actions.add(parent) }
  const current = pages.find((p) => p.id === selected)
  const inside = current && rootPage(pages)?.id !== current.id ? current : null
  if (!inside) return <IconButton label={t('New page')} onClick={() => actions.add()}><ActionIcon action="add" /></IconButton>
  return (
    <Menu>
      <MenuTrigger asChild>
        <KitIconButton aria-label={t('New page or subpage')} size="xs" data-new-page="" className="flex-none text-ink-soft data-[state=open]:bg-accent [&_svg]:size-[15px]"><ActionIcon action="add" /></KitIconButton>
      </MenuTrigger>
      <MenuContent align="start" data-new-page-menu="" className="min-w-56" onCloseAutoFocus={(e) => { if (chose.current) { e.preventDefault(); chose.current = false } }}>
        <MenuItem icon={FileText} onSelect={() => make()}>{t('New page')}</MenuItem>
        <MenuItem icon={FilePlus2} onSelect={() => make(inside.id)}>
          <span className="flex flex-col">
            {t('New subpage')}
            <span className="truncate text-xs text-ink-faint">{t('inside «{name}»').replace('{name}', () => inside.title || t('Untitled'))}</span>
          </span>
        </MenuItem>
      </MenuContent>
    </Menu>
  )
}

/** The list of pages: a heading with the count, a way to find a page and to see the latest changed first, and the tree. */
function Overview({ pages, selected, actions, rail, dates, onHide, onClose }: { pages: PageMeta[]; selected?: string; actions: PageActions; rail: boolean; /** Each page's last change; "recent": only while the list is ordered by it. */ dates: boolean | 'recent'; onHide?: () => void; onClose?: () => void }) {
  const { t, canEdit } = useApp()
  const [query, setQuery] = useState('')
  const [order, setOrder] = useStoredSize('pages-order', 0, (n) => (n === 1 ? 1 : 0))
  const recent = order === 1
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className={cn('flex min-h-10 flex-none items-center gap-0.5 pointer-coarse:min-h-11', rail ? 'ps-3 pe-1.5' : 'px-3', 'pointer-coarse:gap-1')}>
        <h2 className={cn('min-w-0 flex-1 truncate', rail ? 'text-xs font-medium text-ink-faint' : 'text-sm font-medium text-ink')}>
          {t('Pages')} <span className="ps-0.5 text-xs font-normal text-ink-faint tabular-nums">{pages.length}</span>
        </h2>
        <IconButton label={t('Recently changed')} pressed={recent} onClick={() => setOrder(recent ? 0 : 1)}><ActionIcon action="sort" /></IconButton>
        {canEdit && <NewPageMenu pages={pages} selected={selected} actions={actions} />}
        {onHide && <IconButton label={t('Hide the page list')} onClick={onHide}><PanelLeftClose size={15} /></IconButton>}
        {onClose && <CloseButton onClick={onClose} />}
      </div>
      {pages.length >= FIND_FROM && (
        <div className={cn('flex-none pb-1.5', rail ? 'px-1.5' : 'px-2')}>
          <SearchField
            value={query}
            onValueChange={setQuery}
            onKeyDown={(e) => {
              if (e.key === 'Escape' && query) { e.preventDefault(); e.stopPropagation(); setQuery('') }
              // Down from the field goes into the list.
              if (e.key === 'ArrowDown') { e.preventDefault(); e.currentTarget.closest('[data-pages-overview]')?.querySelector<HTMLElement>('[role=treeitem]')?.focus() }
            }}
            placeholder={t('Find a page')}
            aria-label={t('Find a page')}
          />
        </div>
      )}
      <div className={cn('flex min-h-0 flex-1 flex-col overflow-auto pb-2', rail ? 'px-1.5' : 'px-2')}>
        <PageTree pages={pages} selected={selected} actions={actions} label={t('Pages')} query={query} order={recent ? 'recent' : 'tree'} dates={dates === 'recent' ? recent : dates} />
        {!!query.trim() && !pages.some((p) => (p.title || t('Untitled')).toLowerCase().includes(query.trim().toLowerCase())) && (
          <p className="px-2 py-3 text-sm text-ink-faint">{t('No page has that in its title')}</p>
        )}
      </div>
    </div>
  )
}

/** On a phone, the list of pages: a sheet over the foot of the page, no taller than the pages it holds. */
function ListSheet({ onClose, ...list }: { onClose: () => void; pages: PageMeta[]; selected?: string; actions: PageActions }) {
  const { t } = useApp()
  const cover = useKeyboardCover()
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose() }}>
      <DialogContent
        data-pages-overview=""
        data-pages-sheet=""
        showCloseButton={false}
        aria-describedby={undefined}
        className="bottom-0 top-auto flex max-h-[min(75%,34rem)] w-full max-w-[36rem] translate-y-0 flex-col gap-0 overflow-hidden rounded-b-none rounded-t-2xl bg-card p-0 pb-[env(safe-area-inset-bottom)] pt-1 sm:max-w-[36rem]"
        style={cover ? { bottom: cover, maxHeight: `calc(100% - ${cover}px - 8px)` } : undefined}
        onOpenAutoFocus={(e) => {
          e.preventDefault()
          const row = (e.currentTarget as HTMLElement).querySelector<HTMLElement>(`[data-tree-row="${CSS.escape(list.selected ?? '')}"]`)
          row?.focus({ preventScroll: true })
          row?.scrollIntoView({ block: 'nearest' })
        }}
        // What was chosen decides where the cursor goes (a new page's title), not the button that opened the list.
        onCloseAutoFocus={(e) => e.preventDefault()}
      >
        <DialogTitle className="sr-only">{t('All pages')}</DialogTitle>
        <Overview {...list} rail={false} dates="recent" onClose={onClose} />
      </DialogContent>
    </Dialog>
  )
}

/** The page before and after this one in the list, in one quiet bar at the foot of the page area, whatever the length of the text. */
function Neighbours({ pages, page, onOpen, phone }: { pages: PageMeta[]; page: PageMeta; onOpen: (id: string) => void; /** On a phone it comes after the text instead of standing under it, and a name takes the room it needs. */ phone: boolean }) {
  const { t } = useApp()
  const order = flatten(pages).map((r) => r.page)
  const at = order.findIndex((p) => p.id === page.id)
  const prev = order[at - 1]
  const next = order[at + 1]
  if (!prev && !next) return null
  const side = (p: PageMeta | undefined, dir: 'prev' | 'next') => p
    ? (
      <Button variant="ghost" size="xs" onClick={() => onOpen(p.id)} title={`${dir === 'prev' ? t('Previous page') : t('Next page')}: ${p.title || t('Untitled')}`} aria-label={`${dir === 'prev' ? t('Previous page') : t('Next page')}: ${p.title || t('Untitled')}`} className={cn('min-w-0 justify-start gap-1.5 font-normal text-ink-faint hover:text-ink', phone ? 'h-auto shrink whitespace-normal py-1.5 text-start' : 'max-w-[48%]', dir === 'next' && 'ms-auto')}>
        {dir === 'prev' && <ActionIcon action="previous" size={13} className="flex-none rtl:-scale-x-100" />}
        <PageIcon icon={p.icon} />
        <span className={cn('min-w-0', phone ? 'line-clamp-2 break-words' : 'truncate')}>{p.title || t('Untitled')}</span>
        {dir === 'next' && <ActionIcon action="next" size={13} className="flex-none rtl:-scale-x-100" />}
      </Button>
    )
    : null
  return (
    <nav aria-label={t('Pages nearby')} data-page-neighbours="" className={cn('flex flex-none items-center justify-between gap-2 border-t border-border/70 bg-[#fffdf8] px-2', phone ? 'min-h-11 py-0.5' : 'h-9 [@media(pointer:coarse)]:h-11')}>
      {side(prev, 'prev')}
      {side(next, 'next')}
    </nav>
  )
}

const NO_PAGES: PageMeta[] = []

export function Pages({ person, full, startAt }: { person: Person; full?: boolean; startAt?: string; onDetails?: () => void }) {
  const { t, canEdit, confirm, notify } = useApp()
  const key = qk.pagesOf(person.id)
  const asked = useQuery({ queryKey: key, queryFn: () => api<PageMeta[]>(`persons/${person.id}/pages`) })
  const { isFetched } = asked
  const listed = asked.data ?? NO_PAGES
  // A page deleted on this device and not yet on the server (offline) is gone from the list already, with the pages inside it.
  const deleting = usePendingIds('page', 'delete')
  const [last] = useState(() => (startAt ? {} : readLast(person.id)))
  const [openId, setOpenId] = useState<string | null>(startAt ?? last.id ?? null)
  /** The open page's title as it stands in its editor: the list and the path follow it letter by letter, before it is saved. */
  const [typed, setTyped] = useState<{ id: string; title: string } | null>(null)
  const pages = useMemo(() => {
    const kept = deleting.size ? listed.filter((p) => ![...deleting].some((d) => p.id === d || isWithin(listed, d, p.id))) : listed
    return typed && (openId === null || openId === typed.id) && kept.some((p) => p.id === typed.id && p.title !== typed.title) ? kept.map((p) => (p.id === typed.id ? { ...p, title: typed.title } : p)) : kept
  }, [listed, deleting, typed, openId])
  /** Which pane is in front when there is room for one only; unset until the pages are known. */
  const [chosenView, setView] = useState<View | null>(startAt ? 'page' : last.view === 'list' && isPhone() ? 'page' : last.view ?? null)
  /** Whether the pane on show came by a press (into a page, or back to the list): it fades in, in its place. */
  const [motion, setMotion] = useState<'in' | 'back' | null>(null)
  const [fresh, setFresh] = useState<string | null>(null)
  /** A page made with "New page" that nobody has typed in yet, and the place to return to if it is left as it is. */
  const untouched = useUntouched()
  const [headings, setHeadings] = useState<Heading[]>(NONE)
  const [railState, setRailState] = useStoredSize('pages-sidebar', 1, (n) => (n === 2 ? 2 : 1))
  const [treeW, setTreeW] = useStoredSize('pages-tree-width', TREE_HOME, (w) => Math.round(Math.max(200, Math.min(w, 520))))
  const [contentsOpen, setContentsOpen] = useState(false)
  const { ref: root, attach, width } = useMeasured(full)
  const box = useRef<HTMLDivElement>(null)
  const focusRowAfter = useRef<string | null>(null)
  const phone = usePhone()
  const roomForTwo = !phone && width >= ROOM_FOR_TWO
  const twoPane = roomForTwo && railState === 1
  const railW = Math.min(treeW, Math.max(200, Math.round(width) - PAGE_MIN))
  const order = flatten(pages)
  const selected = pages.find((p) => p.id === openId) ?? order[0]?.page
  // The tab opens on a page, the first of the biography unless the person was left elsewhere; the list is one step away.
  const view: View = twoPane ? 'page' : chosenView ?? 'page'
  // On a phone the list is a sheet over the page, which stays where it is.
  const pageThere = view === 'page' || phone
  const shown = pageThere ? headings : NONE
  const active = useActiveHeading(box, shown)
  const qc = useQueryClient()
  const refresh = () => { qc.invalidateQueries({ queryKey: key }); qc.invalidateQueries({ queryKey: qk.history }) }
  /** Shows a change in the list at once; the server's answer follows. */
  const patchList = (id: string, change: Partial<PageMeta>) => qc.setQueryData<PageMeta[]>(key, (old) => old?.map((p) => (p.id === id ? { ...p, ...change } : p)))

  useEffect(() => {
    if (!isFetched || !pages.length) return
    writeLast(person.id, { id: selected?.id ?? null, view: chosenView ?? view })
  }, [isFetched, pages.length, person.id, selected?.id, chosenView, view])

  // On a phone the card scrolls as a whole: another page is read from its title.
  const openedId = selected?.id
  useEffect(() => { if (phone) toTabs(root.current?.closest<HTMLElement>('aside.panel')) }, [phone, openedId]) // eslint-disable-line react-hooks/exhaustive-deps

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
  // Escape on a blank new page gives it up and goes back to where it was made, rather than closing the whole card.
  useEscape((e) => {
    if (untouched.get()?.id !== fresh || !root.current?.contains(e.target as Node)) return
    e.preventDefault()
    e.stopPropagation()
    const back = dropUntouched()
    setOpenId(back?.id ?? null)
    if (back?.view === 'list') { setMotion('back'); setView('list') }
    setFresh(null)
  }, { enabled: !!fresh, capture: true, ignoreHandled: true })

  const open = (id: string) => {
    // With the list in sight, a page just made stays in it when another is opened: it must not vanish from under the finger.
    if (twoPane) untouched.set(null)
    else if (untouched.get()?.id !== id) dropUntouched()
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
  const adding = useRef(false)
  const add = async (parentPageId?: string) => {
    // A second tap while the first page is still being made is the same tap.
    if (adding.current) return
    adding.current = true
    // Within the tap itself: an iPad shows its keyboard only for a field focused by the finger, and the title is not there yet.
    const release = holdKeyboard(t('Title_name'))
    try {
      const back: Place = { id: selected?.id ?? null, view }
      // Asking for one more page keeps the blank one made before it: two taps on "+" are two pages.
      untouched.set(null)
      const p = await api<PageMeta>('pages', { json: { personId: person.id, title: '', parentPageId } })
      // In the list at once, so the page opens without the first page showing through while the list is read again.
      qc.setQueryData<PageMeta[]>(key, (old) => (old?.some((x) => x.id === p.id) ? old : [...(old ?? []), p]))
      refresh()
      untouched.set({ id: p.id, back })
      if (view === 'list') setMotion('in')
      setOpenId(p.id)
      setView('page')
      setFresh(p.id)
    } catch {
      release()
      notify(t('Could not save'))
    } finally {
      adding.current = false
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

  if (!pages.length && unanswered(asked)) return <div ref={attach} className="h-full min-h-0 p-4"><NoAnswer query={asked} shape="text" /></div>
  if (!pages.length) {
    if (!isFetched) return <div ref={attach} className="h-full min-h-0" />
    return (
      <div ref={attach} className="flex h-full min-h-0 flex-col items-center justify-center gap-3 px-6 pb-16 phone:py-6 text-center" data-pages-empty="">
        <span aria-hidden className="grid size-12 place-items-center rounded-full bg-muted text-ink-soft"><BookOpen size={22} /></span>
        {canEdit
          ? (
            <>
              <p className="font-serif text-lg font-medium text-ink">{t('Tell their story')}</p>
              <p className="max-w-xs text-sm text-ink-faint">{t('A biography can have many pages: one for each part of a life, and pages inside pages.')}</p>
              <Button variant="bar" on className="mt-1" onClick={() => add()}><FilePlus2 size={14} /> {t('Write the first page')}</Button>
            </>
          )
          : <p className="text-sm text-ink-faint">{t('No pages yet')}</p>}
      </div>
    )
  }

  const crumbs = selected ? ancestors(pages, selected.id) : []
  const goTo = (id: string) => { setContentsOpen(false); goToHeading(box.current, id) }
  const animate = !phone && motion && 'motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-200 motion-safe:ease-out'

  // The path to a nested page stands over the page, with the way to the list and the contents beside it. A first page has nothing
  // above it: the same buttons stand in the row of its title, and no empty row pushes the title down.
  // One way to the list at a time: where there is room for it beside the page it comes back there, otherwise it takes the page's place.
  const listWay = !phone && !twoPane && !roomForTwo && pages.length > 1
  // On a phone the path is the first thing in the line of pages under the title, and the page's "…" holds its contents.
  const showHeader = !phone && !!selected && crumbs.length > 0
  const contentsInMenu = phone && canEdit
  const railWay = !twoPane && roomForTwo && <IconButton label={t('Show the page list')} onClick={() => setRailState(1)}><PanelLeftOpen size={16} /></IconButton>
  const tools = (
    <>
      {!contentsInMenu && (shown.length > 0 || listWay) && (
        <Popover open={contentsOpen} onOpenChange={setContentsOpen}>
          <PopoverTrigger asChild>
            <KitIconButton data-page-contents="" icon={TableOfContents} size="sm" aria-label={t('Contents')} className="flex-none data-[state=open]:bg-accent @5xl/pages:hidden" />
          </PopoverTrigger>
          <PopoverContent align="end" className="max-h-[min(calc(var(--app-h)*.6),26rem,var(--radix-popover-content-available-height))] w-[min(18rem,calc(var(--app-w)-2rem))] overflow-auto p-1.5">
            {shown.length > 0 && <>
              <p className="px-2 pb-1 pt-0.5 text-xs text-ink-faint">{t('Contents')}</p>
              <Outline headings={shown} active={active} onGo={goTo} />
            </>}
            {listWay && <div className="mt-1 border-t pt-1">
              <p className="px-2 py-1 text-xs text-ink-faint">{t('Pages')}</p>
              {pages.filter(p => p.id !== selected?.id).map(p => <Button key={p.id} variant="ghost" className="w-full justify-start" onClick={() => { setContentsOpen(false); open(p.id) }}><PageIcon icon={p.icon} /><span className="truncate">{p.title || t('Untitled')}</span></Button>)}
              <Button data-open-page-list="" variant="ghost" className="w-full justify-start" onClick={() => { setContentsOpen(false); toList() }}>{t('All pages')}</Button>
            </div>}
          </PopoverContent>
        </Popover>
      )}
    </>
  )
  const header = selected && showHeader && (
    <div data-page-header="" className="flex min-h-10 flex-none items-center gap-0.5 px-2 pointer-coarse:min-h-11 pointer-coarse:gap-2">
      {railWay}
      <PageCrumbs pages={pages} page={selected} onOpen={open} />
      {tools}
    </div>
  )

  return (
    <div ref={attach} className="flex h-full min-h-0">
      {twoPane && (
        <div data-pages-overview="" className="relative flex min-h-0 flex-none flex-col border-e border-border bg-muted/35" style={{ width: railW }}>
          <Overview pages={pages} selected={selected?.id} actions={actions} rail dates={railW >= ROOM_FOR_DATES} onHide={() => setRailState(2)} />
          <PanelEdge edge="right" label="Page list width" width={railW} home={TREE_HOME} onWidth={setTreeW} className="pages-edge" />
        </div>
      )}
      {phone && view === 'list' && (
        // The sheet goes within the tap that asks for a new page: while it is there it keeps the focus, and the keyboard would not come.
        <ListSheet pages={pages} selected={selected?.id} actions={{ ...actions, add: (parent) => { flushSync(() => setView('page')); void add(parent) } }} onClose={() => setView('page')} />
      )}
      {!phone && view === 'list' && (
        <div key="list" data-pages-overview="" className={cn('flex min-h-0 min-w-0 flex-1 flex-col', animate)}>
          <div className="mx-auto flex min-h-0 w-full max-w-(--reading-width) flex-1 flex-col">
            <Overview pages={pages} selected={selected?.id} actions={actions} rail={false} dates />
          </div>
        </div>
      )}
      {pageThere && selected && (
        <div key="page" className={cn('@container/pages flex min-w-0 flex-1 flex-col', !twoPane && animate)}>
          {header}
          <div ref={box} className={cn('relative min-h-0 flex-1', !phone && 'overflow-auto')}>
            <div className="flex justify-center gap-8 @[60rem]/pages:px-6">
              <article data-page-column="" className="min-w-0 max-w-(--page-width) flex-1 pb-16 phone:pb-6">
                <PageEditor key={selected.id} pageId={selected.id} personId={person.id} onChanged={refresh} onHeadings={setHeadings} focusTitle={fresh === selected.id} onEdited={() => { if (untouched.get()?.id === selected.id) untouched.set(null) }} pages={pages} actions={actions} pageMenu={!twoPane} phone={phone} onList={phone ? toList : undefined} contents={contentsInMenu && shown.length > 0 ? <Outline headings={shown} active={active} onGo={goTo} /> : undefined} tools={header ? null : <>{railWay}{tools}</>} onTitle={(title) => setTyped((was) => (was?.id === selected.id && was.title === title ? was : { id: selected.id, title }))} />
              </article>
              {shown.length >= 2 && (
                <aside className="hidden w-52 flex-none @5xl/pages:block">
                  <div className="sticky top-0 max-h-[calc(var(--app-h)-12rem)] overflow-auto pb-6 pt-3">
                    <p className="px-2 pb-1 text-xs font-medium text-ink-faint">{t('Contents')}</p>
                    <Outline headings={shown} active={active} onGo={goTo} />
                  </div>
                </aside>
              )}
            </div>
          </div>
          <Neighbours pages={pages} page={selected} onOpen={open} phone={phone} />
        </div>
      )}
    </div>
  )
}
