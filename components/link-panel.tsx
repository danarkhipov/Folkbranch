'use client'
// What a drag from one person to another opens when the pair needs a choice: a small card that says what is already
// between the two (the family link, the relationship lines) and lets the editor add either right there, without leaving the
// chart. It is not an error: a pair that is already related is the usual case for a line of relationship. Opened by
// openLinkPanel (components/chart-links.ts), shown once by LinkPanelHost; every write goes through the same calls as the
// person's card and the tie editor, so every change lands in history with its undo.
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { appLeft, appRight, appWidth, inApp } from '@/lib/app-box'
import { useQueryClient } from '@tanstack/react-query'
import { ChevronDown, ChevronUp, Pencil, Trash2 } from 'lucide-react'
import { api, lastChangeId, undoFailure, useApp } from '@/lib/client'
import { requestCardTab } from '@/lib/card-tab'
import { tieYears, type TieKind } from '@/lib/genogram-ties'
import { fitWay, tieHiddenFromReaders, tiesBetween, tieWays, wayFrom, type TieWay } from '@/lib/tie-edit'
import { lifeYears, personName, unionEnd, type Certainty, type ParentKind, type Person, type Tie, type Union } from '@/lib/types'
import { cn } from '@/lib/utils'
import { DialogControl } from '@/components/ui/icon-button'
import { MarkerDetailFields, rangeBlocks, type DetailValue } from './marker-detail-fields'
import { Mini } from './person-mini'
import { openTieEditor, TieKindPicker, TieSwatch, useTieKinds, useTieWords, useTieWrites } from './genogram-ties'

/** What the card needs from the drag that opened it. */
export interface LinkPanelOpen {
  /** The person the line was drawn from, and the one it was dropped on. */
  a: string
  b: string
  /** Where the pointer was let go, in the window: the card keeps away from it. */
  x: number
  y: number
  /** Marks the chart's view as the person's, and returns what undoes that when the change fails. */
  anchor: () => () => void
  /** The link the drag guessed from the chart's rows: the one chip that starts chosen. */
  guess?: GuessedLink | null
}
export type GuessedLink = 'parent' | 'child' | 'spouse'

let opened: (LinkPanelOpen & { serial: number }) | null = null
let serial = 0
const listeners = new Set<() => void>()
const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn) } }

/** Opens the card over the chart, or closes it with null. */
export function openLinkPanel(next: LinkPanelOpen | null) {
  opened = next && { ...next, serial: ++serial }
  for (const fn of listeners) fn()
}

/** The one place the card is shown: mounted once in the app. */
export function LinkPanelHost() {
  const open = useSyncExternalStore(subscribe, () => opened, () => null)
  if (!open) return null
  const { serial: key, ...rest } = open
  return <LinkPanel key={key} {...rest} onClose={() => openLinkPanel(null)} />
}

/** The kinds shown as chips before "More": the ones people reach for most; the rest are one press away. */
export const QUICK_TIES = ['close', 'love', 'distant', 'cut-off', 'conflict', 'rivalry', 'emotional-support', 'care']

/** Whether the people are tied by one link of the tree, and which: what the card says is already there. */
export type Direct = { type: 'spouse'; union: Union } | { type: 'parent'; parent: string; child: string; kind: ParentKind; certainty: Certainty } | null
export function directLink(a: string, b: string, unions: Union[], parentChild: { parentId: string; childId: string; kind: ParentKind; certainty: Certainty }[]): Direct {
  const union = unions.find((u) => (u.aId === a && u.bId === b) || (u.aId === b && u.bId === a))
  if (union) return { type: 'spouse', union }
  const link = parentChild.find((l) => (l.parentId === a && l.childId === b) || (l.parentId === b && l.childId === a))
  return link ? { type: 'parent', parent: link.parentId, child: link.childId, kind: link.kind, certainty: link.certainty } : null
}

/** Everyone below `id`, through every child link. */
function below(id: string, children: Map<string, string[]>) {
  const seen = new Set<string>()
  const walk = (x: string) => { for (const c of children.get(x) ?? []) if (!seen.has(c)) { seen.add(c); walk(c) } }
  walk(id)
  return seen
}

