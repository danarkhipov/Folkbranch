'use client'
// The "@" popup of the page editor: the words typed after "@" are the search (shown in a field at the top), each row is a face,
// the name and the years, the list scrolls, and the arrows, Enter, Escape and the mouse all work (the editor keeps the focus and
// sends the keys; this draws what it is told).
import { createContext, Fragment, useContext, useEffect, useRef } from 'react'
import type { DefaultReactSuggestionItem, SuggestionMenuProps } from '@blocknote/react'
import { Search } from 'lucide-react'
import { PersonRow } from '@/components/ui/person-row'
import { useApp } from '@/lib/client'
import { cn } from '@/lib/utils'
import type { PageMeta, Person } from '@/lib/types'
import { PageIcon } from '@/components/page-icon'

/** A person to mention, or a page to link to: the popup lists the people first, then the pages. */
export type MentionItem = DefaultReactSuggestionItem & ({ person: Person; page?: undefined } | { page: PageMeta; path: string; person?: undefined })

/** What has been typed after the "@", handed down from the editor, which is the one that hears it. */
export const MentionQuery = createContext('')
/** How many more pages fit what has been typed than are shown. */
export const MentionMore = createContext(0)

export function MentionMenu({ items: given, selectedIndex, onItemClick, loadingState }: SuggestionMenuProps<DefaultReactSuggestionItem>) {
  const items = given as MentionItem[]
  const { t } = useApp()
  const query = useContext(MentionQuery)
  const more = useContext(MentionMore)
  const firstPage = items.findIndex((x) => x.page)
  const list = useRef<HTMLDivElement>(null)
  useEffect(() => {
    list.current?.querySelector<HTMLElement>('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' })
  }, [selectedIndex, items])
  return (
    <div data-mention-menu="" className="flex w-[min(22rem,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-lg border border-border bg-card text-sm text-ink shadow-[0_8px_24px_rgb(60_45_20/.16)]" onMouseDown={(e) => e.preventDefault()}>
      <div data-mention-search="" className="flex h-9 flex-none items-center gap-2 border-b border-border px-3 text-ink-faint">
        <Search size={14} aria-hidden className="flex-none" />
        <span className={cn('min-w-0 flex-1 truncate', query ? 'text-ink' : '')}>{query || t('Search by name…')}</span>
      </div>
      <div ref={list} role="listbox" aria-label={t('Search by name…')} className="max-h-[min(18rem,calc(var(--app-h)*.4),calc(var(--menu-room,var(--app-h))-2.4rem))] overflow-y-auto overscroll-contain p-1">
        {items.map((item, i) => (
          <Fragment key={item.page ? `page-${item.page.id}` : item.person!.id}>
            {i === firstPage && <div role="presentation" data-mention-section="pages" className="px-2 pb-0.5 pt-1.5 text-[11px] font-medium uppercase tracking-wide text-ink-faint">{t('Pages')}</div>}
            <div
              role="option"
              aria-selected={i === selectedIndex}
              data-mention-kind={item.page ? 'page' : 'person'}
              className={cn('flex min-h-10 cursor-pointer items-center rounded-md px-2 py-1 pointer-coarse:min-h-11 hover:bg-muted', i === selectedIndex && 'bg-accent')}
              onClick={() => onItemClick?.(item)}
            >
              {item.page ? (
                <span className="flex min-w-0 flex-1 items-center gap-2" title={[item.path, item.page.title || t('Untitled')].filter(Boolean).join(' › ')}>
                  <PageIcon icon={item.page.icon} />
                  <span className="min-w-0 flex-1 break-words">{item.page.title || t('Untitled')}{item.path && <span className="block truncate text-xs text-ink-faint">{item.path}</span>}</span>
                </span>
              ) : <PersonRow person={item.person} />}
            </div>
          </Fragment>
        ))}
        {more > 0 && <p data-mention-more="" className="px-3 py-1.5 text-xs text-ink-faint">{t('More pages: keep typing')}</p>}
        {!items.length && loadingState !== 'loading-initial' && <p className="px-3 py-3 text-ink-faint">{t('Nobody found_hint')}</p>}
      </div>
    </div>
  )
}
