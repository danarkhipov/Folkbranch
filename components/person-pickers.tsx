'use client'
import { focusPerson } from './focus-person'
import { useEffect, useMemo, useRef, useState, useCallback } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Command, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { PersonRow } from './person-row'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { api, useApp, useT } from '@/lib/client'
import type { SearchMatch, SearchResult } from '@/lib/search/engine'
import { markParts } from '@/lib/search/mark'
import { compareNames, personName, type Person } from '@/lib/types'
import { PageIcon } from './page-icon'
import { Mini } from './person-mini'
import { PersonList, usePersonItems } from './person-picker'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { qk } from '@/lib/query-keys'
import { useEscape } from '@/components/hooks/use-escape'
import { NoAnswer } from '@/components/ui/no-answer'
import { Hint } from '@/components/ui/section'
export interface SearchHit { personId: string; query: string; matches: SearchMatch[]; terms: string[] }

export { Mini }

const useVisible = () => {
  const { graph } = useApp()
  return useMemo(() => graph.persons.filter((p) => !p.hidden).sort((a, b) => compareNames(a, b)), [graph])
}

/** The word found, on a coloured ground. */
export function Marked({ text, terms }: { text: string; terms: string[] }) {
  return <>{markParts(text, terms).map((p, i) => (p.mark ? <mark key={i} className="search-mark">{p.text}</mark> : p.text))}</>
}

function Ranged({ text, ranges }: { text: string; ranges: [number, number][] }) {
  const out: React.ReactNode[] = []
  let at = 0
  ranges.forEach(([a, b], i) => {
    if (a > at) out.push(text.slice(at, a))
    out.push(<mark key={i} className="search-mark">{text.slice(a, b)}</mark>)
    at = b
  })
  out.push(text.slice(at))
  return <>{out}</>
}

// Every name lib/ops/people-search.ts gives a line, written out so each is a phrase the translation check sees.
const MATCH_LABELS: Record<string, (t: (phrase: string) => string) => string> = {
  'Given name': (t) => t('Given name'),
  'Surname': (t) => t('Surname'),
  'Patronymic': (t) => t('Patronymic'),
  'Maiden name': (t) => t('Maiden name'),
  'Other names': (t) => t('Other names'),
  'Birth': (t) => t('Birth'),
  'Birthplace': (t) => t('Birthplace'),
  'Death': (t) => t('Death'),
  'Place of death': (t) => t('Place of death'),
  'Groups': (t) => t('Groups'),
  'Place': (t) => t('Place'),
  'Facts': (t) => t('Facts'),
  'Sources_plural': (t) => t('Sources_plural'),
  'Another version': (t) => t('Another version'),
  'Biography': (t) => t('Biography'),
  'Photos_short': (t) => t('Photos_short'),
  'Stories': (t) => t('Stories'),
  'Family': (t) => t('Family'),
}

/** What the card shows at the top after a search: each line leads to its place. */
export function MatchLine({ match }: { match: SearchMatch }) {
  const t = useT()
  return <span className="min-w-0 break-anywhere">{match.tab === 'pages' && <PageIcon icon={match.pageIcon} className="mr-1 inline-block align-text-bottom" />}<span className="text-ink-faint">{MATCH_LABELS[match.label]?.(t) ?? match.label}: </span><Ranged text={match.text} ranges={match.ranges} /></span>
}

const NAME_KEYS = new Set(['givenName', 'surname'])

function SearchRow({ result, person, onPick }: { result: SearchResult; person: Person; onPick: () => void }) {
  const t = useT()
  const lines = result.matches.filter((m) => !NAME_KEYS.has(m.key)).slice(0, 3)
  return (
    <CommandItem value={person.id} onSelect={onPick} className="items-start">
      <PersonRow person={person} size={32} name={<span className="font-medium"><Marked text={personName(person) || t('Untitled')} terms={result.terms} /></span>}>
        {lines.map((m, i) => <Hint key={i} data-search-match=""><MatchLine match={m} /></Hint>)}
      </PersonRow>
    </CommandItem>
  )
}

const PAGE = 50

