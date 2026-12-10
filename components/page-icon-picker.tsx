'use client'
// Choosing a page's icon: the suggestions for a family archive, or a search over the whole Lucide library (in the app's
// language and English) the way the genogram's own-marker picker does it.
import { useMemo, useState } from 'react'
import { Search } from 'lucide-react'
import { inputClass } from '@/components/ui/input'
import { useApp } from '@/lib/client'
import { findIconsAnyLang } from '@/lib/icon-search'
import { iconName, iconValue, PAGE_ICON_CHOICES } from '@/lib/icons'
import { cn } from '@/lib/utils'
import { radioKeys } from './marker-kind-fields'
import { PageIcon } from './page-icon'

export function PageIconPicker({ value, onPick }: { value: string; onPick: (icon: string) => void }) {
  const { t, lang } = useApp()
  const [query, setQuery] = useState('')
  const q = query.trim()
  const found = useMemo(() => (q ? findIconsAnyLang(q, lang) : null), [q, lang])
  const names = found ? found.names : PAGE_ICON_CHOICES
  const current = value ? iconName(value) : ''
  const stop = names.find((n) => n === current) ?? names[0]
  return (
    <div className="grid w-72 max-w-[calc(100vw-2rem)] gap-1.5">
      <div className="relative">
        <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-faint" aria-hidden />
        <input type="search" className={cn(inputClass, 'h-8 pl-8')} value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => e.stopPropagation()} placeholder={t('Find an icon')} aria-label={t('Find an icon')} />
      </div>
      <p className="text-xs text-ink-soft" aria-live="polite">
        {!found ? t('Suggested icons. Search to see all of them.')
          : !found.total ? t('No icons found. Try another word.')
            : found.total > found.names.length ? t('Showing {n} of {total}: add a word to narrow it.').replace('{n}', String(found.names.length)).replace('{total}', String(found.total))
              : t('Icons found: {n}').replace('{n}', String(found.total))}
      </p>
      {names.length > 0 && (
        <div className="grid max-h-60 grid-cols-[repeat(auto-fill,minmax(36px,1fr))] gap-0.5 overflow-y-auto rounded-lg border border-border bg-white p-1" role="radiogroup" aria-label={t('Icon')} onKeyDown={radioKeys}>
          {names.map((n) => (
            <button key={n} type="button" role="radio" aria-checked={n === current} tabIndex={n === stop ? 0 : -1} aria-label={n} title={n} onClick={() => onPick(iconValue(n))}
              className={cn('grid size-9 place-items-center rounded-md text-ink-soft hover:bg-muted hover:text-ink', n === current && 'bg-ink text-white hover:bg-ink hover:text-white')}><PageIcon icon={iconValue(n)} size={17} /></button>
          ))}
        </div>
      )}
    </div>
  )
}
