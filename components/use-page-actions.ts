'use client'
// What can be done with the pages of a biography: open, add, delete, move, rename, copy. A new page left blank is not
// kept. Split from person-pages.tsx.
import { useEffect, useRef, type RefObject } from 'react'
import { api, useApp } from '@/lib/client'
import { announceRebase } from '@/lib/autosave'
import { ancestors, isWithin, rootPage, type Placement } from '@/lib/page-tree'
import type { PageMeta, Person } from '@/lib/types'
import { sync } from '@/lib/sync'
import { useEscape } from '@/components/hooks/use-escape'
import { holdKeyboard } from './editor-keyboard'
import type { PageActions } from './page-tree'
import type { Biography, Place, View } from './use-person-pages'

export function usePageActions({ person, biography, view, twoPane, selected, root, box, focusRowAfterRef }: {
  person: Person; biography: Biography; view: View; twoPane: boolean; selected: PageMeta | undefined
  root: RefObject<HTMLDivElement | null>; box: RefObject<HTMLDivElement | null>; focusRowAfterRef: RefObject<string | null>
}) {
  const { t, confirm, notify } = useApp()
  const { key, qc, pages, setOpenId, setView, setMotion, fresh, setFresh, untouched, refresh } = biography

  /** A new page left blank is not kept: it goes without a trace, and the place before it comes back. */
  const dropUntouched = (): Place | null => {
    const u = untouched.get()
    if (!u) return null
    untouched.set(null)
    qc.setQueryData<PageMeta[]>(key, (old) => old?.filter((p) => p.id !== u.id))
    // Only while it is still blank: text put in it from another window, or restored, is never deleted with it.
    api(`pages/${u.id}?ifBlank=1`, { method: 'DELETE' }).catch(() => {}).then(refresh)
    return u.back
  }
  // Closing the card or the tab with the blank page still open is leaving it too.
  const leaving = useRef(dropUntouched)
  useEffect(() => { leaving.current = dropUntouched })
  useEffect(() => () => { leaving.current() }, [])
  // Escape on a blank new page gives it up and goes back to where it was made, rather than closing the whole card.
  useEscape((e) => {
    if (untouched.get()?.id !== fresh || !root.current?.contains(e.target as Node)) return
    e.preventDefault()
    e.stopPropagation()
    const back = dropUntouched()
    setOpenId(back?.id ?? null)
    if (back?.view === 'list') { setMotion('back'); setView('list') }
    setFresh(null)
  }, { enabled: !!fresh, capture: true, ignoreHandled: true })

  const open = (id: string) => {
    // With the list in sight, a page just made stays in it when another is opened: it must not vanish from under the finger.
    if (twoPane) untouched.set(null)
    else if (untouched.get()?.id !== id) dropUntouched()
    if (view === 'list') setMotion('in')
    setOpenId(id)
    setView('page')
    setFresh(null)
  }
  const toList = () => {
    dropUntouched()
    focusRowAfterRef.current = selected?.id ?? null
    setMotion('back')
    setView('list')
  }
  const adding = useRef(false)
  const add = async (parentPageId?: string) => {
    // A second tap while the first page is still being made is the same tap.
    if (adding.current) return
    adding.current = true
    // Within the tap itself: an iPad shows its keyboard only for a field focused by the finger, and the title is not there yet.
    const release = holdKeyboard(t('Title_name'))
    try {
      const back: Place = { id: selected?.id ?? null, view }
      // Asking for one more page keeps the blank one made before it: two taps on "+" are two pages.
      untouched.set(null)
      const p = await api<PageMeta>('pages', { json: { personId: person.id, title: '', parentPageId } })
      // In the list at once, so the page opens without the first page showing through while the list is read again.
      qc.setQueryData<PageMeta[]>(key, (old) => (old?.some((x) => x.id === p.id) ? old : [...(old ?? []), p]))
      refresh()
      untouched.set({ id: p.id, back })
      if (view === 'list') setMotion('in')
      setOpenId(p.id)
      setView('page')
      setFresh(p.id)
    } catch {
      release()
      notify(t('Could not save'))
    } finally {
      adding.current = false
    }
  }
  const remove = async (p: PageMeta) => {
    // The main page holds all the others: it goes only when it is the last one.
    if (pages.length > 1 && rootPage(pages)?.id === p.id) return
    const inside = pages.filter((x) => x.id !== p.id && isWithin(pages, p.id, x.id)).length
    const note = inside ? t('The pages inside it are deleted too: {count}. This can be undone in the change history.').replace('{count}', String(inside)) : undefined
    if (await confirm(t('Delete «{name}»?').replace('{name}', () => p.title || t('Untitled')), t('Delete'), note)) {
      // Through the outbox: kept on this device, sent when it can, and applied only to the page as it was seen here (docs/UPDATE-SAFETY.md).
      const ids = [p.id, ...pages.filter((x) => x.id !== p.id && isWithin(pages, p.id, x.id)).map((x) => x.id)]
      const answer = await sync.mutate('page', 'delete', { id: p.id, seen: { updatedAt: p.updatedAt, ids } }, { key: `page:${p.id}` })
      if (answer.status === 'refused') notify(`${t('Could not save')}: ${answer.error ?? ''}`)
      if (untouched.get()?.id === p.id) untouched.set(null)
      if (selected && isWithin(pages, p.id, selected.id)) {
        // The open page went: its parent comes forward, or the list when there is none.
        const parent = ancestors(pages, p.id).at(-1)
        setOpenId(parent?.id ?? null)
        if (!parent && !twoPane) setView('list')
      }
      refresh()
    }
  }
  const changeMeta = async (p: PageMeta, patch: Partial<PageMeta>) => {
    const seen = Object.fromEntries(Object.keys(patch).map(k => [k, p[k as keyof PageMeta]]))
    const r = await sync.mutate('page', 'meta', { id: p.id, patch, seen }, { key: `page:${p.id}`, wait: 0 })
    if (r.status === 'refused') notify(t('Could not save'))
    // The demo worker answers here directly. Server receipts are handled on replay by useOutbox.
    if (r.status === 'applied') announceRebase(p.id, r.result, patch.title)
    refresh()
  }
  const move = async (id: string, to: Placement) => {
    const p = pages.find(page => page.id === id)
    if (!p) return notify(t('Could not move the page'))
    await changeMeta(p, to)
  }
  const setIcon = (p: PageMeta, icon: string) => changeMeta(p, { icon })
  const rename = (p: PageMeta, title: string) => changeMeta(p, { title })
  const duplicate = async (p: PageMeta) => {
    try {
      const copy = await api<PageMeta>(`pages/${p.id}/duplicate`, { json: { title: t('{name} (copy)').replace('{name}', () => p.title || t('Untitled')) } })
      refresh()
      // On the list, the copy appears in it; with the page in front, the copy opens.
      if (view === 'page') open(copy.id)
      else setOpenId(copy.id)
    } catch {
      notify(t('Could not save'))
    }
  }
  const focusTitle = () => {
    const el = box.current?.querySelector<HTMLTextAreaElement>('[data-page-title]')
    if (view !== 'page' || !el) return false
    el.focus()
    el.select()
    return true
  }
  const actions: PageActions = { open, add, remove, move, rename, duplicate, icon: setIcon, focusTitle }
  return { actions, open, add, toList }
}
