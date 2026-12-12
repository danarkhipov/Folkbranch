'use client'
// Under a page's title: the pages inside it, as one quiet line that folds. The ones the text does not mention stand first (this is
// the only place they show), then the ones that are in the text, marked so. Nothing of the kind is drawn below the text.
import { useState } from 'react'
import { ChevronRight, CornerDownRight, Plus } from 'lucide-react'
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
      <button onClick={() => onOpen(k.id)} title={k.title || undefined} data-subpage={k.id} className="flex h-7 max-w-56 items-center gap-1.5 rounded-md border border-border px-2 text-sm text-ink hover:bg-muted [@media(pointer:coarse)]:h-9">
        <PageIcon icon={k.icon} />
        <span className={cn('min-w-0 truncate', !k.title && 'text-ink-faint')}>{k.title || t('Untitled')}</span>
        {mark && <CornerDownRight size={12} aria-label={t('In the text')} className="flex-none text-ink-faint" />}
      </button>
    </li>
  )
  const add = canEdit && (
    <li>
      <button onClick={() => onAdd(page.id)} title={t('Add a page inside')} aria-label={t('Add a page inside')} className="grid size-7 place-items-center rounded-md border border-dashed border-border text-ink-faint hover:bg-muted hover:text-ink [@media(pointer:coarse)]:size-9"><Plus size={14} /></button>
    </li>
  )
  return (
    <section aria-label={t('Pages inside this one')} data-subpages="" className={cn('flex flex-col gap-1 pb-2', className)}>
      {kids.length > 0 && (
        <button onClick={toggle} aria-expanded={open} className="flex h-7 w-fit items-center gap-1 rounded-md pe-2 text-xs font-medium text-ink-faint hover:text-ink">
          <ChevronRight size={14} className={cn('transition-transform duration-150 motion-reduce:transition-none', open ? 'rotate-90' : 'rtl:-scale-x-100')} />
          {t('Pages inside this one')} · {kids.length}
        </button>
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
