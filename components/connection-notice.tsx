'use client'
// Says so when the server cannot be reached. Split from chart-bars.tsx.
import { useEffect, useState } from 'react'
import { showToast, hideToast } from '@/components/ui/toast'
import { useLiveConnected } from '@/lib/use-live'
import { serverUp } from '@/lib/http'

/** Says so when the server cannot be reached, so nobody types into a chart that will not save. */
export function ConnectionNotice({ t }: { t: (key: string) => string }) {
  const [down, setDown] = useState(false)
  const live = useLiveConnected()
  useEffect(() => {
    const check = () => document.hidden ? undefined : serverUp().then((up) => setDown(!up))
    // An open live line already proves the server is there, so it is asked only while that line is down.
    const timer = live ? undefined : setInterval(check, 15_000)
    window.addEventListener('online', check)
    window.addEventListener('offline', check)
    return () => {
      clearInterval(timer)
      window.removeEventListener('online', check)
      window.removeEventListener('offline', check)
    }
  }, [live])
  const shown = down && !live
  const text = t('No connection to the server. New edits may not be saved')
  useEffect(() => {
    if (shown) showToast({ id: 'connection', variant: 'error', text, duration: null })
    else hideToast('connection')
  }, [shown, text])
  useEffect(() => () => hideToast('connection'), [])
  return null
}
