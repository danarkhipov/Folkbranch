'use client'
// What this account's browser still holds goes to the server: the outbox of changes (lib/sync), whose answers refresh what
// they touched and say what the person should know, and the conversations with the assistant the archive has not got yet
// (lib/chat-store.ts). Split from family-app.tsx.
import { useEffect, type RefObject } from 'react'
import type { QueryClient } from '@tanstack/react-query'
import { carryChats } from '@/lib/chat-store'
import type { AppCtx } from '@/lib/client'
import { qk } from '@/lib/query-keys'
import { startSync, sync } from '@/lib/sync'
import type { Mutation, PushResult } from '@/lib/sync/engine'
import { personName, type Me, type Person } from '@/lib/types'

/**
 * What a person should know about a change the server has answered for. These stand until closed: the change may have been
 * made long before, offline, and a notice that leaves by itself is easy to miss.
 */
export function sayOutcome(m: Mutation, r: PushResult, { t, notify, undoEntry, person }: {
  t: (key: string) => string; notify: AppCtx['notify']; undoEntry: AppCtx['undoEntry']; person: (id: string) => Person | undefined
}) {
  // Which card it is about: said on the notice, so that two of them never fold into one and lose the first one's way back.
  const about = m.entity === 'person' ? person(String(m.payload.id)) : undefined
  const named = (text: string) => (about && personName(about) ? `${text} — ${personName(about)}` : text)
  // An item this page removed (a marker, a fact) was changed by someone meanwhile, so it stayed: said, with the way to remove it now.
  if (r.kept?.length && m.entity === 'person') {
    const id = String(m.payload.id)
    notify(named(t('Something you removed was changed by someone meanwhile, so it was kept.')), [{ label: t('Remove anyway'), run: () => {
      const p = person(id) as unknown as Record<string, { id?: string }[]> | undefined
      if (!p) return
      const patch = Object.fromEntries([...new Set(r.kept!.map((k) => k.field))].map((f) => [f, (p[f] ?? []).filter((x) => !r.kept!.some((k) => k.field === f && k.id === x?.id))]))
      const seen = Object.fromEntries(Object.keys(patch).map((f) => [f, p[f]]))
      void sync.mutate('person', 'update', { id, patch, seen }, { key: `person:${id}` })
    } }], { stay: true, variant: 'warning' })
  }
  // This change replaced a value someone else had set meanwhile: said once, with the way back.
  if (r.overwrote?.length && r.historyId) {
    const id = r.historyId, by = r.overwrote.find((o) => o.by)?.by
    notify(named(by ? t('{name} changed this a moment earlier. Yours is kept.').replace('{name}', () => by) : t('Someone changed this a moment earlier. Yours is kept.')), [{ label: t('Undo'), run: () => void undoEntry(id) }], { stay: true, variant: 'warning' })
  }
}

export function useOutbox({ me, edits, qc, t, notify, undoEntry, lookups }: {
  me: Me; /** Whether this account changes the archive: only then is there an outbox. */ edits: boolean; qc: QueryClient; t: (key: string) => string; notify: AppCtx['notify']; undoEntry: AppCtx['undoEntry']
  lookups: RefObject<{ byId?: Map<string, Person> } | null>
}) {
  // At sign-in, and when the line is back.
  useEffect(() => {
    if (me.guest) return
    const carry = () => void carryChats(me.id)
    carry()
    window.addEventListener('online', carry)
    return () => window.removeEventListener('online', carry)
  }, [me.id, me.guest])
  // The outbox of this account: started once, it sends what an earlier visit left.
  useEffect(() => {
    if (!edits) return
    startSync(me.id)
    let later: ReturnType<typeof setTimeout> | undefined
    const off = sync.onResult((m, r) => {
      if (m.entity === 'page' && m.op === 'meta') {
        void qc.invalidateQueries({ queryKey: qk.page(String(m.payload.id)) })
        void qc.invalidateQueries({ queryKey: qk.pages })
      }
      if (m.entity === 'media') {
        void qc.invalidateQueries({ queryKey: qk.media })
        void qc.invalidateQueries({ queryKey: qk.photo(String(m.payload.id)) })
      }
      if (m.entity === 'contact') void qc.invalidateQueries({ queryKey: qk.contactsOf(String(m.payload.id)) })
      clearTimeout(later)
      later = setTimeout(() => { qc.invalidateQueries({ queryKey: qk.graph }); qc.invalidateQueries({ queryKey: qk.history }); if (m.entity === 'view') qc.invalidateQueries({ queryKey: qk.views }) }, 100)
      sayOutcome(m, r, { t, notify, undoEntry, person: (id) => lookups.current?.byId?.get(id) })
    })
    // The archive was restored or replaced, or a page deleted, while this browser held unsaved text of it: that is kept in Settings, Recovery, and the page reads the archive again.
    const offRestored = sync.onRestored((why) => {
      void qc.invalidateQueries()
      notify(why === 'deleted' ? t('A page was deleted while it had text you had not saved. The text is kept in Settings, Recovery.') : t('The archive was restored while this page was open. What you had not saved is kept in Settings, Recovery.'), [], { stay: true })
    })
    return () => { off(); offRestored(); clearTimeout(later) }
  }, [me.id]) // eslint-disable-line react-hooks/exhaustive-deps
}
