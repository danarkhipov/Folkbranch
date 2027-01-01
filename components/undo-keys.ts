// Ctrl+Z (⌘Z) takes back the person's own last change in the archive, Ctrl+Shift+Z or Ctrl+Y (⌘⇧Z) brings back what was
// last taken back. Inside a text field the keys stay the field's own while the person has typed in it; a field they only
// stepped into does not hold the key back. Everything goes through the history, so it is recorded like the Undo button and
// anyone else's later edit is never overwritten. Every way of undoing in the app ends in `takeBack` below: one place that
// settles what is still unsaved first, takes back exactly one entry, and says what happened, with a way to try again.
import { may } from '@/lib/access/policy'
import { useEffect } from 'react'
import type { QueryClient } from '@tanstack/react-query'
import { api, apiMade, settleWrites, undoFailure, useApp, type AppCtx, refreshAfter } from '@/lib/client'
import type { HistoryEntry } from '@/lib/types'
import { lastDrag, takeView } from '@/lib/view-undo'

/**
 * Which entry an undo or a redo acts on, from the person's own entries, newest first. Pure, for the tests.
 *
 * An entry that took back a change is an undo; one that took back an undo is a redo; one that took that back is an undo again,
 * and so on down the chain to the change it all started from. Replaying them oldest first gives what can be undone (changes in
 * force, newest last) and what can be redone (changes taken back, with nothing new done after them). Undo takes back the newest of
 * the first, Redo brings back the newest of the second: three undos are three redos, and Ctrl+Z after a redo goes on backwards
 * instead of going back and forth.
 */
export function undoTarget(mine: HistoryEntry[], redo: boolean): HistoryEntry | null {
  const byId = new Map(mine.map((e) => [e.id, e]))
  const depth = (e: HistoryEntry): number => (e.undoOf ? 1 + (byId.has(e.undoOf) ? depth(byId.get(e.undoOf)!) : 0) : 0)
  const root = (e: HistoryEntry): string => (e.undoOf ? (byId.has(e.undoOf) ? root(byId.get(e.undoOf)!) : e.undoOf) : e.id)
  const inForce: string[] = []
  const takenBack: string[] = []
  const drop = (list: string[], id: string) => { const at = list.lastIndexOf(id); if (at >= 0) list.splice(at, 1) }
  for (const e of [...mine].reverse()) {
    const id = root(e)
    if (!e.undoOf) { inForce.push(id); takenBack.length = 0 }
    else if (depth(e) % 2) { drop(inForce, id); takenBack.push(id) }
    else { drop(takenBack, id); inForce.push(id) }
  }
  const want = (redo ? takenBack : inForce).at(-1)
  if (!want) return null
  // The newest entry of that chain that still stands and does the right thing: a change or a redo to take back, an undo to bring back.
  return mine.find((e) => !e.undoneAt && root(e) === want && (depth(e) % 2 === 1) === redo) ?? null
}

/** What an undo needs from the app: who is acting, how to say things, and what to refresh. */
export interface UndoEnv { me: { id: string }; notify: AppCtx['notify']; t: (key: string) => string; qc: QueryClient }

/** Entries being taken back right now, so a second press on the same notice does not undo twice and then complain. */
const inFlight = new Set<string>()
let stepBusy = false

/**
 * Takes back one history entry (or, with `redo`, the undo that took it back) and says so. Never silent: when it cannot, the
 * notice says why in words a person can act on, and one that may work later (no connection, a server error) offers Try again.
 * Returns whether the entry was taken back.
 */
