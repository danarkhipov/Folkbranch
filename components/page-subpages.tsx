'use client'
// Under a page's title: the pages inside it, as one quiet line that folds. The ones the text does not mention stand first (this is
// the only place they show), then the ones that are in the text, marked so. Nothing of the kind is drawn below the text.
import { useState } from 'react'
import { ChevronRight, CornerDownRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Chip } from '@/components/ui/chip'
import { IconButton } from '@/components/ui/icon-button'
import { useApp } from '@/lib/client'
import { childrenOf } from '@/lib/page-tree'
import { cn } from '@/lib/utils'
import type { PageMeta } from '@/lib/types'
import { PageIcon } from './page-icon'

const KEY = (id: string) => `pages-inside-open:${id}`
function readOpen(id: string): boolean | null {
  try {
    const v = localStorage.getItem(KEY(id))
    return v === '1' ? true : v === '0' ? false : null
  } catch { return null }
}

export function SubPages({ pages, page, placed, onOpen, onAdd, className }: { pages: PageMeta[]; page: PageMeta; placed: ReadonlySet<string>; onOpen: (id: string) => void; onAdd: (parent: string) => void; className?: string }) {
  const { t, canEdit } = useApp()
  const kids = childrenOf(pages, page.id)
  const loose = kids.filter((k) => !placed.has(k.id))
  const inText = kids.filter((k) => placed.has(k.id))
  const [chosen, setChosen] = useState<boolean | null>(() => readOpen(page.id))
  if (!kids.length && !canEdit) return null
  // Open when there are pages the text does not carry, until the reader says otherwise.
  const open = chosen ?? loose.length > 0
  const toggle = () => {
    setChosen(!open)
    try { localStorage.setItem(KEY(page.id), open ? '0' : '1') } catch {}
  }
  const chip = (k: PageMeta, mark: boolean) => (
    <li key={k.id}>
      <Chip onClick={() => onOpen(k.id)} size="sm" title={k.title || undefined} data-subpage={k.id} className="max-w-56 text-sm text-ink" leading={<PageIcon icon={k.icon} />}>
        <span className={cn('min-w-0 truncate', !k.title && 'text-ink-faint')}>{k.title || t('Untitled')}</span>
        {mark && <CornerDownRight size={12} aria-label={t('In the text')} className="flex-none text-ink-faint" />}
      </Chip>
    </li>
  )
  const add = canEdit && (
    <li>
      <IconButton action="add" size="xs" aria-label={t('Add a page inside')} onClick={() => onAdd(page.id)} />
    </li>
  )
  return (
    <section aria-label={t('Pages inside this one')} data-subpages="" className={cn('flex flex-col gap-1 pb-2', className)}>
      {kids.length > 0 && (
        <Button variant="ghost" size="xs" onClick={toggle} aria-expanded={open} className="w-fit font-medium text-ink-faint">
          <ChevronRight size={14} className={cn('transition-transform duration-150 motion-reduce:transition-none', open ? 'rotate-90' : 'rtl:-scale-x-100')} />
          {t('Pages inside this one')} · {kids.length}
        </Button>
      )}
      {(open || !kids.length) && (
        <ul className="flex flex-wrap items-center gap-1.5">
          {loose.map((k) => chip(k, false))}
          {inText.map((k) => chip(k, true))}
          {add}
        </ul>
      )}
    </section>
  )
}
