'use client'
// The parts of the Biography tab around the open page: the list of pages (beside it, or a sheet on a phone), the pages
// before and after, and the small button they share. Split from person-pages.tsx.
import { useRef, useState } from 'react'
import { FilePlus2, FileText, PanelLeftClose, TableOfContents } from 'lucide-react'
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@/components/ui/menu'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useApp, useT } from '@/lib/client'
import { cn } from '@/lib/utils'
import { flatten, rootPage, type Heading } from '@/lib/page-tree'
import type { PageMeta } from '@/lib/types'
import { PageTree, type PageActions } from './page-tree'
import { PageIcon } from './page-icon'
import { Outline } from './page-index'
import { useStoredSize } from './panel-size'
import { CloseButton, IconButton as KitIconButton } from '@/components/ui/icon-button'
import { ActionIcon } from '@/components/ui/action-button'
import { Button } from '@/components/ui/button'
import { SearchField } from '@/components/ui/search-field'
import { useKeyboardCover } from './editor-keyboard'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'

/** With this many pages, the list offers a field to find one. */
const FIND_FROM = 6

/** The pane's small buttons: the kit's IconButton (28 px, 44 under a finger) with the pane's own icons. */
export function PaneButton({ label, pressed, onClick, children, className }: { label: string; pressed?: boolean; onClick?: () => void; children: React.ReactNode; className?: string }) {
  return <KitIconButton aria-label={label} size="xs" pressed={pressed} onClick={onClick} className={cn('flex-none text-ink-soft [&_svg]:size-[15px]', className)}>{children}</KitIconButton>
}

/**
 * The "+" by the list's heading, the way Notion's sidebar has it: a small menu with "New page" (a page of its own, inside the main
 * page, like every page) and "New subpage" inside the page that is open. With nothing open but the main page the two are one thing,
 * and the "+" makes the page at once.
 */
function NewPageMenu({ pages, selected, actions }: { pages: PageMeta[]; selected?: string; actions: PageActions }) {
  const t = useT()
  // After a choice the cursor goes to the new page's title, not back to this button (which would put a tablet's keyboard away).
  const chose = useRef(false)
  const make = (parent?: string) => { chose.current = true; actions.add(parent) }
  const current = pages.find((p) => p.id === selected)
  const inside = current && rootPage(pages)?.id !== current.id ? current : null
  if (!inside) return <PaneButton label={t('New page')} onClick={() => actions.add()}><ActionIcon action="add" /></PaneButton>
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
export function Overview({ pages, selected, actions, rail, dates, onHide, onClose }: { pages: PageMeta[]; selected?: string; actions: PageActions; rail: boolean; /** Each page's last change; "recent": only while the list is ordered by it. */ dates: boolean | 'recent'; onHide?: () => void; onClose?: () => void }) {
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
        <PaneButton label={t('Recently changed')} pressed={recent} onClick={() => setOrder(recent ? 0 : 1)}><ActionIcon action="sort" /></PaneButton>
        {canEdit && <NewPageMenu pages={pages} selected={selected} actions={actions} />}
        {onHide && <PaneButton label={t('Hide the page list')} onClick={onHide}><PanelLeftClose size={15} /></PaneButton>}
        {onClose && <CloseButton onClick={onClose} />}
      </div>
      {pages.length >= FIND_FROM && (
        <div className={cn('flex-none pb-2', rail ? 'px-1.5' : 'px-2')}>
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
export function ListSheet({ onClose, ...list }: { onClose: () => void; pages: PageMeta[]; selected?: string; actions: PageActions }) {
  const t = useT()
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
export function Neighbours({ pages, page, onOpen, phone }: { pages: PageMeta[]; page: PageMeta; onOpen: (id: string) => void; /** On a phone it comes after the text instead of standing under it, and a name takes the room it needs. */ phone: boolean }) {
  const t = useT()
  const order = flatten(pages).map((r) => r.page)
  const at = order.findIndex((p) => p.id === page.id)
  const prev = order[at - 1]
  const next = order[at + 1]
  if (!prev && !next) return null
  const side = (p: PageMeta | undefined, dir: 'prev' | 'next') => p
    ? (
      <Button variant="ghost" size="xs" onClick={() => onOpen(p.id)} title={`${dir === 'prev' ? t('Previous page') : t('Next page')}: ${p.title || t('Untitled')}`} aria-label={`${dir === 'prev' ? t('Previous page') : t('Next page')}: ${p.title || t('Untitled')}`} className={cn('min-w-0 justify-start gap-1.5 font-normal text-ink-faint hover:text-ink', phone ? 'h-auto shrink whitespace-normal py-1.5 text-start' : prev && next ? 'max-w-[48%]' : 'max-w-full', dir === 'next' && 'ms-auto')}>
        {dir === 'prev' && <ActionIcon action="previous" size={13} className="flex-none rtl:-scale-x-100" />}
        <PageIcon icon={p.icon} />
        <span className={cn('min-w-0', phone ? 'line-clamp-2 break-words' : 'truncate')}>{p.title || t('Untitled')}</span>
        {dir === 'next' && <ActionIcon action="next" size={13} className="flex-none rtl:-scale-x-100" />}
      </Button>
    )
    : null
  return (
    <nav aria-label={t('Pages nearby')} data-page-neighbours="" className={cn('flex flex-none items-center justify-between gap-2 border-t border-border/70 bg-background px-2', phone ? 'min-h-11 py-0.5' : 'h-9 [@media(pointer:coarse)]:h-11')}>
      {side(prev, 'prev')}
      {side(next, 'next')}
    </nav>
  )
}

/** The button that opens the page's contents, without duplicating the list of pages. */
export function ContentsMenu({ labeled, open, onOpenChange, shown, active, onGo }: {
  labeled: boolean; open: boolean; onOpenChange: (open: boolean) => void; shown: Heading[]; active: string | null | undefined; onGo: (id: string) => void
}) {
  const t = useT()
  const style = cn('flex-none data-[state=open]:bg-accent', shown.length >= 2 && '@5xl/pages:hidden')
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        {labeled
          ? <Button variant="ghost" size="xs" data-page-contents="" className={style}>{t('Contents')}</Button>
          : <KitIconButton data-page-contents="" icon={TableOfContents} size="sm" aria-label={t('Contents')} className={style} />}
      </PopoverTrigger>
      <PopoverContent align="end" className="max-h-[min(calc(var(--app-h)*.6),26rem,var(--radix-popover-content-available-height))] overflow-auto p-1.5">
        {shown.length > 0 && <>
          <p className="px-2 pb-1 pt-0.5 text-xs text-ink-faint">{t('Contents')}</p>
          <Outline headings={shown} active={active} onGo={onGo} />
        </>}
      </PopoverContent>
    </Popover>
  )
}
