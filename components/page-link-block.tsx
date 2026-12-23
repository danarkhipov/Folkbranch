'use client'
// A page standing in the text of another page: one quiet line with the page's icon and its title as it is now (a rename follows),
// pressed to open. The block holds only the page's id. Taking it out of the text leaves the page where it is; a page that is gone
// leaves a line that says so, which whoever writes can remove, and which a reader does not see at all.
import { createContext, useContext } from 'react'
import { createReactBlockSpec } from '@blocknote/react'
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'

import { useApp } from '@/lib/client'
import { ancestors, flatten } from '@/lib/page-tree'
import type { PageMeta } from '@/lib/types'
import { PageIcon } from './page-icon'
import { PAGE_LINK_CONFIG } from '@/lib/page-schema'
import { IconButton } from '@/components/ui/icon-button'

export interface PageLinks {
  /** The person's pages; null until they are known, so a link is not called lost while they load. */
  pages: PageMeta[] | null
  open: (id: string) => void
}
export const PageLinkContext = createContext<PageLinks>({ pages: null, open: () => {} })

function PageLinkRow({ pageId, onRemove }: { pageId: string; onRemove: () => void }) {
  const { t, canEdit } = useApp()
  const { pages, open } = useContext(PageLinkContext)
  if (!pages) return <div className="h-8" />
  const page = pages.find((p) => p.id === pageId)
  if (!page) {
    // Someone reading has no use for a line about a page they cannot see.
    if (!canEdit) return null
    return (
      <div data-page-link-missing="" className="my-0.5 flex min-h-8 items-center gap-2 rounded-md px-1.5 text-sm text-ink-faint">
        <PageIcon icon="" className="opacity-40" />
        <span className="min-w-0 flex-1 break-words">{t('Page not found')}</span>
        <IconButton action="remove" size="xs" className="flex-none" onClick={onRemove} />
      </div>
    )
  }
  return (
    <div
      role="link"
      tabIndex={0}
      data-page-link={pageId}
      title={page.title || undefined}
      className="my-0.5 flex min-h-8 cursor-pointer items-center gap-2 rounded-md px-1.5 text-sm text-ink hover:bg-muted"
      onClick={() => open(pageId)}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(pageId) } }}
    >
      <PageIcon icon={page.icon} />
      <span className={`min-w-0 flex-1 break-words ${page.title ? 'font-medium underline decoration-border underline-offset-4' : 'text-ink-faint'}`}>{page.title || t('Untitled')}</span>
    </div>
  )
}

export const PageLinkBlock = createReactBlockSpec(
  PAGE_LINK_CONFIG,
  { render: (props) => <PageLinkRow pageId={props.block.props.pageId} onRemove={() => props.editor.removeBlocks([props.block])} /> },
)

/** Which of the person's pages to put in the text: a list with a search; the page being written is not one of them. */
export function LinkToPageDialog({ open, onOpenChange, pages, current, onPick }: { open: boolean; onOpenChange: (v: boolean) => void; pages: PageMeta[]; current: string; onPick: (id: string) => void }) {
  const { t } = useApp()
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="gap-0 overflow-hidden p-0 [&>[data-slot=dialog-close]]:top-1.5 [&>[data-slot=dialog-close]]:right-1.5 max-w-md sm:max-w-md max-sm:top-3 max-sm:translate-y-0" onCloseAutoFocus={(e) => e.preventDefault()}>
        <DialogTitle className="sr-only">{t('Link to page')}</DialogTitle>
        <Command>
          <CommandInput className="pr-14" placeholder={t('Find a page')} aria-label={t('Find a page')} />
          <CommandList className="max-h-[min(360px,calc(var(--app-h)*.55))]">
            <CommandEmpty>{t('No page has that in its title')}</CommandEmpty>
            {flatten(pages).filter((r) => r.page.id !== current).map((r) => {
              const path = ancestors(pages, r.page.id).map((a) => a.title || t('Untitled')).join(' › ')
              return (
                <CommandItem key={r.page.id} value={`${r.page.title || t('Untitled')} ${path} ${r.page.id}`} onSelect={() => { onOpenChange(false); onPick(r.page.id) }}>
                  <PageIcon icon={r.page.icon} />
                  <span className="min-w-0 flex-1 break-words">{r.page.title || t('Untitled')}{path && <span className="block text-xs text-ink-faint">{path}</span>}</span>
                </CommandItem>
              )
            })}
          </CommandList>
        </Command>
      </DialogContent>
    </Dialog>
  )
}