const chipBase = 'inline-flex min-h-8 min-w-0 max-w-full items-center gap-1.5 rounded-full border px-2.5 py-1 text-left text-[13px] leading-tight transition-colors [@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:px-3.5'
const chipLook = 'border-input bg-white text-ink hover:bg-muted'
const chipOn = 'border-ink bg-ink text-white hover:bg-ink'

function Chip({ on, disabled, className, children, ...rest }: { on?: boolean } & React.ComponentProps<'button'>) {
  return <button type="button" aria-pressed={on} disabled={disabled} className={cn(chipBase, on ? chipOn : chipLook, 'disabled:cursor-not-allowed disabled:opacity-45', className)} {...rest}>{children}</button>
}

export function LinkPanel({ a, b, anchor, guess, onClose }: LinkPanelOpen & { onClose: () => void }) {
  const app = useApp()
  const { t, canEdit, byId, family, graph, lang } = app
  const qc = useQueryClient()
  const { kinds, byId: kindById } = useTieKinds()
  const words = useTieWords()
  const writes = useTieWrites()
  const pa = byId.get(a), pb = byId.get(b)
  const root = useRef<HTMLDivElement>(null)
  const before = useRef<Element | null>(null)
  const nameOf = (p: Person | undefined) => (p && !p.hidden ? personName(p) || t('Untitled') : t('Hidden_neuter'))
  const short = (p: Person | undefined, o: Person | undefined) => (p && !p.hidden ? (p.givenName && p.givenName !== o?.givenName ? p.givenName : personName(p)) || t('Untitled') : t('Hidden_neuter'))

  // Focus goes into the card, and comes back to the chart when it closes.
  useEffect(() => {
    before.current = document.activeElement
    return () => {
      const back = before.current instanceof HTMLElement && before.current.isConnected && before.current !== document.body ? before.current : document.querySelector<HTMLElement>(`.pcard[data-person="${CSS.escape(a)}"] .card-main`)
      back?.focus({ preventScroll: true })
    }
  }, [a])
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('[role=dialog][data-state=open], [data-radix-popper-content-wrapper]')) { e.preventDefault(); onClose() } }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [onClose])

  // The card stands in the free gap between the open panels, above the bottom bar, as the notice at the foot does: it never covers a sidebar.
  const [placed, setPlaced] = useState(false)
  // The card scrolls inside itself: the foot fades while there is more below, so a cut-off row reads as continuing.
  const body = useRef<HTMLDivElement>(null)
  const markMore = () => { const el = body.current; if (el) el.toggleAttribute('data-more', el.scrollTop + el.clientHeight < el.scrollHeight - 2) }
  useLayoutEffect(() => {
    const el = root.current
    if (!el) return
    const run = () => {
      let left = 12, right = 12
      for (const side of document.querySelectorAll<HTMLElement>('aside.panel, aside.side-sheet')) {
        if (side.hidden) continue
        const r = side.getBoundingClientRect()
        if (r.width < 40 || r.height < 40 || r.top > innerHeight - 60) continue
        if (r.left + r.width / 2 < appLeft() + appWidth() / 2) left = Math.max(left, Math.round(inApp(r.right)) + 12)
        else right = Math.max(right, Math.round(appRight() - r.left) + 12)
      }
      el.style.setProperty('--toast-l', `${left}px`)
      el.style.setProperty('--toast-r', `${right}px`)
      // A notice already standing at the foot (an Undo still to come) stays reachable: the card stands above it.
      const toast = document.querySelector<HTMLElement>('.toast')
      el.style.setProperty('--lp-lift', toast ? `${toast.offsetHeight + 8}px` : '0px')
      markMore()
      setPlaced(true)
    }
    run()
    addEventListener('resize', run)
    // The panels may still be sliding in, and a notice may come and go.
    const timer = setInterval(run, 250)
    return () => { removeEventListener('resize', run); clearInterval(timer) }
  }, [])
  useEffect(() => { if (placed) root.current?.focus({ preventScroll: true }) }, [placed])

  const direct = useMemo(() => directLink(a, b, graph.unions, graph.parentChild), [a, b, graph.unions, graph.parentChild])
  const kin = family.relation(a, b, lang)
  const ties = tiesBetween(graph.ties, a, b)
  const anyLiving = !!(pa?.living || pb?.living)

  // --- what is there ---
  const kinLine = (() => {
    if (!direct && !kin) return null
    if (direct?.type === 'spouse') return t('Spouses')
    if (direct?.type === 'parent') return t('Parent and child')
    return kin ? kin.label.charAt(0).toLocaleUpperCase() + kin.label.slice(1) : null
  })()
  const kinNote = (() => {
    if (direct?.type === 'spouse') {
      const u = direct.union
      const end = unionEnd(u)
      const dates = [u.startDate, end ? (u.endDate && u.endDate !== '?' ? u.endDate : '') : ''].some(Boolean) ? `${u.startDate || '?'} – ${end ? (u.endDate && u.endDate !== '?' ? u.endDate : '?') : ''}`.trim() : ''
      return [u.kind === 'marriage' ? t('Marriage') : t('Unregistered'), end === 'divorced' ? t('divorced') : end === 'separated' ? t('separated') : end === 'widowed' ? t('widowed') : '', dates].filter(Boolean).join(' · ')
    }
    if (direct?.type === 'parent') {
      const parent = byId.get(direct.parent), child = byId.get(direct.child)
      const female = child?.sex === 'F'
      const kind = direct.kind === 'birth' ? '' : direct.kind === 'adopted' ? (female ? t('adopted') : t('adopted_masculine')) : direct.kind === 'foster' ? t('foster') : t('step')
      return [`${short(parent, child)} → ${short(child, parent)}`, kind].filter(Boolean).join(' · ')
    }
    return kin && !direct ? t('Not a direct link in the tree') : ''
  })()

  // --- adding a family link ---
  type Role = 'parent' | 'child' | 'spouse' | 'sibling'
  const parentsA = family.parents.get(a) ?? [], parentsB = family.parents.get(b) ?? []
  const childrenOf = family.children
  const refusal = (role: Role): string => {
    if (role === 'parent') {
      if (below(a, childrenOf).has(b)) return t('This person is a descendant: they cannot also be a parent')
      if (parentsA.length >= 2) return t('This person already has two parents')
    }
    if (role === 'child') {
      if (below(b, childrenOf).has(a)) return t('This person is an ancestor: they cannot also be a child')
      if (parentsB.length >= 2) return t('This person already has two parents')
    }
    if (role === 'spouse' && (family.spouses.get(a) ?? []).includes(b)) return t('They are already a couple')
    if (role === 'sibling') {
      if (!parentsA.length) return t('Add their parents first: brothers and sisters share parents')
      if (parentsB.length) return t('This person already has parents')
      if (below(a, childrenOf).has(b) || below(b, childrenOf).has(a)) return t('A relative in a direct line cannot also be a brother or sister')
    }
    return ''
  }
  const roles: Role[] = ['parent', 'child', 'spouse', 'sibling']
  const [role, setRole] = useState<Role | null>(() => (!direct && guess && !refusal(guess) ? guess : null))
  const [kind, setKind] = useState<'birth' | 'adopted' | 'foster' | 'step'>('birth')
  const [union, setUnion] = useState<'marriage' | 'civil'>('marriage')
  const [busy, setBusy] = useState(false)
  const sexB = pb?.sex
  const female = sexB === 'F'
  const kindWord = (k: 'birth' | 'adopted' | 'foster' | 'step') => k === 'birth' ? (female ? t('birth_feminine') : t('birth_masculine')) : k === 'adopted' ? (female ? t('adopted') : t('adopted_masculine')) : k === 'foster' ? t('foster') : role === 'child' ? t('stepchild') : t('step')
  const roleWord = (r: Role) => (r === 'parent' ? t('Parent') : r === 'child' ? t('Child') : r === 'spouse' ? t('Spouse') : t('Sibling'))

  const finish = async (said: string) => {
    await qc.invalidateQueries({ queryKey: ['graph'] })
    qc.invalidateQueries({ queryKey: ['history'] })
    const id = await lastChangeId()
    app.notify(said, [{ label: t('Undo'), run: async () => { try { await api(`history/${id}/undo`, { json: {} }); await qc.invalidateQueries() } catch (e) { app.notify(undoFailure(e, t)) } } }])
  }
  const addKinship = async () => {
    if (!role || busy || refusal(role)) return
    setBusy(true)
    const cancel = anchor()
    const word = role === 'parent' ? (female ? t('mother') : sexB === 'M' ? t('father') : t('parent')) : role === 'child' ? (female ? t('daughter') : sexB === 'M' ? t('son') : t('child')) : role === 'spouse' ? t('spouse') : t('Sibling')
    try {
      if (role === 'sibling') await api('relations/set-parents', { json: { childId: b, parentIds: parentsA } })
      else {
        const spouses = family.spouses.get(a) ?? []
        await api('relations', { json: {
          type: role === 'parent' ? (female ? 'mother' : 'father') : role === 'child' ? (female ? 'daughter' : 'son') : 'spouse', to: a, other: b,
          otherParentId: role === 'child' && spouses.length === 1 && !parentsB.length ? spouses[0] : null,
          ...(role === 'spouse' ? { unionKind: union } : kind !== 'birth' ? { kind } : {}),
        } })
      }
    } catch (e) {
      cancel()
      setBusy(false)
      app.notify(`${t('Could not save')}: ${(e as Error).message}`)
      return
    }
    onClose()
    await finish(`${nameOf(pb)} — ${word}: ${nameOf(pa)}`)
  }

  // --- adding a relationship line ---
  const offered = kinds.filter((k) => !k.hidden)
  const quick = QUICK_TIES.map((id) => offered.find((k) => k.id === id)).filter((k): k is TieKind => !!k)
  const [more, setMore] = useState(false)
  const [details, setDetails] = useState(false)
  const [detail, setDetail] = useState<DetailValue>({})
  const [pending, setPending] = useState<TieKind | null>(null)
  const start = Math.max(0, ...[pa, pb].map((p) => parseInt((p?.birthDate || String(p?.birthYear ?? '')).match(/\d{3,4}/)?.[0] ?? '', 10) || 0)) || undefined
  const hintId = useId()
  const rangeBad = rangeBlocks(detail)
  const addTie = async (k: TieKind, way: TieWay) => {
    if (busy || rangeBad) return
    if (k.id === 'other' && !detail.note?.trim()) { setDetails(true); return }
    setBusy(true)
    const body = Object.fromEntries(Object.entries(detail).flatMap(([f, v]) => { const s = (v ?? '').trim(); return s ? [[f, s]] : [] }))
    const done = await writes.add({ aId: a, bId: b, kind: k.id, direction: fitWay(way, k.direction), ...body })
    setBusy(false)
    if (done) onClose()
  }
  const pickKind = (k: TieKind) => { if (tieWays(k.direction).length) setPending(k); else void addTie(k, 'mutual') }
  const wayLabel = (w: TieWay) => (w === 'mutual' ? t('Both ways') : w === 'forward' ? `${short(pa, pb)} → ${short(pb, pa)}` : `${short(pb, pa)} → ${short(pa, pb)}`)

  const head = t('{a} and {b}').replace('{a}', () => nameOf(pa)).replace('{b}', () => nameOf(pb))
  const person = (p: Person | undefined) => (
    <span className="flex min-w-0 flex-1 basis-[9rem] items-center gap-2">
      {p && !p.hidden ? <Mini person={p} size={32} /> : <span className="size-8 flex-none rounded-full border border-dashed border-input" aria-hidden />}
      <span className="min-w-0">
        <span className="block break-anywhere text-sm font-medium leading-snug text-ink">{nameOf(p)}</span>
        {p && !p.hidden && lifeYears(p) && <span className="block text-xs leading-snug text-ink-soft tabular-nums">{lifeYears(p)}</span>}
      </span>
    </span>
  )

  const tieRow = (tie: Tie) => {
    const k = kindById.get(tie.kind)
    const way = wayFrom(tie, a)
    const years = tieYears(tie)
    const label = k ? words.label(k) : t('Unknown relationship')
    const locked = canEdit && tieHiddenFromReaders(tie, k, anyLiving)
    return (
      <li key={tie.id} className="flex min-w-0 items-center gap-1">
        <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-0.5 rounded-lg bg-muted px-2 py-1 text-[13px]">
          <TieSwatch kind={k} way={way} width={26} height={9} />
          <span className="min-w-0 break-anywhere text-ink">{label}</span>
          <span className="text-xs text-ink-soft">{way === 'mutual' ? t('Both ways') : way === 'forward' ? `${short(pa, pb)} → ${short(pb, pa)}` : `${short(pb, pa)} → ${short(pa, pb)}`}{years ? ` · ${years}` : ''}</span>
          {locked && <span className="sr-only">{t('Seen only by editors')}</span>}
        </span>
        {canEdit && (
          <>
            <DialogControl icon={Pencil} label={`${t('Change')}: ${label}`} onClick={() => { onClose(); openTieEditor({ tie, a }) }} />
            <DialogControl icon={Trash2} label={`${t('Remove the relationship')}: ${label}`} className="hover:!text-destructive" onClick={() => void writes.remove(tie.id)} />
          </>
        )}
      </li>
    )
  }

  return (
    <div ref={root} tabIndex={-1} role="dialog" aria-label={head} data-link-panel className="float link-panel" style={placed ? undefined : { visibility: 'hidden' }}>
      <header className="flex items-start gap-1 border-b border-border px-3 pb-2 pt-3">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-1.5 gap-y-2">
          {person(pa)}
          <span aria-hidden className="flex-none text-ink-faint">—</span>
          {person(pb)}
        </div>
        <DialogControl label={t('Close')} onClick={onClose} className="-mr-1 -mt-0.5" />
      </header>
      <div ref={body} onScroll={markMore} className="link-panel-body flex min-h-0 flex-col gap-3 overflow-y-auto px-3 pb-3 pt-2.5">
        <section aria-label={t('Already there')} className="flex flex-col gap-1.5">
          <h3 className="text-xs font-medium text-ink-soft">{t('Family link')}</h3>
          {kinLine ? (
            <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-sm">
              <span className="break-anywhere font-medium text-ink">{kinLine}</span>
              {kinNote && <span className="break-anywhere text-xs text-ink-soft">{kinNote}</span>}
              {canEdit && direct && <button type="button" className="ml-auto inline-flex min-h-8 items-center gap-1 rounded-md px-1.5 text-xs text-ink-soft underline underline-offset-2 hover:bg-muted hover:text-ink [@media(pointer:coarse)]:min-h-11" onClick={() => { onClose(); app.focus(a, { center: false }); requestCardTab({ personId: a, tab: 'family' }) }}>{t('Change the family link')}</button>}
            </div>
          ) : <p className="text-sm text-ink-soft">{t('They are not related in the tree yet.')}</p>}
          {kinLine && !direct && <p className="text-xs text-ink-soft">{t('They are related, but not by a direct link of the tree.')}</p>}
          {ties.length > 0 && (
            <>
              <h3 className="mt-1 text-xs font-medium text-ink-soft">{t('Relationship lines')}</h3>
              <ul className="flex flex-col gap-1">{ties.map(tieRow)}</ul>
            </>
          )}
          {!ties.length && <p className="text-xs text-ink-soft">{t('No relationship line between them yet.')}</p>}
        </section>

        {canEdit && !direct && (
          <section aria-label={t('Add a family link')} className="flex flex-col gap-1.5 border-t border-border pt-2.5">
            <h3 className="text-xs font-medium text-ink-soft" id="lp-kin">{t('Add a family link')}</h3>
            <p className="text-xs leading-snug text-ink-soft">{t('How is {b} related to {a}?').replace('{b}', () => short(pb, pa)).replace('{a}', () => short(pa, pb))}</p>
            <div role="group" aria-labelledby="lp-kin" className="flex flex-wrap gap-1.5">
              {roles.map((r) => {
                const why = refusal(r)
                return <Chip key={r} on={role === r} disabled={!!why} title={why || undefined} onClick={() => setRole(r)}>{roleWord(r)}</Chip>
              })}
            </div>
            {roles.filter((r) => refusal(r)).length > 0 && <p className="text-xs leading-snug text-ink-soft max-sm:hidden">{roles.filter((r) => refusal(r)).map((r) => `${roleWord(r)}: ${refusal(r)}`).join('. ')}</p>}
            {(role === 'parent' || role === 'child') && (
              <div role="radiogroup" aria-label={t('Relationship')} className="flex flex-wrap gap-1.5">
                {(['birth', 'adopted', 'foster', 'step'] as const).map((k) => <Chip key={k} role="radio" aria-checked={kind === k} aria-pressed={undefined} on={kind === k} onClick={() => setKind(k)}>{kindWord(k)}</Chip>)}
              </div>
            )}
            {role === 'spouse' && (
              <div role="radiogroup" aria-label={t('Union')} className="flex flex-wrap gap-1.5">
                {(['marriage', 'civil'] as const).map((k) => <Chip key={k} role="radio" aria-checked={union === k} aria-pressed={undefined} on={union === k} onClick={() => setUnion(k)}>{k === 'marriage' ? t('Marriage') : t('Unregistered')}</Chip>)}
              </div>
            )}
            {role === 'sibling' && <p className="text-xs leading-snug text-ink-soft">{t('They will get the same parents.')}</p>}
            <button type="button" className="bar-btn on self-start font-medium [@media(pointer:coarse)]:h-11" disabled={!role || busy} onClick={() => void addKinship()}>
              {role ? `${t('Add')}: ${roleWord(role)}` : t('Choose a family link')}
            </button>
          </section>
        )}

        {canEdit && (
          <section aria-label={t('Add a relationship line')} className="flex flex-col gap-1.5 border-t border-border pt-2.5">
            <h3 className="text-xs font-medium text-ink-soft" id="lp-tie">{t('Add a relationship line')}</h3>
            <p className="text-xs leading-snug text-ink-soft">{t('Draw a line showing how they get on: close, tense, distant…')}</p>
            <div role="group" aria-labelledby="lp-tie" className="flex flex-wrap gap-1.5">
              {quick.map((k) => (
                <Chip key={k.id} on={pending?.id === k.id} disabled={busy || rangeBad} aria-describedby={rangeBad ? hintId : undefined} onClick={() => pickKind(k)} title={words.description(k)}>
                  <TieSwatch kind={k} width={20} height={8} className={pending?.id === k.id ? 'brightness-200' : undefined} />
                  <span className="break-anywhere">{words.label(k)}</span>
                </Chip>
              ))}
              <Chip on={more} aria-expanded={more} onClick={() => setMore((v) => !v)}>
                {more ? t('Fewer kinds') : t('More kinds…')}
                {more ? <ChevronUp size={13} aria-hidden /> : <ChevronDown size={13} aria-hidden />}
              </Chip>
            </div>
            {pending && (
              <div role="group" aria-label={t('Direction')} className="flex flex-col gap-1.5 rounded-lg bg-muted p-2">
                <span className="text-xs text-ink-soft">{t('Which way?')} · {words.label(pending)}</span>
                <div className="flex flex-wrap gap-1.5">
                  {tieWays(pending.direction).map((w) => <Chip key={w} disabled={busy || rangeBad} aria-describedby={rangeBad ? hintId : undefined} onClick={() => void addTie(pending, w)}><span className="break-anywhere">{wayLabel(w)}</span></Chip>)}
                </div>
              </div>
            )}
            {more && <TieKindPicker value="" anyLiving={anyLiving} onPick={pickKind} />}
            <button type="button" className="inline-flex min-h-8 items-center gap-1 self-start rounded-md px-1 text-xs text-ink-soft hover:text-ink [@media(pointer:coarse)]:min-h-11" aria-expanded={details} onClick={() => setDetails((v) => !v)}>
              {details ? <ChevronUp size={13} aria-hidden /> : <ChevronDown size={13} aria-hidden />}{t('Details…')}
            </button>
            {details && (
              <div className="flex flex-col gap-2.5">
                <MarkerDetailFields value={detail} start={start} set={(patch) => setDetail((d) => ({ ...d, ...patch }))} commit={() => {}} hintId={hintId} byDefault={false} hiddenNote={t('Readers and people with a view link do not see this relationship.')} />
                <p className="text-xs text-ink-soft">{t('The details are saved with the line you choose above.')}</p>
              </div>
            )}
          </section>
        )}
        {!canEdit && <p className="text-xs text-ink-soft">{t('Only editors can change the links.')}</p>}
      </div>
    </div>
  )
}
