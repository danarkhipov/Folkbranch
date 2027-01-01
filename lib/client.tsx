'use client'
import { createContext, useContext, useEffect, useMemo, useRef, type ReactNode } from 'react'
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import type { LucideIcon } from 'lucide-react'
import type { Proposal } from '@/lib/ops/proposals'
import type { Family } from './kinship'
import { formatDate, formatDateRange, formatDayMonth, formatMoment, describeFormat, formatStamp, formatTime, toStored, type DateFormat, type DateStyle } from './dates-format'
import type { Graph, Lang, Me, Person, ParentLink, Union } from './types'
import { translate } from './i18n'
import { useTable } from './i18n-load'
import { drawnAvatar, faceAvatar } from './avatar'
import { activeApiTransport, type ApiInit } from './api-transport'
import { demoAvatar } from './browser-demo/avatars'
import { demoMediaUrl } from './browser-demo/media-url'

import { flushSaves } from './save-queue'
import { retryAfterSeconds } from './sync/retry'
import { settledSync, sync, type WriteAnswer } from './sync'
import { qk } from '@/lib/query-keys'
import { keysFor, type ChangeKind } from './live-kinds'
import { errorOf } from '@/lib/http'
import { HISTORY_HEADER } from './sync/protocol'
import { archiveTouched, viewMark } from './view-undo'
import { sendWithProgress } from './upload'

// Tie the validator to this exact response, never to another account or an optimistic copy.
const graphTags = new WeakMap<object, string>()
export const matchesGraph = (data: unknown, tag?: string) =>
  !!tag && !!data && typeof data === 'object' && graphTags.get(data) === tag

/** The answer of a call and, for a write, the history entry it made (null: nothing was changed, or the transport does not say). */
export interface Made<T> { data: T; historyId: string | null }

/** Writes on their way to the server (not the outbox's: those are `settledSync`'s). An undo waits for them, so it sees the change it is meant to take back. */
const writing = new Set<Promise<unknown>>()

function warnOnLeave(event: BeforeUnloadEvent) { event.preventDefault(); event.returnValue = '' }

function call<T>(path: string, init?: ApiInit): Promise<Made<T>> {
  const run = send<T>(path, init)
  if ((init?.method ?? (init?.json !== undefined || init?.body ? 'POST' : 'GET')) === 'GET') return run
  if (path === 'presence' || path === 'stats/seen') return run
  const tracked = run.then(() => undefined, () => undefined)
  if (!writing.size && typeof window !== 'undefined') window.addEventListener('beforeunload', warnOnLeave)
  writing.add(tracked)
  void tracked.then(() => {
    writing.delete(tracked)
    if (!writing.size && typeof window !== 'undefined') window.removeEventListener('beforeunload', warnOnLeave)
  })
  return run
}

async function send<T>(path: string, init?: ApiInit): Promise<Made<T>> {
  const transport = activeApiTransport()
  const method = init?.method ?? (init?.json !== undefined || init?.body ? 'POST' : 'GET')
  const mark = viewMark()
  if (transport) {
    // The in-page demo has no headers: a write made the newest entry, or added to it, if that entry is as new as the call.
    // Nothing else writes there, and both read one clock. A call that changed nothing must not offer to undo what came before it.
    const began = Date.now()
    const data = (await transport(path, init)) as T
    const newest = method === 'GET' ? null : ((await transport('history?limit=1').catch(() => null)) as { id: string; at: number }[] | null)?.[0]
    const historyId = newest && newest.at >= began ? newest.id : null
    if (historyId) archiveTouched(mark)
    return { data, historyId }
  }
  // An undo or a rollback reads the archive as it is: what the editor still holds goes first, so the undo takes back the page's latest edit and no later text is left behind it.
  if (/^history\/[^/]+\/(undo|rollback|undo-person)$/.test(path)) await Promise.all([flushSaves(), settledSync()])
  const res = init?.onProgress ? await sendWithProgress(`/api/v1/${path}`, { method, body: init.body as XMLHttpRequestBodyInit, signal: init.signal, onProgress: init.onProgress }) : await fetch(`/api/v1/${path}`, {
    method,
    headers: init?.json !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: init?.json !== undefined ? JSON.stringify(init.json) : init?.body,
    signal: init?.signal,
    keepalive: init?.keepalive,
  })
  if (!res.ok) throw await errorOf(res)
  const data = await res.json()
  const tag = path === 'graph' && res.headers.get('etag')
  if (tag && data && typeof data === 'object') graphTags.set(data, tag)
  const historyId = res.headers.get(HISTORY_HEADER)
  if (historyId) archiveTouched(mark)
  return { data, historyId }
}

export async function api<T = any>(path: string, init?: ApiInit): Promise<T> {
  return (await call<T>(path, init)).data
}

