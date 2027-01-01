'use client'
// Above the text: the icon and title, the page's menu, who else is editing, and the ways to the other pages.
import type { ReactNode, RefObject } from 'react'
import { useApp } from '@/lib/client'
import type { DocHandle } from '@/lib/sync/doc-provider'
import type { PageMeta } from '@/lib/types'
import { Collaborators } from '../collaborators'
import { GrowText, ReadText } from '../person-fields'
import { PageIconButton } from '../page-icon-button'
import { PageMenu, type PageActions } from '../page-menu'
import { PageLine, SubPages } from '../page-subpages'

export interface PageHeadProps {
  title: string
  meta: PageMeta | undefined
  pages: PageMeta[]
  actions: PageActions
  collab?: DocHandle
  titleBox: RefObject<HTMLDivElement | null>
  placed: ReadonlySet<string>
  gutter: string
  focusTitle?: boolean
  pageMenu: boolean
  tools?: ReactNode
  phone: boolean
  onList?: () => void
  contents?: ReactNode
  /** A draft is offered: the title waits for the choice. */
  readOnly: boolean
  onTitle: (value: string) => void
  onEnter: () => void
}

export function PageHead({ title, meta, pages, actions, collab, titleBox, placed, gutter, focusTitle, pageMenu, tools, phone, onList, contents, readOnly, onTitle, onEnter }: PageHeadProps) {
  const { t, canEdit } = useApp()
  // On a phone the line of pages is shown, and what stands at its end (who else is editing) is part of it.
  const line = !!meta && phone && !!onList && (canEdit || pages.length > 1)
  return (
    <>
      <div data-page-head="" data-long={title.length > 26 || undefined} className="flex items-start gap-1 pb-1 pt-1.5 font-serif text-[1.75rem] font-medium leading-[1.3]">
        <PageIconButton size="title" icon={meta?.icon} canEdit={canEdit && !!meta} onPick={(icon) => meta && actions.icon(meta, icon)} />
        <div ref={titleBox} data-page-title-box="" className="min-w-0 flex-1">
          {canEdit
            ? <GrowText value={title} maxLength={1000} data-page-title="" autoFocus={focusTitle} aria-label={t('Title_name')} placeholder={t('Untitled')} readOnly={readOnly} onChange={(e) => onTitle(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (!e.nativeEvent.isComposing) onEnter() } }} />
            : <ReadText value={title} />}
        </div>
        {tools}
        {/* On a computer it stands in the title's row, beside the menu: a row of its own pushed the text down whenever someone came. */}
        {collab && !phone && <div className="flex flex-none [&>*]:mt-2.5"><Collaborators awareness={collab.awareness} /></div>}
        {canEdit && meta && pageMenu && <PageMenu label={t('Page actions')} page={meta} pages={pages} actions={actions} align="end" onRename={() => { actions.focusTitle() }} contents={contents} className={() => 'size-8 flex-none text-base'} />}
      </div>
      {/* On a phone: beside the title it took the room of a word, and a row of its own pushed the text down as someone came. So it stands at
          the end of the line of pages (which gives up that much width, its height does not change); with no line of pages it lies over the gap. */}
      {collab && phone && !line && <div className="relative z-2 h-0 [&>*]:absolute [&>*]:end-3 [&>*]:top-2.5 [&>*]:mt-0 [&>*]:shadow-sm"><Collaborators awareness={collab.awareness} /></div>}
      {line && (
        <div className="flex items-center">
          <PageLine className="min-w-0 flex-1" pages={pages} page={meta} onOpen={actions.open} onAdd={(parent) => actions.add(parent)} onList={onList} />
          {collab && <div className="flex flex-none pe-3 [&>*]:mt-0"><Collaborators awareness={collab.awareness} /></div>}
        </div>
      )}
      {meta && !phone && <SubPages pages={pages} page={meta} placed={placed} onOpen={actions.open} onAdd={(parent) => actions.add(parent)} className={gutter} />}
    </>
  )
}
