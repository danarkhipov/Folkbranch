'use client'
// The one indicator of saving, in the main bar: everything that saves through the sync engine (cards, relationship lines, the
// chart's placements, pages edited together) is counted here. It is a status, not a button: an icon in a fixed box that moves
// (an arrow rising into the cloud while it saves, a check drawn when it is saved) and rests as a faint cloud with a check.
// Only a state the person can act on (retry, resolve, sign in) is a real button. Timing: lib/sync/indicator.ts; look: .sync-* in
// app/globals.css; the reasoning: docs/UI-KIT.md, "Save indicator".
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { CloudCheck, CloudOff, CloudUpload, Eye, PauseCircle, ServerCog, GitCompareArrows, KeyRound, LifeBuoy, RotateCw, TriangleAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { api, useApp } from '@/lib/client'
import { translate } from '@/lib/i18n'
import { sync } from '@/lib/sync'
import type { Mutation } from '@/lib/sync/engine'
import { isRestarting, subscribeRestarting } from '@/lib/sync/restarting'
import { createIndicator, firstView, needsAction, type IndicatorPhase, type IndicatorView } from '@/lib/sync/indicator'
import { useSyncStatus } from '@/lib/sync/react'
import { personName } from '@/lib/types'
import { cn } from '@/lib/utils'
import { ActionButton } from '@/components/ui/action-button'

/** A change waiting, in words: whose card, or what kind of thing. */
export function useDescribeChange() {
  const { t, byId, me, canEdit } = useApp()
  return (m: Mutation) => {
    if (m.op === 'delete' && m.entity === 'person') { const p = byId.get(String(m.payload.id)); return `${t('Delete')}: ${p ? personName(p) || t('Untitled') : t('A person')}` }
    if (m.op === 'delete' && m.entity === 'page') return `${t('Delete')}: ${t('Page')}`
    if (m.entity === 'person') {
      const p = byId.get(String(m.payload.id))
      return `${p ? personName(p) || t('Untitled') : t('A person')}: ${t('card')}`
    }
    if (m.entity === 'media') return t('Photos_short')
    if (m.entity === 'contact') {
      if (!canEdit || me.id !== m.user) return t('How to reach')
      const person = byId.get(String(m.payload.id))
      const fields: Record<string, string> = { phone: t('Phone'), email: t('Email'), address: t('Address'), note: t('Note') }
      const patch = Object.entries((m.payload.patch ?? {}) as Record<string, string>).map(([k, v]) => `${fields[k]} · ${v}`).join(', ')
      return [person && personName(person), t('How to reach'), patch].filter(Boolean).join(' · ')
    }
    if (m.entity === 'tie') return t('Relationship line')
    if (m.entity === 'relation') return t('Family link')
    if (m.entity === 'view') return t('Card position on the chart')
    if (m.entity === 'page') return t('Page')
    return m.entity
  }
}

/** Everything the save indicator knows, in one place: the bar's indicator and the phone's More button read the same state. */
export function useSyncState() {
  const { t, lang, commands, canEdit, focus } = useApp()
  const s = useSyncStatus()
  const describe = useDescribeChange()
  const [open, setOpen] = useState(false)
  const count = s.pending
  // The server does not answer while it migrates after an update: said calmly, apart from being offline (lib/sync/restarting.ts).
  const restarting = useSyncExternalStore(subscribeRestarting, isRestarting, () => false)
  const phase: IndicatorPhase = restarting && ['idle', 'saving', 'retrying', 'stalled', 'error'].includes(s.phase) ? 'restarting' : s.phase
  const sentence: Record<IndicatorPhase, string> = {
    restarting: t('The server is updating or restarting. Your changes are saved on this device and will be sent when it is back.'),
    idle: t('All changes saved'),
    saving: t('Saving…'),
    offline: translate(lang, 'Offline: {count} changes will be saved when you reconnect', { count }),
    retrying: t('Not saved yet: trying again'),
    stalled: t("Couldn't save: Retry"),
    auth: t('Sign in again to save'),
    error: t("Couldn't save: Retry"),
    conflict: t('Resolve conflict'),
    paused: translate(lang, 'Waiting for the update: {count} changes are kept on this device', { count }),
  }
  const short: Record<IndicatorPhase, string> = {
    restarting: t('Server restarting'), idle: t('Saved'), saving: t('Saving…'), offline: `${t('Offline')} · ${count}`, retrying: t('Saving…'), stalled: t("Couldn't save"), auth: t('Sign in'), error: t("Couldn't save"), conflict: t('Conflict'), paused: `${t('Waiting')} · ${count}`,
  }
  // What is drawn: the engine's phase, but a quick save never shows its spinner and "saved" is held for a moment (lib/sync/indicator.ts).
  const timed = useIndicatorView(phase)
  const view: IndicatorView = phase === 'idle' || phase === 'saving' ? (timed === 'saving' || timed === 'saved' ? timed : 'resting') : phase
  const action = needsAction(view)
  const trouble = action
  const label: Record<IndicatorView, string> = { ...short, resting: '', saved: short.idle, saving: short.saving }
  // The words stay while the label folds away, so it does not empty before it is gone.
  const [kept, setKept] = useState('')
  if (label[view] && label[view] !== kept) setKept(label[view])
  const notKept = !s.durable && s.pending > 0
  const text = notKept ? `${sentence[phase]}. ${t('Not kept on this device: keep this tab open until it is saved')}` : sentence[phase]
  const Icon = { resting: CloudCheck, saved: CloudCheck, saving: CloudUpload, retrying: CloudUpload, offline: CloudOff, restarting: ServerCog, paused: PauseCircle }[view as 'resting']

  // Said to a screen reader when it matters (not every quick save): waiting, trouble, and the moment all is saved again.
  const [said, setSaid] = useState('')
  const last = useRef<IndicatorPhase>('idle')
  useEffect(() => {
    const was = last.current
    last.current = phase
    if (phase === 'saving' || phase === was) return
    if (phase === 'idle' && was === 'saving') return
    setSaid(text)
  }, [phase, text])

  const held = open ? sync.held() : []
  const waiting = open ? sync.pending() : []
  return { t, canEdit, commands, focus, phase, view, action, trouble, text, sentence, short, said, kept, notKept, open, setOpen, held, waiting, describe, Icon }
}
export type SyncState = ReturnType<typeof useSyncState>

/** The status itself, in the main bar: an icon that moves while it saves, a faint cloud with a check at rest. */
export function SyncIndicator() {
  const st = useSyncState()
  const { canEdit, said, action, phase, view, text, Icon, notKept, kept } = st
  if (!canEdit) return null
  return (
    <>
      <span role="status" aria-live="polite" className="sync-slot">
        <span className="sr-only">{said}</span>
        {!action && (
          <span className="sync-ind" data-sync-status={phase} data-sync-view={view} title={text}>
            <span className="sync-ico" aria-hidden><Icon size={16} className={view === 'resting' || view === 'saved' ? 'sync-check' : view === 'saving' || view === 'retrying' ? 'sync-up' : undefined} /></span>
            <span className="sync-label" aria-hidden><span><span>{kept}</span></span></span>
            {notKept && <TriangleAlert size={12} aria-hidden className="ml-1 text-[#8a5412]" />}
          </span>
        )}
      </span>
      <SyncAction st={st} />
    </>
  )
}

/**
 * What a phone's More button says about saving: nothing when all is saved; a faint ring while it saves; a dot in the
 * "waiting" colour when changes wait (offline, trying again, the server restarting); a red mark when the person must act.
 */
export function syncBadgeKind(st: SyncState): 'saving' | 'wait' | 'trouble' | null {
  if (!st.canEdit) return null
  if (st.action) return 'trouble'
  if (st.view === 'saving') return 'saving'
  if (st.view === 'retrying' || st.view === 'offline' || st.view === 'paused' || st.view === 'restarting') return 'wait'
  return null
}

/**
 * The first row of a phone's More menu when saving is not simply fine: the button that acts (retry, resolve, sign in) with the
 * words in full, or, for a state with nothing to press (offline, waiting for the update), the same words as a status line.
 */
export function SyncRow({ st }: { st: SyncState }) {
  const kind = syncBadgeKind(st)
  if (!kind || kind === 'saving') return null
  if (st.action) return <SyncAction st={st} row />
  const { Icon } = st
  return <div role="status" data-sync-row data-sync-view={st.view} className="sync-row-info"><Icon size={16} aria-hidden /><span>{st.text}</span></div>
}

/** The one button of the save indicator that is a button: retry, resolve, sign in. As a row in the menu it carries the whole sentence. */
export function SyncAction({ st, row }: { st: SyncState; row?: boolean }) {
  const { t, phase, view, action, text, sentence, notKept, open, setOpen, held, waiting, describe, focus, commands, trouble } = st
  if (!action) return null
  const popover = view === 'error' || view === 'conflict'
  const acting = { stalled: { Icon: RotateCw, word: t('Retry') }, error: { Icon: GitCompareArrows, word: t('Resolve') }, conflict: { Icon: GitCompareArrows, word: t('Resolve') }, auth: { Icon: KeyRound, word: t('Sign in') } }[view as 'stalled']
  const button = row ? (
    <Button variant="bar" data-sync-status={phase} data-sync-view={view} data-sync-row title={text} aria-label={text} className="sync-action sync-row text-destructive"
      onClick={popover ? undefined : view === 'auth' ? () => window.open('/login', '_blank', 'noopener') : () => sync.retry()}>
      <acting.Icon size={16} aria-hidden /><span className="nav-label">{text}</span>
    </Button>
  ) : (
    <Button variant="secondary" size="xs" data-sync-status={phase} data-sync-view={view} title={text} aria-label={text} className="sync-action text-destructive"
      onClick={popover ? undefined : view === 'auth' ? () => window.open('/login', '_blank', 'noopener') : () => sync.retry()}>
      <acting.Icon size={14} aria-hidden /><span className="nav-label">{acting.word}</span>
    </Button>
  )
  return popover ? (
    <Popover surface={row ? 'bottom' : 'main'} open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{button}</PopoverTrigger>
      <PopoverContent align={row ? 'center' : 'end'} side={row ? 'top' : undefined} size="lg" className="flex flex-col gap-2 p-3 text-sm" data-sync-panel="">
        <p className={cn('font-medium', trouble && 'text-destructive')}>{sentence[phase]}</p>
        {notKept && <p className="text-xs text-[#8a5412]">{t('Not kept on this device: keep this tab open until it is saved')}</p>}
        {held.length > 0 && (
          <ul className="flex max-h-60 flex-col gap-1 overflow-auto" aria-label={t('Changes that need you')}>
            {held.map((m) => (
              <li key={m.id} className="flex flex-col gap-1 py-1" data-held-change={m.id}>
                <span className="break-anywhere">{describe(m)}</span>
                <span className="text-xs text-ink-soft break-anywhere">{m.held?.delete ? t('It was changed by someone after you deleted it.') : m.held?.deleted ? t('{name} deleted it meanwhile.').replace('{name}', m.held.deleted.by) : m.held?.kind === 'conflict' ? t('Someone else changed the same item meanwhile.') : m.held?.reason || t('The server refused this change.')}</span>
                {m.held?.delete ? (
                  <span className="flex flex-wrap gap-1" data-delete-decision="">
                    <Button size="xs" variant="secondary" onClick={() => void sync.discard(m.id)}>{t('Keep it')}</Button>
                    <Button size="xs" variant="danger" onClick={() => sync.retry(m.id, { force: true })}>{t('Delete anyway')}</Button>
                    {cardOf(m) && <Button size="xs" variant="ghost" leading={Eye} onClick={() => { setOpen(false); focus(cardOf(m), { center: true }) }}>{t('See what changed')}</Button>}
                  </span>
                ) : (
                  <span className="flex flex-wrap gap-1">
                    {m.held?.deleted && <ActionButton action="restore" size="xs" variant="secondary" onClick={() => void bringBack(m)}>{t('Bring it back')}</ActionButton>}
                    <Button size="xs" variant="secondary" leading={RotateCw} onClick={() => sync.retry(m.id)}>{m.held?.kind === 'conflict' ? t('Keep mine') : t('Retry')}</Button>
                    <Button size="xs" variant="ghost" onClick={() => void sync.discard(m.id)}>{t('Discard (keep a copy)')}</Button>
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
        {!held.length && waiting.length > 0 && <p className="text-xs text-ink-soft">{waiting.slice(0, 3).map(describe).join('; ')}{waiting.length > 3 ? '…' : ''}</p>}
        <span className="flex flex-wrap gap-1">
          <Button size="sm" variant="secondary" leading={RotateCw} onClick={() => sync.retry()}>{t('Retry now')}</Button>
          <Button size="sm" variant="ghost" leading={LifeBuoy} onClick={() => { setOpen(false); commands.settings('data') }}>{t('Recovery')}</Button>
        </span>
      </PopoverContent>
    </Popover>
  ) : button
}

/** The card a change is about, to see what changed there. */
const cardOf = (m: Mutation) => String(m.entity === 'tie' ? (m.payload.seen as { tie?: { aId?: string } } | undefined)?.tie?.aId ?? '' : m.entity === 'person' ? m.payload.id : '')
/** Brings back a record someone deleted (an undo of that history entry), then sends this change again. */
const bringBack = async (m: Mutation) => {
  try { await api(`history/${m.held!.deleted!.historyId}/undo`, { json: {} }); sync.retry(m.id) } catch { /* the indicator keeps the change; Discard keeps a copy */ }
}

/** The timed view of the engine's phase (see lib/sync/indicator.ts), as React state. */
function useIndicatorView(phase: IndicatorPhase): IndicatorView {
  const [view, setView] = useState<IndicatorView>(() => firstView(phase))
  const ctl = useRef<ReturnType<typeof createIndicator> | null>(null)
  useEffect(() => {
    const c = createIndicator(setView)
    ctl.current = c
    c.update(phase)
    return () => { c.dispose(); ctl.current = null }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one controller per mount; later phases go to update below
  }, [])
  useEffect(() => { ctl.current?.update(phase) }, [phase])
  return view
}
