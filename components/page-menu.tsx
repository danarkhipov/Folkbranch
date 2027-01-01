'use client'
// The menu of one page: the same in the tree beside each row and in the open page's own header, so the two never differ.
// Rename, change the icon, add a page inside, duplicate, the four moves, move to another page (picked from a list with a search,
// the main page at its head), delete (not for the main page while there are others). The menu is as wide as its longest line (up to the window); a label wraps rather than being cut.
import { useRef, useState, type ComponentProps, type ReactNode } from 'react'
import { ArrowDown, ArrowUp, CopyPlus, CornerDownRight, IndentDecrease, IndentIncrease, List, Smile, TableOfContents } from 'lucide-react'
import { ACTIONS } from '@/components/ui/actions'
import { IconButton } from '@/components/ui/icon-button'
import { SearchField } from '@/components/ui/search-field'
import { MenuRow } from '@/components/ui/menu'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useT } from '@/lib/client'
import { cn } from '@/lib/utils'
import { normal } from '@/lib/search/words'
import { ancestors, flatten, isWithin, placement, rootPage, shift, type Move, type Placement } from '@/lib/page-tree'
import type { PageMeta } from '@/lib/types'
import { usePhone } from '@/components/hooks/use-phone'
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

function Item({ icon, label, hint, onClick, disabled, danger }: { icon: ComponentProps<typeof MenuRow>['icon']; label: string; hint?: string; onClick: () => void; disabled?: boolean; danger?: boolean }) {
  // A phone shows what can be done now, and no shortcuts of a keyboard.
  const phone = usePhone()
  if (phone && disabled) return null
  return <MenuRow icon={icon} hint={phone ? undefined : hint} tone={danger ? 'danger' : undefined} disabled={disabled} onClick={onClick}>{label}</MenuRow>
}

type View = 'menu' | 'icon' | 'move' | 'contents'

export function PageMenu({ page, pages, actions, onRename, tabbable = true, label, className, align = 'start', onList, contents }: { page: PageMeta; pages: PageMeta[]; actions: PageActions; onRename: () => void; tabbable?: boolean; label?: string; className?: (open: boolean) => string; align?: 'start' | 'end'; /** On a phone, where the title has no room for more buttons: the way to the list of pages, and the page's contents. */ onList?: () => void; contents?: ReactNode }) {
  const t = useT()
  const menuLabel = label ?? t('More')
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
        <IconButton
          action="more"
          size="xs"
          tabIndex={tabbable ? 0 : -1}
          aria-label={menuLabel} title={menuLabel}
          data-page-menu=""
          className={cn('size-6 min-h-0 min-w-0 rounded hover:bg-border [&_svg]:size-[15px]', className?.(open))}
          onClick={(e) => e.stopPropagation()}
        />
      </PopoverTrigger>
      <PopoverContent
        align={align}
        collisionPadding={8}
        data-page-menu-content=""
        className="flex max-h-[min(var(--radix-popover-content-available-height),calc(var(--app-h)-1rem))] w-max min-w-60 max-w-[min(26rem,calc(100vw-1rem))] flex-col gap-0.5 overflow-y-auto overscroll-contain p-1.5 text-sm [&>[data-kit=menu-item]]:shrink-0"
        onClick={(e) => e.stopPropagation()}
        onPointerDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
        onOpenAutoFocus={(e) => { if (window.matchMedia('(pointer: coarse)').matches) e.preventDefault() }}
        onCloseAutoFocus={(e) => { if (chose.current) { e.preventDefault(); chose.current = false } }}
      >
        {view === 'menu' && (
          <>
            {onList && <Item icon={List} label={t('All pages')} onClick={run(onList)} />}
            {contents && <Item icon={TableOfContents} label={t('Contents')} onClick={() => setView('contents')} />}
            {(onList || contents) && <div className="my-1 h-px bg-border" />}
            <Item icon={ACTIONS.edit.icon} label={t('Rename')} hint="F2" onClick={run(onRename)} />
            <Item icon={Smile} label={t('Change icon')} onClick={() => setView('icon')} />
            <Item icon={ACTIONS.add.icon} label={t('Add a page inside')} onClick={run(() => actions.add(page.id))} />
            <Item icon={CopyPlus} label={t('Duplicate')} onClick={run(() => actions.duplicate(page))} />
            <div className="my-1 h-px bg-border" />
            <Item icon={ArrowUp} label={t('Move up')} hint={shortcut('↑')} disabled={!can('up')} onClick={run(() => shiftBy('up'))} />
            <Item icon={ArrowDown} label={t('Move down')} hint={shortcut('↓')} disabled={!can('down')} onClick={run(() => shiftBy('down'))} />
            <Item icon={IndentIncrease} label={t('Into the page above')} hint={shortcut('→')} disabled={!can('indent')} onClick={run(() => shiftBy('indent'))} />
            <Item icon={IndentDecrease} label={t('Out one level')} hint={shortcut('←')} disabled={!can('outdent')} onClick={run(() => shiftBy('outdent'))} />
            <Item icon={CornerDownRight} label={t('Move to another page…')} disabled={!canMove} onClick={() => setView('move')} />
            <div className="my-1 h-px bg-border" />
            <Item icon={ACTIONS.delete.icon} label={t('Delete')} hint="Del" danger disabled={isRoot && pages.length > 1} onClick={run(() => actions.remove(page))} />
          </>
        )}
        {view === 'contents' && contents && (
          <>
            <MenuRow action="back" className="text-ink-faint" onClick={() => setView('menu')}>{t('Contents')}</MenuRow>
            {/* A press on a heading goes there and closes the menu. */}
            <div onClick={run(() => {})}>{contents}</div>
          </>
        )}
        {view === 'icon' && (
          <>
            <MenuRow action="back" className="text-ink-faint" onClick={() => setView('menu')}>{t('Change icon')}</MenuRow>
            <PageIconPicker value={page.icon} onPick={(i) => run(() => actions.icon(page, i))()} />
          </>
        )}
        {view === 'move' && (
          <div className="flex min-w-0 flex-col gap-0.5">
            <MenuRow action="back" className="text-ink-faint" onClick={() => { setView('menu'); setQuery('') }}>{t('Move «{name}» to').replace('{name}', () => page.title || t('Untitled'))}</MenuRow>
            <div className="mx-1 my-1.5">
              <SearchField
                autoFocus
                value={query}
                onValueChange={setQuery}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') { e.preventDefault(); choose(firstEnabled())() }
                  if (e.key === 'ArrowDown') { e.preventDefault(); e.currentTarget.closest('[data-page-menu-content]')?.querySelector<HTMLElement>('[data-move-target]:not(:disabled)')?.focus() }
                }}
                placeholder={t('Find a page')}
                aria-label={t('Find a page')}
              />
            </div>
            <div role="listbox" aria-label={t('Move «{name}» to').replace('{name}', () => page.title || t('Untitled'))} className="flex max-h-[min(320px,calc(var(--app-h)*.5))] flex-col gap-0.5 overflow-auto">
              {shown.map((r) => {
                const to = placement(pages, page.id, r.page, 'inside')
                return (
                  <MenuRow key={r.page.id} data-move-target={r.page.id} disabled={!to} style={{ paddingInlineStart: q ? 8 : 8 + r.depth * INDENT }} title={where(r.page) || undefined} onClick={choose(to)}>
                    <span className="flex min-w-0 items-center gap-1.5"><PageIcon icon={r.page.icon} /><span className="min-w-0 break-words">{r.page.title || t('Untitled')}{q && where(r.page) && <span className="block text-xs text-ink-faint">{where(r.page)}</span>}</span></span>
                  </MenuRow>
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
