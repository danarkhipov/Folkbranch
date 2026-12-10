'use client'
// The menu of one page: the same in the tree beside each row and in the open page's own header, so the two never differ.
// Rename, change the icon, add a page inside, duplicate, the four moves, move to another page (picked from a list with a search,
// the main page at its head), delete (not for the main page while there are others). The menu is as wide as its longest line (up to the window); a label wraps rather than being cut.
import { useRef, useState } from 'react'
import { ArrowDown, ArrowLeft, ArrowUp, Copy, CornerDownRight, IndentDecrease, IndentIncrease, MoreHorizontal, Pencil, Plus, Search, Smile, Trash2 } from 'lucide-react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useApp } from '@/lib/client'
import { cn } from '@/lib/utils'
import { normal } from '@/lib/search/words'
import { ancestors, flatten, isWithin, placement, rootPage, shift, type Move, type Placement } from '@/lib/page-tree'
import type { PageMeta } from '@/lib/types'
import { PageIcon } from './page-icon'
import { PageIconPicker } from './page-icon-picker'

export interface PageActions {
  open: (id: string) => void
  add: (parent?: string) => void
  remove: (p: PageMeta) => void
  move: (id: string, to: Placement) => void
  rename: (p: PageMeta, title: string) => void
  duplicate: (p: PageMeta) => void
  icon: (p: PageMeta, icon: string) => void
  /** Puts the cursor in the open page's own title; false when that page is not on screen. */
  focusTitle: () => boolean
}

const INDENT = 16
const shortcut = (key: string) => (typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform) ? `⌥⇧${key}` : `Alt+Shift+${key}`)

function MenuItem({ icon: Icon, label, hint, onClick, disabled, danger }: { icon: React.ComponentType<{ size?: number; className?: string }>; label: string; hint?: string; onClick: () => void; disabled?: boolean; danger?: boolean }) {
  return (
    <button disabled={disabled} className={cn('flex min-h-8 w-full items-center gap-2 rounded-md px-2 py-1 text-start hover:bg-muted disabled:opacity-40 disabled:hover:bg-transparent [@media(pointer:coarse)]:min-h-10', danger && 'text-destructive')} onClick={onClick}>
      <Icon size={15} className={cn('flex-none', !danger && 'text-ink-soft')} />
      <span className="min-w-0 flex-1 break-words">{label}</span>
      {hint && <kbd className="flex-none ps-4 font-sans text-[11px] text-ink-faint max-sm:hidden">{hint}</kbd>}
    </button>
  )
}

type View = 'menu' | 'icon' | 'move'