/** Cmd+K: anything known about a person, with what was found shown right there. */
export function SearchDialog({ open, onOpenChange, onPick }: { open: boolean; onOpenChange: (v: boolean) => void; onPick: (id: string, hit?: SearchHit) => void }) {
  const { t, byId, inView, viewInfo } = useApp()
  const opener = useRef<HTMLElement | null>(typeof document === 'undefined' ? null : document.activeElement as HTMLElement | null)
  const picked = useRef<string | null>(null)
  // Searching follows the part of the family on the chart, unless the person asks for everyone.
  const [whole, setWhole] = useState(false)
  const inside = (id: string) => whole || !inView || inView.has(id)
  const people = useVisible().filter((p) => inside(p.id))
  const [typed, setTyped] = useState('')
  const [query, setQuery] = useState('')
  // Everyone is listed a screenful at a time: a thousand rows with their portraits held a phone for half a second.
  const [cap, setCap] = useState(PAGE)
  /** Below the last row: coming near it brings the next ones (by scroll or by the arrow keys, which scroll too). */
  const more = useCallback((el: HTMLDivElement | null) => {
    if (!el || typeof IntersectionObserver === 'undefined') return
    const near = new IntersectionObserver(([e]) => { if (e.isIntersecting) setCap((c) => c + PAGE) }, { root: el.closest('[cmdk-list]'), rootMargin: '400px 0px' })
    near.observe(el)
    return () => near.disconnect()
  }, [])
  useEffect(() => { const timer = setTimeout(() => setQuery(typed.trim()), 120); return () => clearTimeout(timer) }, [typed])
  useEffect(() => { if (!open) { setTyped(''); setQuery(''); setWhole(false) } }, [open])
  const asked = useQuery({ queryKey: qk.search(query), queryFn: () => api<SearchResult[]>(`search?q=${encodeURIComponent(query)}`), enabled: !!query, placeholderData: keepPreviousData, staleTime: 0 })
  const { data, isFetching } = asked
  // The server does the searching: without its answer for these words nothing is known, least of all that nobody matches.
  const unasked = !!query && (asked.fetchStatus === 'paused' || asked.isError)
  const results = query ? (data ?? []).filter((r) => byId.has(r.personId) && inside(r.personId)) : []
  const partial = results.some((r) => r.partial)
  // The list changes with each answer, so Enter is pointed at the first line again.
  const [active, setActive] = useState('')
  const firstId = results[0]?.personId ?? ''
  useEffect(() => setActive(firstId), [firstId])
  const pick = (r: SearchResult) => { picked.current = r.personId; onOpenChange(false); onPick(r.personId, { personId: r.personId, query, matches: r.matches, terms: r.terms }) }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="xl" flush className="max-sm:top-3 max-sm:translate-y-0 [&>[data-slot=dialog-close]]:top-0 [&>[data-slot=dialog-close]]:right-0" onCloseAutoFocus={(e) => {
        // Someone picked: the keyboard goes to them. Otherwise back to what opened the search.
        if (picked.current) { e.preventDefault(); focusPerson(picked.current) } else if (opener.current?.isConnected) { e.preventDefault(); opener.current.focus() }
      }}>
        <DialogTitle className="sr-only">{t('Search people')}</DialogTitle>
        <Command shouldFilter={false} value={active} onValueChange={setActive}>
          <CommandInput className="pr-14" value={typed} onValueChange={setTyped} placeholder={t('Name, date, place, job, "Ivan\'s wife"…')} aria-label={t('Search people')} />
          {viewInfo && <p className="flex flex-wrap items-center gap-x-2 border-b border-border px-3 py-1.5 text-xs text-ink-soft"><span className="min-w-0 break-anywhere">{whole ? t('The whole family_nominative') : <>{t('Only:')} {viewInfo.label}</>}</span><Button variant="link" onClick={() => setWhole(!whole)}>{whole ? <>{t('Only:')} {viewInfo.label}</> : t('Search the whole family')}</Button></p>}
          <CommandList data-search-list="" className="max-h-[min(460px,calc(var(--app-h)*.6),calc(var(--radix-popover-content-available-height,var(--app-h))-3rem))]">
            {!query && people.slice(0, cap).map((p) => (
              <CommandItem key={p.id} value={p.id} onSelect={() => { picked.current = p.id; onOpenChange(false); onPick(p.id) }}>
                <PersonRow person={p} />
              </CommandItem>
            ))}
            {/* A new marker after each step, so one still in view asks again. */}
            {!query && people.length > cap && <div key={cap} ref={more} aria-hidden className="h-px" />}
            {unasked && <NoAnswer query={{ ...asked, data: undefined }} className="items-center px-3 py-4" />}
            {query && !unasked && !isFetching && !results.length && <EmptyState align="center" title={t('Nobody found. Try one word: a surname, a year or a place')} />}
            {partial && <p className="px-3 pt-2 pb-1 text-xs text-ink-soft">{t('Nobody has all the words. Here is who has some')}</p>}
            {results.map((r) => <SearchRow key={r.personId} result={r} person={byId.get(r.personId)!} onPick={() => pick(r)} />)}
          </CommandList>
        </Command>
      </DialogContent>
    </Dialog>
  )
}

/** Everyone there is to choose from, read when the list opens. */
export function Choices({ exclude, onPick }: { exclude?: string[]; onPick: (id: string) => void }) {
  return <PersonList items={usePersonItems({ exclude })} onPick={onPick} />
}

export function PersonPopover({ children, onPick, exclude, open, onOpenChange }: { children?: React.ReactNode; onPick: (id: string) => void; exclude?: string[]; open?: boolean; onOpenChange?: (v: boolean) => void }) {
  const [own, setOwn] = useState(false)
  const isOpen = open ?? own
  const set = onOpenChange ?? setOwn
  return (
    <Popover open={isOpen} onOpenChange={set}>
      <PopoverTrigger asChild data-picker-trigger="">{children}</PopoverTrigger>
      <PopoverContent size="lg" className="p-0 min-w-[min(var(--radix-popover-trigger-width),calc(var(--app-w)-16px))]" align="start" collisionPadding={8}>
        <Choices exclude={exclude} onPick={(id) => { set(false); onPick(id) }} />
      </PopoverContent>
    </Popover>
  )
}

export function useEsc(fn: () => void) {
  const saved = useRef(fn)
  saved.current = fn
  // A dialog that closed on this very key has already called preventDefault: the card behind it stays.
  useEscape(() => saved.current(), { ignoreHandled: true, unlessOpen: '[role=dialog],[role=menu]' })
}
