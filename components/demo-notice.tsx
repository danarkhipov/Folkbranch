'use client'
import { useEffect } from 'react'
import { showToast } from '@/components/ui/toast'

const REFUSAL = 'Not available in the demo: install your own copy to use this.'

/**
 * Some screens never catch a refused request, so the person pressed a button and nothing seemed to happen.
 * In the demo a refusal that nobody caught is shown as a notice, in the server's own words.
 */
export function DemoNotice({ refusal }: { refusal: string }) {
  useEffect(() => {
    const onRejected = (e: PromiseRejectionEvent) => {
      const r = e.reason as { status?: number; message?: unknown } | null
      if (r?.status !== 403 || typeof r.message !== 'string' || ![REFUSAL, refusal].includes(r.message)) return
      e.preventDefault()
      showToast({ id: 'demo-refusal', variant: 'error', text: r.message, duration: 8000 })
    }
    window.addEventListener('unhandledrejection', onRejected)
    return () => window.removeEventListener('unhandledrejection', onRejected)
  }, [refusal])
  return null
}
