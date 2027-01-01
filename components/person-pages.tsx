'use client'
// The Biography tab: a person's pages the way writing apps with many pages keep them (Notion, Google Docs' tabs, Apple Notes).
// Wide enough (an expanded card, or a wide one), it has two panes: the tree of pages on the left, always in sight, and the open
// page on the right. Narrow, it is one pane at a time: the list of pages, and the page with a way back to the list and the path
// to it. On a phone the page is always there and the list is a sheet over it. Either way the text stands in a reading column of its own width and never stretches across a wide card.
import { flushSync } from 'react-dom'
import { useEffect, useRef, useState } from 'react'
import { lazyPart } from './lazy'
import { BookOpen, FilePlus2, PanelLeftOpen } from 'lucide-react'
import { useApp } from '@/lib/client'
import { cn } from '@/lib/utils'
import { ancestors, flatten } from '@/lib/page-tree'
import type { Person } from '@/lib/types'
import { PageCrumbs } from './page-crumbs'
import { goToHeading, Outline, useActiveHeading } from './page-index'
import { PanelEdge, useStoredSize } from './panel-size'
import { Button } from '@/components/ui/button'
import { usePhone } from '@/components/hooks/use-phone'
import { toTabs } from './card-scroll'
import { NoAnswer, unanswered } from '@/components/ui/no-answer'
import { ContentsMenu, ListSheet, Neighbours, Overview, PaneButton } from './person-page-list'
import { NONE, useBiography, useMeasured, useRememberedPlace, type View } from './use-person-pages'
import { usePageActions } from './use-page-actions'
// Warm the editor on intent to open Biography. Keep its early rank for idle and offline preparation.
const PageEditor = lazyPart(() => import('./editor/page-editor').then((m) => m.default), { frame: 'fill', rank: 2, name: 'pages' })

const TREE_HOME = 280
/** What the open page keeps for itself, however wide the list is dragged. */
const PAGE_MIN = 440
/** Narrower than this, two panes would squeeze the text: one pane at a time. */
const ROOM_FOR_TWO = 720
/** A rail at least this wide has room for the date of each page's last change. */
const ROOM_FOR_DATES = 380

export function Pages({ person, full, startAt }: { person: Person; full?: boolean; startAt?: string; onDetails?: () => void }) {
  const { t, canEdit } = useApp()
  const biography = useBiography(person, startAt)
  const { asked, pages, openId, setTyped, chosenView, setView, motion, fresh, untouched, headings, setHeadings, refresh } = biography
  const { isFetched } = asked
  const [railState, setRailState] = useStoredSize('pages-sidebar', 1, (n) => (n === 2 ? 2 : 1))
  const [treeW, setTreeW] = useStoredSize('pages-tree-width', TREE_HOME, (w) => Math.round(Math.max(200, Math.min(w, 520))))
  const [contentsOpen, setContentsOpen] = useState(false)
  const { ref: root, attach, width } = useMeasured(full)
  const box = useRef<HTMLDivElement>(null)
  const focusRowAfterRef = useRef<string | null>(null)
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
  useRememberedPlace(person.id, isFetched && !!pages.length, selected?.id, chosenView, view)

  // On a phone the card scrolls as a whole: another page is read from its title.
  const openedId = selected?.id
  useEffect(() => { if (phone) toTabs(root.current?.closest<HTMLElement>('aside.panel')) }, [phone, openedId]) // eslint-disable-line react-hooks/exhaustive-deps

  // Back on the list, the page just left is where the keyboard is.
  useEffect(() => {
    const id = focusRowAfterRef.current
    if (view !== 'list' || !id) return
    focusRowAfterRef.current = null
    const row = root.current?.querySelector<HTMLElement>(`[data-tree-row="${CSS.escape(id)}"]`)
    row?.focus({ preventScroll: true })
    row?.scrollIntoView({ block: 'nearest' })
  }, [view, root])

  const { actions, open, add, toList } = usePageActions({ person, biography, view, twoPane, selected, root, box, focusRowAfterRef })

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

  // One way to the list at a time: where there is room for it beside the page it comes back there, otherwise it takes the page's place.
  const listWay = !phone && !twoPane && !roomForTwo && (pages.length > 1 || canEdit)
  // On a phone the path is the first thing in the line of pages under the title, and the page's "…" holds its contents.
  const showHeader = !phone && !!selected && (listWay || crumbs.length > 0)
  const contentsInMenu = phone && canEdit
  const railWay = !twoPane && roomForTwo && <PaneButton label={t('Show the page list')} onClick={() => setRailState(1)}><PanelLeftOpen size={16} /></PaneButton>
  const tools = !contentsInMenu && shown.length > 0 && (
    <ContentsMenu labeled={listWay && !crumbs.length} open={contentsOpen} onOpenChange={setContentsOpen} shown={shown} active={active} onGo={goTo} />
  )
  const header = selected && showHeader && (
    <div data-page-header="" className="flex min-h-8 flex-none flex-wrap items-center gap-x-0.5 px-2 pointer-coarse:min-h-11 pointer-coarse:gap-x-2">
      {railWay}
      {listWay && <Button variant="ghost" size="xs" data-all-pages="" aria-label={t('All pages')} onClick={toList}>{t('Pages')} · {pages.length}</Button>}
      {crumbs.length > 0 && <PageCrumbs pages={pages} page={selected} onOpen={open} />}
      {tools}
      {listWay && canEdit && pages.length === 1 && <Button variant="ghost" size="xs" className="ms-auto" leading={FilePlus2} onClick={() => add(selected.id)}>{t('New subpage')}</Button>}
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