/**
 * A write, with the history entry it made. A notice that offers Undo takes this id: it takes back this change and no other,
 * not whatever happens to be newest in the history by the time it is pressed.
 */
export const apiMade = <T = unknown>(path: string, init?: ApiInit) => call<T>(path, init)

/** What is still on its way (a field just left, a page's text, the outbox) goes first: read the archive after this to see every change made so far. */
export const settleWrites = async () => {
  await Promise.all([flushSaves(), settledSync(), Promise.race([Promise.all([...writing]), new Promise((r) => setTimeout(r, 4000))])])
}

export { retryAfterSeconds }

/**
 * Words and dates, apart from the app: most screens need nothing else, and this changes only with the language or the date
 * format, so a save or a new selection does not redraw them.
 */
export type Words = Pick<AppCtx, 't' | 'lang' | 'archiveLang' | 'dates' | 'notify'>
export const WordsContext = createContext<Words>(null as never)
export const useWords = () => useContext(WordsContext)
export const useT = () => useContext(WordsContext).t
/** The selected person, apart from the app too: choosing someone redraws only what shows who is chosen. */
export const Selected = createContext<string | null>(null)
export const useFocusId = () => useContext(Selected)

/** The one provider of the app's context, its words and the selection. */
export function AppProvider({ value, focusId = null, children }: { value: AppCtx; focusId?: string | null; children?: ReactNode }) {
  const { lang, archiveLang, dates, notify } = value
  // `t` answers the same for the same language, so it does not make the words new when the app's context is.
  const words = useMemo<Words>(() => ({ t: value.t, lang, archiveLang, dates, notify }), [lang, archiveLang, dates, notify]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <WordsContext.Provider value={words}>
      <Selected.Provider value={focusId}>
        <App.Provider value={value}>{children}</App.Provider>
      </Selected.Provider>
    </WordsContext.Provider>
  )
}

export interface AppCtx {
  me: Me
  /** The language of the interface this person reads. */
  lang: Lang
  /** The language of the archive's data, chosen by the owner. */
  archiveLang: Lang
  /** How this person reads dates: their format (or the archive's) with the language of the interface. */
  dates: DateStyle
  /** What is chosen: the archive's format and this person's own (null: they follow the archive). */
  dateFormats: { archive: DateFormat; mine: DateFormat | null }
  familyName: string
  /** Whether this person's screen has the AI assistant (their own preference, on by default; never true for a viewer by link). */
  assistantShown: boolean
  /** Shows or hides the assistant at once, no reload, and remembers it for this person. */
  setAssistantShown: (on: boolean) => Promise<void>
  canEdit: boolean
  /** Elders at the bottom of the chart, the youngest at the top. */
  rootsBelow: boolean
  graph: Graph
  byId: Map<string, Person>
  family: Family
  t: (key: string) => string
  focus: (id: string | null, opts?: { center?: boolean }) => void
  openPhoto: (mediaId: string, list?: string[]) => void
  /** `plain`: the action is not a destruction, so its button is the primary one, not red. */
  confirm: (text: string, action: string, note?: string, plain?: boolean) => Promise<boolean>
  quickAdd: (type: QuickType, to: string, otherParent?: string) => void
  /** What the lists read from: the part of the family the chart shows, or all of it. `inView` is null when nothing is narrowed. */
  view: Graph
  inView: Set<string> | null
  viewInfo: { label: string; reset: () => void } | null
  /** What the chart's own menu can start. */
  commands: { addPerson: (at?: { x: number; rank: number }) => void; importFile: () => void; search: () => void; flip: () => void; deletePerson: (id: string) => void; clearAll: () => void; /** Opens settings at a section, over whatever is open: closing it comes back here. */ settings: (section?: 'genogram' | 'data') => void }
  /** A short notice drawn by the kit's Toast; `how` is true for one that stays (an error) or { stay, variant, icon }. */
  notify: (text: string, actions?: { label: string; run: () => void; icon?: LucideIcon }[], how?: boolean | { stay?: boolean; variant?: 'info' | 'success' | 'warning' | 'error' | 'undo' | 'progress'; icon?: LucideIcon }) => void
  /** Takes back one history entry (the one a notice's Undo is for) and says what happened; false when it could not. */
  undoEntry: (historyId: string, opts?: { summary?: string; redo?: boolean }) => Promise<boolean>
  /** Undo (`false`) or Redo (`true`) of this person's own last change: the keys, and the History panel's buttons. */
  undoStep: (redo: boolean) => Promise<void>
}

export type QuickType = 'parent' | 'father' | 'mother' | 'child' | 'son' | 'daughter' | 'spouse'

export const App = createContext<AppCtx>(null as never)
export const useApp = () => useContext(App)

