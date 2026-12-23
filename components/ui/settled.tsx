'use client'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useQueryClient, type Query } from '@tanstack/react-query'
import { frameUp } from './window-swap'
import { Waiting } from './window-skeleton'
import { cn } from '@/lib/utils'

/** A line slower than this is not waited for: what is here is shown, with the lists' own placeholders. */
const AT_MOST_MS = 5000

const waiting = (q: Query) => q.state.status === 'pending' && q.state.fetchStatus === 'fetching' && q.getObserversCount() > 0

/**
 * A screen made of several answers, shown once and whole. Its rows used to appear as each answer came, and every one pushed
 * what stood under it. Until the questions this screen asked as it appeared are answered it is laid out but not seen; the
 * mark comes when that takes longer than a moment. Without a connection nothing is waited for.
 */
export function Settled({ className, children, fromFrame }: { className?: string; children: ReactNode; fromFrame?: boolean }) {
  const queries = useQueryClient()
  // What others were already asking is not this screen's to wait for.
  const [others] = useState(() => new Set(queries.getQueryCache().getAll().filter(waiting).map((q) => q.queryHash)))
  // A window whose frame already carried a mark must not restart it for its first data.
  const [swapped] = useState(() => fromFrame ?? frameUp())
  const [shown, setShown] = useState(false)
  const done = useRef(false)
  useEffect(() => {
    if (done.current) return
    let frame = 0
    const show = () => { done.current = true; stop(); setShown(true) }
    const asking = () => queries.getQueryCache().getAll().some((q) => waiting(q) && !others.has(q.queryHash))
    // An answer may raise the next question in the render it causes: looked at again in the frame after.
    const look = () => { cancelAnimationFrame(frame); if (!asking()) frame = requestAnimationFrame(() => { if (!asking()) show() }) }
    const unsubscribe = queries.getQueryCache().subscribe(look)
    const timer = setTimeout(show, AT_MOST_MS)
    const stop = () => { cancelAnimationFrame(frame); clearTimeout(timer); unsubscribe() }
    if (asking()) look()
    else show()
    return stop
  }, [queries, others])
  return (
    <div className={cn('relative', className)} aria-busy={!shown || undefined}>
      {!shown && !swapped && <div className="absolute inset-x-0 top-8 z-1"><Waiting /></div>}
      {/* Seen through, not hidden: a field asked for by name can still take the cursor. */}
      <div className={cn('contents', !shown && '[&>*]:opacity-0')}>{children}</div>
    </div>
  )
}
