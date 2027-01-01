'use client'
// Where a person's biography is open, and what was last read: the state behind the Biography tab. Split from person-pages.tsx.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { api, sync } from '@/lib/client'
import { isWithin, type Heading } from '@/lib/page-tree'
import type { PageMeta, Person } from '@/lib/types'
import { qk } from '@/lib/query-keys'
import { usePendingIds } from '@/lib/sync/react'
import { isPhone } from '@/components/hooks/use-phone'

export type View = 'list' | 'page'
export type Place = { id: string | null; view: View }

// Where each person's biography was left, in this browser: the page, and whether the list or the page was in front.
const LAST = (personId: string) => `pages-last:${personId}`
function readLast(personId: string): Partial<Place> {
  try {
    const v = JSON.parse(localStorage.getItem(LAST(personId)) ?? 'null')
    return v && typeof v === 'object' ? { id: typeof v.id === 'string' ? v.id : null, view: v.view === 'list' ? 'list' : v.view === 'page' ? 'page' : undefined } : {}
  } catch {
    return {}
  }
}
function writeLast(personId: string, place: Place) {
  try { localStorage.setItem(LAST(personId), JSON.stringify(place)) } catch {}
}

/** A ref that also tells the element's width, known before the first paint, so the layout does not jump from one pane to two. */
export function useMeasured(full?: boolean) {
  const ref = useRef<HTMLDivElement | null>(null)
  const [el, setEl] = useState<HTMLDivElement | null>(null)
  const [width, setWidth] = useState(0)
  const attach = useCallback((node: HTMLDivElement | null) => { ref.current = node; setEl(node) }, [])
  useLayoutEffect(() => {
    if (!el) return
    // eslint-disable-next-line react-hooks/set-state-in-effect -- measured before paint on purpose, so the layout does not jump
    setWidth(el.getBoundingClientRect().width)
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width))
    ro.observe(el)
    return () => ro.disconnect()
    // Read anew as the card is opened to the full window, so its list of pages is there at once, not a frame after its text. (Drawing
    // it from within the observer brings in others to watch in the middle of the browser's reports: an error of its own.)
  }, [el, full])
  return { ref, attach, width }
}

/** The new page nobody has typed in yet, kept where a closing card can still reach it. */
function useUntouched() {
  const held = useRef<{ id: string; back: Place } | null>(null)
  return useMemo(() => ({ get: () => held.current, set: (v: { id: string; back: Place } | null) => { held.current = v } }), [])
}

const NO_PAGES: PageMeta[] = []
const NONE: Heading[] = []

/** The person's pages as this device shows them, and which pane and page are in front. */
export function useBiography(person: Person, startAt?: string) {
  const key = qk.pagesOf(person.id)
  const asked = useQuery({ queryKey: key, queryFn: () => api<PageMeta[]>(`persons/${person.id}/pages`) })
  const listed = asked.data ?? NO_PAGES
  // A page deleted on this device and not yet on the server (offline) is gone from the list already, with the pages inside it.
  const deleting = usePendingIds('page', 'delete')
  const [last] = useState(() => (startAt ? {} : readLast(person.id)))
  const [openId, setOpenId] = useState<string | null>(startAt ?? last.id ?? null)
  /** The open page's title as it stands in its editor: the list and the path follow it letter by letter, before it is saved. */
  const [typed, setTyped] = useState<{ id: string; title: string } | null>(null)
  const pages = useMemo(() => {
    let kept = deleting.size ? listed.filter((p) => ![...deleting].some((d) => p.id === d || isWithin(listed, d, p.id))) : listed
    for (const m of sync.shown(asked.dataUpdatedAt)) if (m.entity === 'page' && m.op === 'meta') {
      kept = kept.map(p => p.id === m.payload.id ? { ...p, ...(m.payload.patch as Partial<PageMeta>) } : p)
    }
    return typed && (openId === null || openId === typed.id) && kept.some((p) => p.id === typed.id && p.title !== typed.title) ? kept.map((p) => (p.id === typed.id ? { ...p, title: typed.title } : p)) : kept
  }, [listed, deleting, typed, openId, asked.dataUpdatedAt])
  /** Which pane is in front when there is room for one only; unset until the pages are known. */
  const [chosenView, setView] = useState<View | null>(startAt ? 'page' : last.view === 'list' && isPhone() ? 'page' : last.view ?? null)
  /** Whether the pane on show came by a press (into a page, or back to the list): it fades in, in its place. */
  const [motion, setMotion] = useState<'in' | 'back' | null>(null)
  const [fresh, setFresh] = useState<string | null>(null)
  /** A page made with "New page" that nobody has typed in yet, and the place to return to if it is left as it is. */
  const untouched = useUntouched()
  const [headings, setHeadings] = useState<Heading[]>(NONE)
  const qc = useQueryClient()
  const refresh = () => { qc.invalidateQueries({ queryKey: key }); qc.invalidateQueries({ queryKey: qk.history }) }
  return { key, qc, asked, pages, openId, setOpenId, typed, setTyped, chosenView, setView, motion, setMotion, fresh, setFresh, untouched, headings, setHeadings, refresh }
}
export type Biography = ReturnType<typeof useBiography>
export { NONE }

export function useRememberedPlace(personId: string, ready: boolean, selected: string | undefined, chosenView: View | null, view: View) {
  useEffect(() => {
    if (!ready) return
    writeLast(personId, { id: selected ?? null, view: chosenView ?? view })
  }, [ready, personId, selected, chosenView, view])
}
