'use client'
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Check, Search, Heading1, Heading2, Heading3, List, ListCollapse, ListOrdered, ListTodo, Pilcrow, Quote, SquareCode } from 'lucide-react'
import { useApp } from '@/lib/client'
import { Button } from './button'
import { SearchField } from './search-field'
import './block-type-menu.css'

/** What a block of text can be turned into (Notion's "Turn into"), named as BlockNote's slash menu names them. */
export const BLOCK_TYPES: { key: 'paragraph' | 'heading' | 'heading_2' | 'heading_3' | 'bullet_list' | 'numbered_list' | 'check_list' | 'toggle_list' | 'quote' | 'code_block'; type: string; level?: number; icon: typeof Pilcrow }[] = [
  { key: 'paragraph', type: 'paragraph', icon: Pilcrow },
  { key: 'heading', type: 'heading', level: 1, icon: Heading1 },
  { key: 'heading_2', type: 'heading', level: 2, icon: Heading2 },
  { key: 'heading_3', type: 'heading', level: 3, icon: Heading3 },
  { key: 'bullet_list', type: 'bulletListItem', icon: List },
  { key: 'numbered_list', type: 'numberedListItem', icon: ListOrdered },
  { key: 'check_list', type: 'checkListItem', icon: ListTodo },
  { key: 'toggle_list', type: 'toggleListItem', icon: ListCollapse },
  { key: 'quote', type: 'quote', icon: Quote },
  { key: 'code_block', type: 'codeBlock', icon: SquareCode },
]

export function useBlockLabel() {
  const { t } = useApp()
  return (kind: typeof BLOCK_TYPES[number]) => {
    switch (kind.key) {
      case 'numbered_list': return t('Numbered list')
      case 'bullet_list': return t('Bullet list')
      case 'check_list': return t('Checklist')
      case 'toggle_list': return t('Toggle list')
      case 'paragraph': return t('Text')
      case 'code_block': return t('Code')
      case 'quote': return t('Quote')
      default: return t('Heading {level}').replace('{level}', String(kind.level ?? 1))
    }
  }
}

export function matchesType(block: { type: string; props: object }, kind: typeof BLOCK_TYPES[number]) {
  return block.type === kind.type && (!kind.level || (block.props as { level?: number }).level === kind.level)
}

export type BlockOption = {
  key?: string; title: string; aliases?: string[]; group?: string; current?: boolean
  badge?: string; icon?: ReactNode; onItemClick: () => void
}

type Props = {
  title: string; empty: string; options: BlockOption[]; anchor: HTMLElement; caret?: DOMRect
  query?: string; onClose: () => void; onChoose: (item: BlockOption) => void
}