export function PageMenu({ page, pages, actions, onRename, tabbable = true, className, align = 'start' }: { page: PageMeta; pages: PageMeta[]; actions: PageActions; onRename: () => void; tabbable?: boolean; className?: (open: boolean) => string; align?: 'start' | 'end' }) {
  const { t } = useApp()
  const [open, setOpen] = useState(false)
  const [view, setView] = useState<View>('menu')
  const [query, setQuery] = useState('')
  const leave = (o: boolean) => { setOpen(o); if (!o) { setView('menu'); setQuery('') } }
  // After a choice the focus goes where the choice leads (a title being renamed, a new page), not back to this button.
  const chose = useRef(false)
  const run = (fn: () => void) => () => { chose.current = true; leave(false); fn() }
  const can = (how: Move) => !!shift(pages, page.id, how)
  const shiftBy = (how: Move) => { const to = shift(pages, page.id, how); if (to) actions.move(page.id, to) }
  const q = normal(query.trim())
  const targets = flatten(pages).filter((r) => !isWithin(pages, page.id, r.page.id))
  const shown = q ? targets.filter((r) => normal(`${r.page.title || t('Untitled')} ${ancestors(pages, r.page.id).map((a) => a.title).join(' ')}`).includes(q)) : targets
  const where = (p: PageMeta) => ancestors(pages, p.id).map((a) => a.title || t('Untitled')).join(' › ')
  const choose = (to: Placement | null) => () => { if (to) run(() => actions.move(page.id, to))() }
  const firstEnabled = () => shown.map((r) => placement(pages, page.id, r.page, 'inside')).find(Boolean) ?? null
  // The main page is the top of the list, and the way to "the top level": there is nothing above it. It cannot be moved, nor deleted while it has company.
  const isRoot = rootPage(pages)?.id === page.id
  const canMove = targets.some((r) => placement(pages, page.id, r.page, 'inside'))
  return (
    <Popover open={open} onOpenChange={leave}>
      <PopoverTrigger asChild>
        <button
          tabIndex={tabbable ? 0 : -1}
          title={t('More')}
          aria-label={t('More')}
          data-page-menu=""
          className={cn('grid size-6 place-items-center rounded text-ink-faint hover:bg-border hover:text-ink', className?.(open))}
          onClick={(e) => e.stopPropagation()}
        ><MoreHorizontal size={15} /></button>
      </PopoverTrigger>
      <PopoverContent
        align={align}
        data-page-menu-content=""
        className="flex w-max min-w-60 max-w-[min(26rem,calc(100vw-1rem))] flex-col gap-0.5 p-1.5 text-sm"
        onClick={(e) => e.stopPropagation()}
        onPointerDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
        onCloseAutoFocus={(e) => { if (chose.current) { e.preventDefault(); chose.current = false } }}
      >
        {view === 'menu' && (
          <>
            <MenuItem icon={Pencil} label={t('Rename')} hint="F2" onClick={run(onRename)} />
            <MenuItem icon={Smile} label={t('Change icon')} onClick={() => setView('icon')} />
            <MenuItem icon={Plus} label={t('Add a page inside')} onClick={run(() => actions.add(page.id))} />
            <MenuItem icon={Copy} label={t('Duplicate')} onClick={run(() => actions.duplicate(page))} />
            <div className="my-1 h-px bg-border" />
            <MenuItem icon={ArrowUp} label={t('Move up')} hint={shortcut('↑')} disabled={!can('up')} onClick={run(() => shiftBy('up'))} />
            <MenuItem icon={ArrowDown} label={t('Move down')} hint={shortcut('↓')} disabled={!can('down')} onClick={run(() => shiftBy('down'))} />
            <MenuItem icon={IndentIncrease} label={t('Into the page above')} hint={shortcut('→')} disabled={!can('indent')} onClick={run(() => shiftBy('indent'))} />
            <MenuItem icon={IndentDecrease} label={t('Out one level')} hint={shortcut('←')} disabled={!can('outdent')} onClick={run(() => shiftBy('outdent'))} />
            <MenuItem icon={CornerDownRight} label={t('Move to another page…')} disabled={!canMove} onClick={() => setView('move')} />
            <div className="my-1 h-px bg-border" />
            <MenuItem icon={Trash2} label={t('Delete')} hint="Del" danger disabled={isRoot && pages.length > 1} onClick={run(() => actions.remove(page))} />
          </>
        )}
        {view === 'icon' && (
          <>
            <button className="flex min-h-8 items-center gap-1.5 rounded-md px-2 text-start text-xs text-ink-faint hover:bg-muted" onClick={() => setView('menu')}><ArrowLeft size={13} className="rtl:-scale-x-100" />{t('Change icon')}</button>
            <PageIconPicker value={page.icon} onPick={(i) => run(() => actions.icon(page, i))()} />
          </>
        )}
        {view === 'move' && (
          <div className="flex min-w-0 flex-col gap-0.5">
            <button className="flex min-h-8 items-center gap-1.5 rounded-md px-2 text-start text-xs text-ink-faint hover:bg-muted" onClick={() => { setView('menu'); setQuery('') }}>
              <ArrowLeft size={13} className="flex-none rtl:-scale-x-100" /><span className="min-w-0 break-words">{t('Move «{name}» to').replace('{name}', () => page.title || t('Untitled'))}</span>
            </button>
            <label className="relative mx-1 mb-1 block">
              <Search size={14} aria-hidden className="pointer-events-none absolute start-2 top-1/2 -translate-y-1/2 text-ink-faint" />
              <input
                autoFocus
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') { e.preventDefault(); choose(firstEnabled())() }
                  if (e.key === 'ArrowDown') { e.preventDefault(); e.currentTarget.closest('[data-page-menu-content]')?.querySelector<HTMLElement>('[data-move-target]:not(:disabled)')?.focus() }
                }}
                placeholder={t('Find a page')}
                aria-label={t('Find a page')}
                className="h-8 w-full rounded-md border border-border bg-card ps-7 pe-2 text-sm text-ink outline-none placeholder:text-ink-faint focus:border-ink-faint"
              />
            </label>
            <div role="listbox" aria-label={t('Move «{name}» to').replace('{name}', () => page.title || t('Untitled'))} className="flex max-h-[min(320px,50dvh)] flex-col gap-0.5 overflow-auto">
              {shown.map((r) => {
                const to = placement(pages, page.id, r.page, 'inside')
                return (
                  <button key={r.page.id} data-move-target={r.page.id} disabled={!to} className="flex min-h-8 items-center gap-1.5 rounded-md pe-2 text-start hover:bg-muted disabled:opacity-40 disabled:hover:bg-transparent [@media(pointer:coarse)]:min-h-10" style={{ paddingInlineStart: q ? 8 : 8 + r.depth * INDENT }} title={where(r.page) || undefined} onClick={choose(to)}>
                    <PageIcon icon={r.page.icon} />
                    <span className="min-w-0 break-words">{r.page.title || t('Untitled')}{q && where(r.page) && <span className="block text-xs text-ink-faint">{where(r.page)}</span>}</span>
                  </button>
                )
              })}
              {!shown.length && <p className="px-2 py-2 text-xs text-ink-faint">{t('No page has that in its title')}</p>}
            </div>
          </div>
        )}
      </PopoverContent>
    </Popover>
  )
}
