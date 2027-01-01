'use client'
import { useState, type ComponentProps, type ReactNode } from 'react'
import { Check } from 'lucide-react'
import { useWords } from '@/lib/client'
import { findOptions } from '@/lib/person-search'
import { cn } from '@/lib/utils'
import { Command, CommandInput, CommandItem, CommandList } from './command'
import './picker-list.css'

export interface PickerOption {
  value: string
  label: ReactNode
  disabled?: boolean
  /** Local names, aliases and descriptions, in addition to the visible label. */
  search?: string
  group?: string
  icon?: ReactNode
}

/** Rows that belong together, apart from the group before them (picker-list.css). */
export function PickerGroup({ title, children, id }: { id?: string; title?: string; children: ReactNode }) {
  return <section data-group={id} role="group" aria-label={title} className="picker-group">
    {title && <div className="picker-heading">{title}</div>}
    {children}
  </section>
}

export function PickerRow({ className, ...props }: ComponentProps<typeof CommandItem>) {
  return <CommandItem {...props} className={cn('min-h-8 rounded-md py-0.5 text-[14px] pointer-coarse:min-h-11 pointer-coarse:text-[14px]', className)} />
}

/** Shared keyboard navigation for plain choices, paginated people and the marker catalogue. */
export function PickerList({ query, onQuery, placeholder, children, active, onActive, className, toolbar, short }: {
  query: string; onQuery: (query: string) => void; placeholder?: string; children: ReactNode
  active?: string; onActive?: (id: string) => void; className?: string; toolbar?: ReactNode; short?: boolean
}) {
  return (
    <Command data-picker-list="" tabIndex={short ? 0 : undefined} shouldFilter={false} value={active} onValueChange={onActive} label={placeholder} className="h-auto min-h-0">
      {!short && <div className="flex shrink-0 items-center [&>div:first-child]:min-w-0 [&>div:first-child]:flex-1">
        <CommandInput value={query} onValueChange={onQuery} placeholder={placeholder} aria-label={placeholder} />
        {toolbar && <div onKeyDown={(e) => e.stopPropagation()}>{toolbar}</div>}
      </div>}
      <CommandList className={cn('max-h-[min(376px,calc(var(--radix-popover-content-available-height,60dvh)-3rem))] scroll-pt-8 overscroll-contain p-1', className)}>
        {children}
      </CommandList>
    </Command>
  )
}

export function OptionList({ options, value, onPick, placeholder, emptyText, inline, searchable }: {
  options: PickerOption[]; value?: string; onPick: (value: string) => void; placeholder?: string; emptyText?: string; inline?: boolean; searchable?: boolean
}) {
  const t = useWords()?.t ?? ((s: string) => s)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(() => {
    const initial = options.find((o) => o.value === value && !o.disabled) ?? options.find((o) => !o.disabled)
    return initial?.value || '__empty'
  })
  const rows = options.map((o) => ({ ...o, text: typeof o.label === 'string' ? o.label : '', search: [o.search, o.value].filter(Boolean).join(' ') }))
  const found = findOptions(rows, query)
  const groups = Map.groupBy(found, (o) => o.group)
  const type = (next: string) => {
    setQuery(next)
    const first = findOptions(rows, next).find((o) => !o.disabled)
    setActive(first ? first.value || '__empty' : '')
  }
  return (
    <PickerList short={!searchable && options.length <= 8} query={query} onQuery={type} placeholder={placeholder ?? t('Search')} active={active} onActive={setActive}
      className={inline ? 'max-h-[min(320px,calc(var(--app-h)*.4))]' : undefined}>
      {!found.length && <p role="status" className="px-3 py-5 text-center text-sm text-ink-soft">{emptyText ?? t('Nothing found.')}</p>}
      {Array.from(groups, ([group, items]) => (
        <PickerGroup key={group ?? ''} title={group}>
          {items.map((o) => (
            <PickerRow key={o.value} value={o.value || '__empty'} disabled={o.disabled} onSelect={() => onPick(o.value)}>
              {o.icon}
              <span className="min-w-0 flex-1 break-anywhere">{o.label}</span>
              {o.value === value && <Check size={14} className="flex-none text-ink-soft" aria-hidden />}
            </PickerRow>
          ))}
        </PickerGroup>
      ))}
    </PickerList>
  )
}
