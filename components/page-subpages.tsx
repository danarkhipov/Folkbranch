'use client'
// Under a page's title: the pages inside it, as one quiet line that folds. The ones the text does not mention stand first (this is
// the only place they show), then the ones that are in the text, marked so. Nothing of the kind is drawn below the text.
import { useState } from 'react'
import { ChevronRight, CornerDownRight, List } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Chip } from '@/components/ui/chip'
import { ActionIcon } from '@/components/ui/action-button'
import { useApp } from '@/lib/client'
import { ancestors, childrenOf } from '@/lib/page-tree'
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
  // No pages inside yet: nothing is drawn. A page inside is made from the "+" of the page list, the page's menu or "/" in the text.
  if (!kids.length) return null
  // Open when there are pages the text does not carry, until the reader says otherwise.
  const open = chosen ?? loose.length > 0
  const toggle = () => {
    setChosen(!open)
    try { localStorage.setItem(KEY(page.id), open ? '0' : '1') } catch {}
  }
  const chip = (k: PageMeta, mark: boolean) => (
    <li key={k.id} className="min-w-0 max-w-full">
      <Chip onClick={() => onOpen(k.id)} size="sm" title={k.title || undefined} data-subpage={k.id} className="text-sm text-ink" leading={<PageIcon icon={k.icon} />}>
        <span className={cn('min-w-0 truncate', !k.title && 'text-ink-faint')}>{k.title || t('Untitled')}</span>
        {mark && <CornerDownRight size={12} aria-label={t('In the text')} className="flex-none text-ink-faint" />}
      </Chip>
    </li>
  )
  // With its name beside it: a bare "+" did not say what it makes.
  const add = canEdit && (
    <Button variant="ghost" size="xs" data-add-subpage="" onClick={() => onAdd(page.id)} className="font-normal text-ink-faint"><ActionIcon action="add" size={14} />{t('New subpage')}</Button>
  )
  return (
    <section aria-label={t('Pages inside this one')} data-subpages="" className={cn('pb-1', className)}>
      {/* The heading and the pages share their lines: with one or two pages inside, one line holds it all. */}
      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
        <Button variant="ghost" size="xs" onClick={toggle} aria-expanded={open} className="-ms-2 w-fit font-medium text-ink-faint">
          <ChevronRight size={14} className={cn('transition-transform duration-150 motion-reduce:transition-none', open ? 'rotate-90' : 'rtl:-scale-x-100')} />
          {t('Pages inside this one')} · {kids.length}
        </Button>
        {add}
        {open && (
          <ul className="contents">
            {loose.map((k) => chip(k, false))}
            {inText.map((k) => chip(k, true))}
          </ul>
        )}
      </div>
    </section>
  )
}

/**
 * The same on a phone: one line for every way from this page to another, that slides sideways when it is longer than the screen. The
 * list of all pages, the page this one is inside of, the pages inside it, and a new one.
 */
export function PageLine({ pages, page, onOpen, onAdd, onList }: { pages: PageMeta[]; page: PageMeta; onOpen: (id: string) => void; onAdd: (parent: string) => void; onList: () => void }) {
  const { t, canEdit } = useApp()
  const kids = childrenOf(pages, page.id)
  const parent = ancestors(pages, page.id).at(-1)
  // A single page has nowhere to go: a page inside it is made from its menu.
  if (pages.length < 2) return null
  const name = (p: PageMeta) => <span className={cn('max-w-[14rem] truncate', !p.title && 'text-ink-faint')}>{p.title || t('Untitled')}</span>
  return (
    <nav aria-label={t('Pages')} data-page-line="" className="page-line">
      <Button variant="bare" className="page-line-item" onClick={onList} aria-label={t('All pages')} data-all-pages=""><List size={16} aria-hidden /><span className="tabular-nums">{pages.length}</span></Button>
      {parent && <Button variant="bare" className="page-line-item" onClick={() => onOpen(parent.id)} aria-label={`${t('Where this page is')}: ${parent.title || t('Untitled')}`} data-crumb={parent.id}><PageIcon icon={parent.icon} />{name(parent)}</Button>}
      {kids.map((k) => <Button variant="bare" key={k.id} className="page-line-item" onClick={() => onOpen(k.id)} data-subpage={k.id}><PageIcon icon={k.icon} />{name(k)}</Button>)}
      {canEdit && kids.length > 0 && <Button variant="bare" className="page-line-item quiet" onClick={() => onAdd(page.id)} data-add-subpage=""><ActionIcon action="add" size={14} />{t('New subpage')}</Button>}
    </nav>
  )
}
