'use client'
import { ACTIONS } from '@/components/ui/actions'
import { Button } from '@/components/ui/button'
import { IconGrid, IconGridItem } from '@/components/ui/icon-grid'
// Choosing a page's icon: the suggestions for a family archive, or a search over the whole Lucide library (in the app's
// language and English) the way the genogram's own-marker picker does it.
import { useMemo, useState } from 'react'
import { SearchField } from '@/components/ui/search-field'
import { useWords } from '@/lib/client'
import { findIconsAnyLang } from '@/lib/icon-search'
import { iconName, iconValue, PAGE_ICON_CHOICES } from '@/lib/icons'
import { PageIcon } from './page-icon'

export function PageIconPicker({ value, onPick }: { value: string; onPick: (icon: string) => void }) {
  const { t, lang } = useWords()
  const [query, setQuery] = useState('')
  const q = query.trim()
  const found = useMemo(() => (q ? findIconsAnyLang(q, lang) : null), [q, lang])
  const names = found ? found.names : PAGE_ICON_CHOICES
  const current = value ? iconName(value) : ''
  const stop = names.find((n) => n === current) ?? names[0]
  return (
    <div className="grid w-72 max-w-[calc(100vw-2rem)] gap-1.5">
      <div>
        <SearchField value={query} onValueChange={setQuery} onKeyDown={(e) => e.stopPropagation()} placeholder={t('Find an icon')} aria-label={t('Find an icon')} />
      </div>
      <p className="text-xs text-ink-soft" aria-live="polite">
        {!found ? t('Suggested icons. Search to see all of them.')
          : !found.total ? t('No icons found. Try another word.')
            : found.total > found.names.length ? t('Showing {n} of {total}: add a word to narrow it.').replace('{n}', String(found.names.length)).replace('{total}', String(found.total))
              : t('Icons found: {n}').replace('{n}', String(found.total))}
      </p>
      {value && <Button type="button" variant="link" leading={ACTIONS.restore.icon} className="justify-self-start" size="sm" onClick={() => onPick('')}>{t('Reset')} · {t('Icon')}</Button>}
      {names.length > 0 && (
        <IconGrid label={t('Icon')} className="max-h-60">
          {names.map((n) => <IconGridItem key={n} label={n} selected={n === current} tabStop={n === stop} onClick={() => onPick(iconValue(n))}><PageIcon icon={iconValue(n)} size={17} /></IconGridItem>)}
        </IconGrid>
      )}
    </div>
  )
}
