'use client'
// The one way the app asks "which person?": a list with a search box, faces and years. PersonPicker is the field that
// shows who is chosen and opens the list; PersonList is the list itself, for the pop-overs opened from other controls.
import { useCallback, useMemo, useState, type ReactNode } from 'react'
import { Check, UserRound } from 'lucide-react'
import { PickerList, PickerRow } from './ui/picker-list'
import { PersonRow } from './person-row'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { PickerButton } from '@/components/ui/select'
import { useApp, useT } from '@/lib/client'
import { matchPeople, personSearchText } from '@/lib/person-search'
import { compareNames, lifeYearsShort, personName, type Person } from '@/lib/types'
import { cn } from '@/lib/utils'
import { Mini } from './person-mini'

/** One line of the list: a person of the archive, or someone only a file being read knows (a name and a year). */
export interface PickerItem { id: string; name: string; search: string; years?: string; person?: Person }
/** A choice that is not a person ("New person", "Not chosen"): above the people, whatever is typed. */
export interface PickerExtra { id: string; label: ReactNode }

const PAGE = 60

/** The archive's people as lines of the list, by name; hidden cards say nothing and are left out. */
export function usePersonItems({ persons, only, exclude }: { persons?: Person[]; only?: string[]; exclude?: string[] } = {}): PickerItem[] {
  const { graph, t } = useApp()
  const from = persons ?? graph.persons
  return useMemo(() => from
    .filter((p) => !p.hidden && (!only || only.includes(p.id)) && !exclude?.includes(p.id))
    .sort((a, b) => compareNames(a, b))
    .map((p) => ({ id: p.id, name: personName(p) || t('Untitled'), search: personSearchText(p), person: p })), [from, only, exclude, t])
}

export function PersonList({ items, value, onPick, extra }: { items: PickerItem[]; value?: string; onPick: (id: string) => void; extra?: PickerExtra[] }) {
  const t = useT()
  const [query, setQuery] = useState('')
  const found = useMemo(() => matchPeople(items, query), [items, query])
  // The one chosen before is lit and brought into view; a new search lights its first line, so Enter takes it.
  const [active, setActive] = useState(value || items[0]?.id || extra?.[0]?.id || '')
  const type = (next: string) => { setQuery(next); setCap(PAGE); setActive(matchPeople(items, next)[0]?.id ?? extra?.[0]?.id ?? '') }
  // A screenful at a time: a thousand rows with portraits hold a phone for half a second.
  const [cap, setCap] = useState(() => Math.max(PAGE, items.findIndex((x) => x.id === value) + 10))
  const more = useCallback((el: HTMLDivElement | null) => {
    if (!el || typeof IntersectionObserver === 'undefined') return
    const near = new IntersectionObserver(([e]) => { if (e.isIntersecting) setCap((c) => c + PAGE) }, { root: el.closest('[cmdk-list]'), rootMargin: '300px 0px' })
    near.observe(el)
    return () => near.disconnect()
  }, [])
  return (
    <PickerList short={items.length + (extra?.length ?? 0) <= 8} query={query} onQuery={type} active={active} onActive={setActive} placeholder={t('Search by name…')}>
        {extra?.map((x) => (
          <PickerRow key={x.id} value={x.id} onSelect={() => onPick(x.id)}>
            <span className="min-w-0 flex-1">{x.label}</span>
            {x.id === value && <Check size={14} className="flex-none text-ink-soft" aria-hidden />}
          </PickerRow>
        ))}
        {!found.length && <p role="status" data-people="none" className="px-3 py-5 text-center text-sm text-ink-soft">{t('Nobody found_hint')}</p>}
        {found.slice(0, cap).map((x) => (
          <PickerRow key={x.id} value={x.id} onSelect={() => onPick(x.id)}>
            {x.person ? <PersonRow person={x.person} size={24} /> : (
              <span className="flex min-w-0 flex-1 items-center gap-2">
                <span className="grid size-7 flex-none place-items-center rounded-full bg-muted text-ink-soft" aria-hidden><UserRound size={15} /></span>
                <span className="min-w-0 flex-1 break-words">{x.name}</span>
                {x.years && <span className="flex-none text-xs tabular-nums text-ink-faint">{x.years}</span>}
              </span>
            )}
            {x.id === value && <Check size={14} className="flex-none text-ink-soft" aria-hidden />}
          </PickerRow>
        ))}
        {found.length > cap && <div key={cap} ref={more} aria-hidden className="h-px" />}
    </PickerList>
  )
}

// cmdk takes an empty value for none of its own: an extra that means "nobody" goes in under this one.
const NOBODY = '__nobody'

export function PersonPicker({ value, onChange, items, extra, placeholder, size = 'md', className, disabled, 'aria-label': label }: {
  value: string
  onChange: (id: string) => void
  items: PickerItem[]
  extra?: PickerExtra[]
  placeholder?: string
  size?: 'md' | 'sm'
  className?: string
  disabled?: boolean
  'aria-label': string
}) {
  const t = useT()
  const [open, setOpen] = useState(false)
  const chosen = items.find((x) => x.id === value)
  const other = chosen ? undefined : extra?.find((x) => x.id === value)
  const years = chosen?.person ? lifeYearsShort(chosen.person) : chosen?.years
  const list = useMemo(() => extra?.map((x) => ({ ...x, id: x.id || NOBODY })), [extra])
  return (
    // Modal: inside a dialog the list must still take the wheel and the finger.
    <Popover open={open} onOpenChange={setOpen} modal>
      <PopoverTrigger asChild>
        <PickerButton size={size} open={open} aria-label={label} disabled={disabled} className={cn('@container/picker', size === 'md' && 'h-(--h-md) py-0', !chosen && !other && 'text-ink-soft', className)} data-person-picker="">
          {chosen ? (
            <>
              {chosen.person && <Mini person={chosen.person} size={size === 'md' ? 26 : 20} />}
              {/* In a narrow field the years give way first: who it is matters more than when. */}
              <span className="min-w-0 truncate">{chosen.name}</span>
              {years && <span className="hidden shrink-0 text-xs tabular-nums text-ink-faint @min-[17rem]/picker:inline">{years}</span>}
            </>
          ) : <span className="min-w-0 truncate">{other?.label ?? placeholder ?? t('Choose a person')}</span>}
        </PickerButton>
      </PopoverTrigger>
      <PopoverContent listTitle={label}
        align="start" collisionPadding={8}
        className="z-[60] w-(--radix-popover-trigger-width) min-w-[min(18rem,calc(var(--app-w)-16px))] max-w-[min(max(420px,var(--radix-popover-trigger-width)),calc(var(--app-w)-16px))] bg-background p-0"
        // Under a finger the keyboard does not jump up over the list: it comes when the search box is touched.
        onOpenAutoFocus={(e) => { if (matchMedia('(pointer: coarse)').matches) { e.preventDefault(); (e.target as HTMLElement).focus({ preventScroll: true }) } }}
      >
        <PersonList items={items} value={value || NOBODY} extra={list} onPick={(id) => { setOpen(false); onChange(id === NOBODY ? '' : id) }} />
      </PopoverContent>
    </Popover>
  )
}