export async function takeBack(env: UndoEnv, id: string, opts: { redo?: boolean; summary?: string } = {}): Promise<boolean> {
  const { notify, t, qc } = env
  if (inFlight.has(id)) return false
  inFlight.add(id)
  try {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      notify(t('Undo needs a connection. Try again when you are back online.'), [{ label: t('Try again'), run: () => void takeBack(env, id, opts) }], { stay: true })
      return false
    }
    await apiMade(`history/${id}/undo`, { json: {} })
    await refreshAfter(qc)
    notify(opts.summary ? `${t(opts.redo ? 'Redone' : 'Undone')}: ${opts.summary}` : t(opts.redo ? 'Redone' : 'Undone'))
    return true
  } catch (err) {
    const status = (err as { status?: number }).status
    if (status === 409) {
      // Taken back already (another window, a double press), or changed after it: the history says which.
      const rows = await api<HistoryEntry[]>('history?limit=100').catch(() => null)
      void refreshAfter(qc)
      notify(rows?.find((r) => r.id === id)?.undoneAt ? t('This change is already taken back') : undoFailure(err, t))
    } else if (status && status < 500 && status !== 408 && status !== 429) {
      notify(undoFailure(err, t))
    } else {
      // No answer, or the server could not: nothing was lost, and pressing again may work.
      notify(t('That did not work. Check the connection and try again.'), [{ label: t('Try again'), run: () => void takeBack(env, id, opts) }], { stay: true })
    }
    return false
  } finally {
    inFlight.delete(id)
  }
}

/**
 * Takes back the person's own last change (`redo` false) or brings back what was last taken back (`redo` true), through the
 * history, with the same notice. The keys below and the Undo / Redo buttons of the History panel all call this one function.
 */
export async function undoStep(env: UndoEnv, redo: boolean): Promise<void> {
  if (stepBusy) return
  stepBusy = true
  try {
    // How the chart looks (turned over, a branch, groups) was changed since the archive last was: that goes back first.
    const look = takeView(redo)
    if (look) { env.notify(`${env.t(redo ? 'Redone' : 'Undone')}: ${look}`); return }
    const drag = !redo && lastDrag()
    if (drag) return await drag()
    // What is still on its way (a field just left, a page's text) is saved first: the newest change must be in the list this reads.
    await settleWrites()
    const list = await api<HistoryEntry[]>('history?limit=100')
    const entry = undoTarget(list.filter((h) => h.userId === env.me.id), redo)
    if (!entry) { env.notify(env.t(redo ? 'Nothing to redo' : 'Nothing to undo')); return }
    await takeBack(env, entry.id, { redo, summary: entry.summary })
  } catch (err) {
    env.notify(env.t('That did not work. Check the connection and try again.'), [{ label: env.t('Try again'), run: () => void undoStep(env, redo) }], { stay: true })
    void err
  } finally {
    stepBusy = false
  }
}

/** Undo or Redo of the person's own last change: what the keys and the History panel's buttons run. */
export function useUndoRedo() {
  const { undoStep: step } = useApp()
  return step
}

const isField = (el: HTMLElement) => /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)
const isEditor = (el: HTMLElement) => el.isContentEditable || !!el.closest?.('[contenteditable="true"], .bn-editor')
/** Fields the person has typed in since they stepped into them: the browser's own undo of that typing comes first. */
const typed = new WeakSet<EventTarget>()

/** Whether the keys belong to what has the focus: a page's editor, a field that holds typing, a list, or a window open over the chart. */
export function keysAreTheirs(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null
  if (!el || !el.tagName) return false
  if (isEditor(el) || el.closest?.('[role=dialog], [role=alertdialog]')) return true
  if (el.tagName === 'SELECT') return true
  return isField(el) && typed.has(el)
}

/** Renders nothing: listens for the keys while the archive is open. */
export function UndoKeys() {
  const { me, undoStep: step } = useApp()
  const undoes = may(me, 'history.undo')
  useEffect(() => {
    if (!undoes) return
    const onInput = (e: Event) => { if (e.target) typed.add(e.target) }
    const onFocus = (e: FocusEvent) => { if (e.target) typed.delete(e.target) }
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey
      const key = e.key.toLowerCase()
      const redo = mod && ((key === 'z' && e.shiftKey) || (key === 'y' && !e.shiftKey && !e.metaKey))
      if (!mod || e.altKey || (!redo && !(key === 'z' && !e.shiftKey))) return
      // Where the person is typing the key is the browser's, whether or not it has anything left to take back: the archive is never undone under their hands.
      if (keysAreTheirs(e.target)) return
      e.preventDefault()
      void step(redo)
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('input', onInput, true)
    window.addEventListener('focusin', onFocus, true)
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('input', onInput, true); window.removeEventListener('focusin', onFocus, true) }
  }, [undoes, step])
  return null
}
