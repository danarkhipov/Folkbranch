'use client'
// What an open page says when the server was updated (or rolled back) under it (docs/UPDATE-SAFETY.md): calm when nothing is at
// stake, firm when this page may no longer write, and always that what was typed is kept. Reload sends what waits and writes the
// open pages first. A page that is idle (nothing waiting, no dialog, no cursor in a text) reloads by itself when the person comes
// back to it, never while they type.
import { useEffect, useSyncExternalStore } from 'react'
import { RefreshCw } from 'lucide-react'
import { hideToast, showToast } from '@/components/ui/toast'
import { useApp } from '@/lib/client'
import { reloadNow, sync } from '@/lib/sync'
import { dismissUpdate, subscribeUpdate, updateDismissed, updateState, type UpdateState } from '@/lib/sync/version'

const ID = 'app-update'

/** Nothing would be interrupted by a reload: nothing waits to be sent, no dialog is open, no cursor is in a text. */
export function idleForReload() {
  const s = sync.status.get()
  if (s.pending > 0) return false
  if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return false
  const el = document.activeElement as HTMLElement | null
  return !(el && (el.isContentEditable || el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT'))
}

export function UpdateBanner() {
  const { t } = useApp()
  const state = useSyncExternalStore(subscribeUpdate, updateState, () => 'current' as UpdateState)
  const dismissed = useSyncExternalStore(subscribeUpdate, updateDismissed, () => false)
  const keep = t('Your changes are saved on this device.')
  const text: Partial<Record<UpdateState, string>> = {
    'update-available': t('A new version of Folkbranch is ready.'),
    stale: `${t('Folkbranch was updated. Reload to continue.')} ${keep}`,
    'client-too-old': `${t('This page is from an older version of Folkbranch. Reload to continue.')} ${keep}`,
    'newer-tab': `${t('A newer version of Folkbranch is open in another tab. Reload this one to continue.')} ${keep}`,
    'server-too-old': t('The server was rolled back to an older version. Your changes are safe on this device and will be sent when it is updated again.'),
  }
  const shown = text[state]

  useEffect(() => {
    if (!shown || (state === 'update-available' && dismissed)) { hideToast(ID); return }
    const reload = { label: t('Reload'), icon: RefreshCw, run: () => void reloadNow().then((done) => { if (!done) showToast({ id: 'app-update-offline', text: t('That did not work. Check the connection and try again.'), variant: 'warning' }) }) }
    const actions = state === 'server-too-old' ? [] : state === 'update-available' ? [reload, { label: t('Later'), run: dismissUpdate }] : [reload]
    const put = () => showToast({ id: ID, text: shown, variant: state === 'update-available' ? 'info' : 'warning', icon: state === 'update-available' ? RefreshCw : undefined, actions, duration: null })
    put()
    // Notices make room for newer ones; this one matters until it is acted on, so it comes back if another pushed it out.
    const again = setInterval(put, 5000)
    return () => clearInterval(again)
  }, [shown, state, dismissed]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => hideToast(ID), [])

  // Reload by itself only when it costs the person nothing: a new version while they were away, or a file of this build gone.
  useEffect(() => {
    if (state !== 'update-available' && state !== 'stale') return
    const maybe = () => { if (!document.hidden && idleForReload()) void reloadNow() }
    const onVisible = () => { if (!document.hidden) setTimeout(maybe, 500) }
    document.addEventListener('visibilitychange', onVisible)
    const timer = state === 'stale' ? setInterval(maybe, 5000) : undefined
    return () => { document.removeEventListener('visibilitychange', onVisible); clearInterval(timer) }
  }, [state])
  return null
}