export function BlockTypeMenu({ title, empty, options, anchor, caret, query, onClose, onChoose }: Props) {
  const { t } = useApp()
  const id = useId()
  const root = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const [filter, setFilter] = useState('')
  const [cursor, setCursor] = useState({ query, index: 0 })
  const index = cursor.query === query ? cursor.index : 0
  const setIndex = (index: number) => setCursor({ query, index })
  const search = (query ?? filter).toLowerCase().trim()
  const items = options.filter(item => [item.title, ...(item.aliases ?? [])].some(s => s.toLowerCase().includes(search)))
  const selected = Math.min(index, items.length - 1)
  const slash = query !== undefined
  const activeId = selected >= 0 ? id + '-' + selected : undefined

  // Keep the input line clear. Round available space down to whole rows, including group labels.
  useLayoutEffect(() => {
    const box = root.current!
    const rows = list.current!
    const vv = window.visualViewport
    const place = () => {
      const top = (vv?.offsetTop ?? 0) + 6
      const left = (vv?.offsetLeft ?? 0) + 6
      // The mobile toolbar remains mounted while the menu takes focus. Reserve its row above the keyboard.
      const bar = document.querySelector('.bn-mobile-formatting-toolbar .bn-toolbar')?.getBoundingClientRect()
      const bottom = Math.min(top + (vv?.height ?? innerHeight) - 12, bar?.height ? bar.top - 6 : Infinity)
      const right = left + (vv?.width ?? innerWidth) - 12
      const phone = innerWidth < 700
      const line = caret ?? anchor.getBoundingClientRect()
      const y = Math.min(bottom, Math.max(top, line.top))
      const end = Math.min(bottom, line.bottom, y + 44)
      const below = bottom - end - 6
      const above = y - top - 6
      const up = !phone && below < 390 && above > below
      const row = parseFloat(getComputedStyle(box).getPropertyValue('--menu-row'))
      const room = phone ? Math.max(below, Math.min(180, (bottom - top) * .6)) : up ? above : below
      const overhead = box.offsetHeight - rows.offsetHeight
      const count = Math.min(10, Math.max(1, Math.floor((room - overhead) / row)))
      rows.style.maxHeight = count * row + 'px'
      box.style.width = Math.min(right - left, phone ? Infinity : 300) + 'px'
      const edge = anchor.closest('aside.panel')?.getBoundingClientRect()
      const x = Math.min((edge?.right ?? right + 6) - 6, right) - box.offsetWidth
      box.style.left = (phone ? left : Math.max(left, Math.min(x, line.left))) + 'px'
      box.style.top = Math.max(top, Math.min(bottom - box.offsetHeight, phone ? bottom : up ? y - box.offsetHeight - 6 : end + 6)) + 'px'
    }
    if (innerWidth < 700 && anchor.getBoundingClientRect().bottom > (vv?.height ?? innerHeight) - 190) {
      anchor.scrollIntoView({ block: 'start', behavior: 'instant' })
    }
    place()
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    vv?.addEventListener('resize', place)
    vv?.addEventListener('scroll', place)
    return () => {
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
      vv?.removeEventListener('resize', place)
      vv?.removeEventListener('scroll', place)
    }
  }, [anchor, caret, items.length])

  const lastMatch = useRef(0)
  useEffect(() => {
    if (items.length) lastMatch.current = search.length
    else if (slash && search.length > lastMatch.current + 3) onClose()
  }, [items.length, search, slash, onClose])
  useEffect(() => {
    const outside = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) onClose() }
    const key = (e: KeyboardEvent) => {
      if (e.isComposing) return
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        if (items.length) setIndex((selected + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length)
      } else if (e.key === 'Enter' && items[selected]) onChoose(items[selected])
      else if (items.length && (e.key === 'PageDown' || e.key === 'PageUp')) setIndex(e.key === 'PageDown' ? items.length - 1 : 0)
      else if (e.key === 'Escape' || e.key === 'Tab') onClose()
      else return
      e.preventDefault()
      e.stopPropagation()
    }
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('keydown', key, true)
    return () => {
      document.removeEventListener('pointerdown', outside, true)
      document.removeEventListener('keydown', key, true)
    }
  })
  useLayoutEffect(() => {
    const rows = list.current!
    const active = rows.querySelector<HTMLElement>('[aria-selected=true]')
    if (!active) return
    if (active.offsetTop < rows.scrollTop) rows.scrollTop = active.offsetTop
    if (active.offsetTop + active.offsetHeight > rows.scrollTop + rows.clientHeight) rows.scrollTop = active.offsetTop + active.offsetHeight - rows.clientHeight
  }, [selected, search])

  return createPortal(
    <div ref={root} data-block-types="" className={slash ? 'bn-suggestion-menu' : 'bn-turn-into'}
      onMouseDown={e => { if (!(e.target instanceof HTMLInputElement)) e.preventDefault() }}>
      <header><strong>{title}</strong>
        {slash ? <><Search size={14} /><span>{query || t('Search')}</span></> :
          <SearchField autoFocus role="combobox" aria-expanded="true" aria-controls={id} aria-activedescendant={activeId} aria-label={t('Search')} placeholder={t('Search')} value={filter} onValueChange={value => { setFilter(value); setIndex(0) }} />}
      </header>
      <div ref={list} id={id} role="listbox" aria-label={title} aria-activedescendant={activeId}>
        {!items.length && <small>{empty}</small>}
        {items.map((item, i) => <div key={item.key ?? item.title}>
          {item.group && item.group !== items[i-1]?.group && <small>{item.group}</small>}
          <Button variant="bare" type="button" tabIndex={-1} role="option" id={id + '-' + i} aria-selected={i === selected}
            data-turn-into-kind={item.current !== undefined ? item.key : undefined} className={slash ? 'bn-suggestion-menu-item' : undefined}
            onPointerMove={e => { if (e.pointerType === 'mouse') setIndex(i) }} onClick={() => onChoose(item)}>
            {item.icon}<span>{item.title}</span>{item.current && <Check size={15} />}{item.badge && <kbd>{item.badge}</kbd>}
          </Button>
        </div>)}
      </div>
    </div>, document.body)
}