/** Who else has the archive open. Apart from App, so someone arriving does not redraw the chart. */
export const Presence = createContext<{ id: string; name: string; focusId: string | null }[]>([])

export const useTr = (lang: Lang) => {
  useTable(lang)
  return (key: string) => translate(lang, key)
}

/** Reads again what changes of these kinds touch (lib/live-kinds.ts); with none named, everything the archive holds. */
export const refreshAfter = (qc: QueryClient, kinds?: ChangeKind[]) => Promise.all(keysFor(kinds).map((queryKey) => qc.invalidateQueries({ queryKey })))

/** The live channel refreshes these, so there is nothing to poll. */
export const useProposals = (enabled: boolean) => useQuery({ queryKey: qk.proposals, queryFn: () => api<Proposal[]>('proposals'), enabled })

export function useWrite<V = void, R = unknown>(fn: (v: V) => Promise<R>, also: unknown[][] = [], onError?: (e: Error) => void, opts: { outbox?: boolean; upload?: boolean; scope?: string } = {}) {
  const qc = useQueryClient()
  const app = useContext(WordsContext)
  return useMutation({
    mutationFn: fn,
    ...(opts.scope ? { scope: { id: opts.scope } } : {}),
    // Told apart from other saves: an upload shows its own progress (components/chart-bars.tsx).
    ...(opts.upload ? { mutationKey: ['upload'] } : {}),
    // A write through the outbox (lib/sync) is kept on this device and sent when it can: it must run offline too, not be paused.
    ...(opts.outbox ? { networkMode: 'always' as const } : {}),
    // Nothing fails in silence: a person who sees no message believes it worked.
    onError: onError ?? (() => app?.notify(app.t('That did not work. Check the connection and try again.'), [], true)),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.graph })
      qc.invalidateQueries({ queryKey: qk.history })
      also.forEach((queryKey) => qc.invalidateQueries({ queryKey }))
    },
  })
}

/**
 * Saves a person's fields and says what each one held when this editor last saw it. Then the server
 * can merge lists and refuse to overwrite a value somebody changed meanwhile.
 */
type PersonEdit = { patch: Partial<Person>; seen: Record<string, unknown>; kept: () => void }

export { sync }
/** Text from a manual form can be recovered, never submitted in the background. A fresh opening
 * starts a separate copy. An answer to an older save cannot clear more recent typing. */
export function useFormCopy(label: string, text: string | null, { warn = false, local = true } = {}) {
  const initial = useRef(text)
  const copy = useRef<ReturnType<typeof sync.fieldDraft> | null>(null)
  const current = useRef(text)
  useEffect(() => {
    current.current = text
    if (text === null) {
      initial.current = null
      copy.current = null
      return
    }
    initial.current ??= text
    const dirty = text !== initial.current
    if (dirty && local) {
      if (copy.current) void copy.current.save(text)
      else copy.current = sync.fieldDraft(label, text, false)
    } else if (!dirty && copy.current) {
      void copy.current.clear()
      copy.current = null
    }
    if (!dirty && !warn) return
    const before = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = '' }
    window.addEventListener('beforeunload', before)
    return () => window.removeEventListener('beforeunload', before)
  }, [label, text, warn, local])
  return () => {
    if (current.current !== text) return
    void copy.current?.clear()
    copy.current = null
    initial.current = text
  }
}

function checked(answer: WriteAnswer) {
  if (answer.status === 'refused') throw new Error(answer.error)
  return answer
}

// List merges need the values this editor actually saw, not a second read after reconnecting.
export function savePersonFields(person: Person, patch: Partial<Person>) {
  const seen = Object.fromEntries(Object.keys(patch).map(k => [k, person[k as keyof Person]]))
  return sync.mutate('person', 'update', { id: person.id, patch, seen }, { key: `person:${person.id}`, wait: 0 }).then(checked)
}

export function saveRelation(link: ParentLink | Union, patch: Partial<Union> | Partial<ParentLink>) {
  const type = 'parentId' in link ? 'parent' : 'union'
  const fields = new Set([...Object.keys(patch), ...(type === 'parent' ? ['parentId', 'childId'] : ['aId', 'bId'])])
  if ('endKind' in patch || 'endDate' in patch) { fields.add('endDate'); fields.add('endKind') }
  const key = `${type}:${link.id}`
  const seen = Object.fromEntries(Object.entries(link).filter(([field]) => fields.has(field)))
  // Blur and a second press can run before React has drawn the preceding edit.
  for (const m of sync.pending()) if (m.key === key && m.entity === 'relation' && m.op === 'update') {
    for (const field of fields) if (Object.hasOwn(m.payload, field)) seen[field] = m.payload[field]
  }
  return sync.mutate('relation', 'update', { ...patch, type, id: link.id, seen }, { key, wait: 0 }).then(checked)
}

