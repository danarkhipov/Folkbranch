'use client'
// A list that has no answer yet is not an empty list: placeholders while it comes, and what happened and a retry when it
// cannot (no connection, or the server refused). The list's own "nothing here yet" words are for a real, empty answer.
import { useEffect, useState } from 'react'
import { CloudOff } from 'lucide-react'
import { ActionButton } from '@/components/ui/action-button'
import { useApp } from '@/lib/client'
import { activeApiTransport } from '@/lib/api-transport'
import { cn } from '@/lib/utils'

/** What a query says about itself (TanStack Query's result fits). */
export interface Asked { data: unknown; fetchStatus: 'fetching' | 'paused' | 'idle'; isError: boolean; error?: unknown; refetch: () => unknown }

/**
 * True while there is nothing to draw: the caller shows <NoAnswer> then, and its list otherwise. A refusal is an answer:
 * a list this person may not read, or one that is not there, is empty, and no connection will change it. So is any error of
 * the browser demo, which answers from this device: a list it does not keep (accounts, drafts, keys).
 */
export function unanswered(q: { data: unknown; isError: boolean; error?: unknown }) {
  if (q.data !== undefined) return false
  if (!q.isError) return true
  const status = (q.error as { status?: number } | null | undefined)?.status
  return !(status === 403 || status === 404 || !!activeApiTransport())
}

export function NoAnswer({ query, shape = 'rows', className }: { query: Asked; shape?: 'rows' | 'tiles' | 'text'; className?: string }) {
  const { t } = useApp()
  const stuck = query.fetchStatus === 'paused' || query.isError
  // A quick answer shows nothing in between.
  const [late, setLate] = useState(false)
  useEffect(() => { const timer = setTimeout(() => setLate(true), 200); return () => clearTimeout(timer) }, [])
  if (stuck) {
    return (
      <div role="alert" data-no-answer="" className={cn('flex flex-col items-start gap-2 text-sm text-ink-soft', className)}>
        <p className="flex items-start gap-2"><CloudOff size={16} aria-hidden className="mt-0.5 flex-none" />{t('This did not load. Check the connection.')}</p>
        <ActionButton action="retry" variant="secondary" size="sm" aria-busy={query.fetchStatus === 'fetching'} onClick={() => void query.refetch()}>{t('Try again')}</ActionButton>
      </div>
    )
  }
  return (
    <div role="status" aria-busy="true" aria-label={t('Loading…')} data-skeleton="" className={cn(shape === 'tiles' ? 'grid grid-cols-3 gap-2' : 'flex flex-col gap-2', !late && 'invisible', className)}>
      {Array.from({ length: shape === 'tiles' ? 6 : 3 }, (_, i) => (
        <div key={i} data-slot="skeleton" className={cn('animate-pulse rounded-md bg-muted', shape === 'tiles' ? 'aspect-square' : shape === 'text' ? 'h-4' : 'h-14')} style={shape === 'text' ? { width: `${[90, 75, 60][i]}%` } : undefined} />
      ))}
    </div>
  )
}
