'use client'
import { useEffect } from 'react'
import { showToast } from '@/components/ui/toast'

/**
 * Some screens never catch a refused request, so the person pressed a button and nothing seemed to happen.
 * In the demo a refusal that nobody caught is shown as a notice, in the server's own words.
 */
export function DemoNotice() {
  useEffect(() => {
    const onRejected = (e: PromiseRejectionEvent) => {
      const r = e.reason as { status?: number; message?: unknown } | null
      if (r?.status !== 403 || typeof r.message !== 'string' || !r.message.startsWith('Not available in the demo')) return
      e.preventDefault()
      showToast({ id: 'demo-refusal', variant: 'error', text: r.message, duration: 8000 })
    }
    window.addEventListener('unhandledrejection', onRejected)
    return () => window.removeEventListener('unhandledrejection', onRejected)
  }, [])
  return null
}