export function usePersonSave(person: Person, onError: (e: Error, retry: () => void) => void) {
  const latest = useRef(person)
  const wrote = useRef<Record<string, unknown>>({})
  if (latest.current !== person) {
    latest.current = person
    wrote.current = {}
  }
  const { mutateAsync } = useWrite(async ({ patch, seen, kept }: PersonEdit) => {
    const before = { ...wrote.current }
    // The next edit of a field stands on this one, also while this one is still on its way.
    Object.assign(wrote.current, patch)
    // Kept on this device first and sent by the outbox (lib/sync): offline it waits there, and the card shows it meanwhile.
    const answer = await sync.mutate('person', 'update', { id: person.id, patch, seen }, { key: `person:${person.id}`, wait: 3000, onKept: kept })
    if (answer.status === 'refused') {
      for (const [key, value] of Object.entries(patch)) {
        if (wrote.current[key] !== value) continue
        if (key in before) wrote.current[key] = before[key]
        else delete wrote.current[key]
      }
      throw Object.assign(new Error(answer.error ?? ''), { status: answer.httpStatus })
    }
    return answer.result
  }, [], () => {}, { outbox: true })
  const submit = (edit: PersonEdit): Promise<unknown> =>
    mutateAsync(edit).catch((e: Error) => onError(e, () => { void submit(edit) }))
  return (patch: Partial<Person>, base: Partial<Person>, kept: () => void) => {
    // Retry the original edit against the same values, never against a newer revision.
    const seen = Object.fromEntries(Object.keys(patch).map((k) => [k, k in base ? base[k as keyof Person] : k in wrote.current ? wrote.current[k] : latest.current[k as keyof Person]]))
    return submit({ patch, seen, kept })
  }
}

/** Why an undo was refused, in words a person can act on. */
export const undoFailure = (e: unknown, t: (key: string) => string) =>
  (e as { status?: number }).status === 409 ? t('This was changed later. Undo the newer edit first') : `${t('Could not save')}: ${(e as Error).message}`

/** The person's photo, or a drawn portrait when there is none. */
export const avatarUrl = (p: Person) => {
  if (!p.avatarMediaId) return drawnAvatar(p)
  const local = demoAvatar(p.avatarMediaId)
  return local === null ? `/api/v1/persons/${p.id}/avatar?v=${p.updatedAt}` : local ?? drawnAvatar(p)
}
export const portraitUrl = (p: Person, photos: boolean, faces?: Parameters<typeof faceAvatar>[1]) =>
  photos && p.avatarMediaId ? avatarUrl(p) : faceAvatar(p, faces)
export const mediaUrl = (id: string, size: 'thumb' | 'medium' | 'orig' = 'medium') =>
  activeApiTransport() ? demoMediaUrl(id, size) : `/api/v1/media/${id}/file?size=${size}`

/** Where a link made now should lead: the outside address while ./folkbranch share is on, or this page's own. */
export function useLinkOrigin() {
  const { data } = useQuery({ queryKey: qk.linkAddress, queryFn: () => api<{ address: string | null }>('link-address') })
  return data?.address ?? (typeof location === 'undefined' ? '' : location.origin)
}

/**
 * Every way a screen shows a date, in the format this person reads: a stored date, a range, a day of the year, a moment.
 * Nothing else formats a date for the screen, so changing the setting changes them all together.
 */
export function useDates() {
  const { dates, t, notify } = useWords()
  return useMemo(() => ({
    style: dates,
    /** One stored date; text that is not one of the stored kinds comes back as it was written. */
    date: (value: string) => formatDate(value, dates.lang, { format: dates.format }),
    /** Two ends: an entry's or a union's. */
    range: (from: string, to?: string | null, open?: string) => formatDateRange(from, to, dates.lang, { format: dates.format, open }),
    /** The day and month with no year. */
    dayMonth: (month: number, day: number) => formatDayMonth(month, day, dates),
    /** A moment in time (when something was made or changed), as a day. */
    moment: (ms: number) => formatMoment(ms, dates, { local: true }),
    /** What to save from a typed date: the stored form, free text as typed, or null (with a note to the person) when it could be two days. */
    store: (text: string): string | null => {
      const r = toStored(text, dates)
      if (!r.ok && r.reason === 'ambiguous') { notify(`${t('This date can be read two ways')}: ${text.trim()}. ${t('Write it as')} ${describeFormat(dates)}.`); return null }
      return r.ok ? r.iso : text.trim()
    },
    /** The time of day. */
    time: (ms: number) => formatTime(ms, dates.lang),
    /** A moment as a day and a time. */
    stamp: (ms: number) => formatStamp(ms, dates),
  }), [dates, t, notify])
}
