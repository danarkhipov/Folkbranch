'use client'
// The one way an export says what it is doing: the Folkbranch mark, the step in words, a bar only when the count is real,
// the time it has taken, Cancel while it can be stopped, then the file's name and size, or the reason and another try.
// The state is lib/export/progress.ts; only these two components listen to it, so a fast count redraws nothing else.
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Ban, CircleCheck, TriangleAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { LoaderMark } from '@/components/ui/loader'
import { createExportStore, type ExportState, type ExportStep, type ExportStore } from '@/lib/export/progress'
import { cn } from '@/lib/utils'

const kept = new Map<string, ExportStore>()

/**
 * For work that goes on when its window is closed (a download, a copy, loading a file): one store a name for the life of the
 * page, so it finishes, and the window opened again shows where it is.
 */
export function useKeptExportStore(name: string): ExportStore {
  const [store] = useState(() => kept.get(name) ?? kept.set(name, createExportStore()).get(name)!)
  return store
}

/** For work that belongs to its window: one export at a time, stopped when the window goes. */
export function useExportStore(): ExportStore {
  const [store] = useState(() => createExportStore())
  useEffect(() => store.dispose, [store])
  return store
}

const runningKey = (s: ExportState) => (s.status === 'running' ? s.key : null)
/** Which button's export is running, if any. */
export const useRunning = (store: ExportStore) => useSyncExternalStore(store.subscribe, () => runningKey(store.get()), () => null)

/**
 * A button that starts an export. While one runs it says "Preparing…" (or `busy`) and takes no second press, but keeps the
 * focus: a disabled button would drop it to the top of the page.
 */
export function ExportButton({ store, id, busy, onClick, children, ...props }: React.ComponentProps<typeof Button> & { store: ExportStore; id: string; busy: React.ReactNode }) {
  const running = useRunning(store)
  return (
    <Button {...props} type="button" data-export-button={id} aria-disabled={running !== null || undefined} onClick={(e) => { if (running === null) onClick?.(e) }}>
      {running === id ? busy : children}
    </Button>
  )
}

export function formatBytes(bytes: number, lang: string, t: (key: string) => string) {
  const unit = bytes < 1024 * 1024 ? 'KB' : bytes < 1024 ** 3 ? 'MB' : 'GB'
  const value = bytes / (unit === 'KB' ? 1024 : unit === 'MB' ? 1024 ** 2 : 1024 ** 3)
  const word = { KB: t('KB'), MB: t('MB'), GB: t('GB') }[unit]
  return `${new Intl.NumberFormat(lang, { maximumFractionDigits: unit === 'KB' ? 0 : 1 }).format(unit === 'KB' ? Math.ceil(value) : value)} ${word}`
}

function countOf(step: ExportStep, lang: string, t: (key: string) => string) {
  const { done, total, unit } = step
  if (done === undefined) return ''
  const shown = (n: number) => (unit === 'bytes' ? formatBytes(n, lang, t) : new Intl.NumberFormat(lang).format(n))
  if (!total) return shown(done)
  return (step.about ? t('{done} of about {total}') : t('{done} of {total}')).replace('{done}', shown(done)).replace('{total}', shown(total))
}

/** Shown from the second second: a quick export needs no clock. */
function Elapsed({ since }: { since: number }) {
  const [now, setNow] = useState(since)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(timer)
  }, [since])
  const s = Math.floor((now - since) / 1000)
  return s < 2 ? null : <span data-export-elapsed="">{`${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`}</span>
}

export function ExportProgress({ store, t, lang, className }: { store: ExportStore; t: (key: string) => string; lang: string; className?: string }) {
  const state = useSyncExternalStore(store.subscribe, store.get, store.get)
  const box = useRef<HTMLDivElement>(null)
  // The button the export was started from: focus goes back there when a button of this panel goes away.
  const origin = useRef<HTMLElement | null>(null)
  const determinate = state.status === 'running' && !!state.step.total && state.step.done !== undefined
  // The panel grows when its bar first comes: brought into view once more then, and left alone after, wherever it was scrolled.
  const barred = useRef(false)
  useEffect(() => {
    if (!determinate || barred.current) return
    barred.current = true
    box.current?.scrollIntoView({ block: 'nearest' })
  }, [determinate])
  useEffect(() => {
    if (state.status !== 'running') barred.current = false
    if (state.status === 'idle') return
    const focused = document.activeElement
    if (state.status === 'running' && focused instanceof HTMLElement && focused !== document.body && !box.current?.contains(focused)) origin.current = focused
    box.current?.scrollIntoView({ block: 'nearest' })
  }, [state.status])
  const back = () => origin.current?.focus({ preventScroll: true })

  const file = state.status === 'done' ? [state.result.name, state.result.bytes === undefined ? '' : formatBytes(state.result.bytes, lang, t)].filter(Boolean).join(' · ') : ''
  const said = state.status === 'running' ? state.step.label
    : state.status === 'done' ? (state.result.name ? `${t('File ready')}: ${file}` : state.result.note ?? t('File ready'))
      : state.status === 'failed' ? `${t('Could not prepare the file')}: ${state.reason}`
        : state.status === 'cancelled' ? t('Cancelled') : ''
  const step = state.status === 'running' ? state.step : null
  const count = step ? countOf(step, lang, t) : ''
  return (
    <>
      {/* Always in the page, so a screen reader hears the first step too; the counts are the bar's, not said one by one. */}
      <p className="sr-only" aria-live="polite" aria-atomic="true">{said}</p>
      {state.status !== 'idle' && (
        <div ref={box} data-export={state.status} data-export-for={state.key} className={cn('flex min-w-0 flex-wrap items-center gap-3 rounded-lg border border-border bg-white p-3', className)} style={{ scrollMarginBottom: 24 }}>
          <span className="flex size-12 flex-none items-center justify-center" aria-hidden="true">
            {step ? <LoaderMark size={48} /> : state.status === 'done' ? <CircleCheck className="size-7 text-ink" /> : state.status === 'failed' ? <TriangleAlert className="size-7 text-destructive" /> : <Ban className="size-7 text-ink-soft" />}
          </span>
          <div className="min-w-[10rem] flex-1 text-sm">
            <p data-export-say="" className={cn('break-anywhere', state.status === 'failed' && 'text-destructive')}>{said}</p>
            {step && (
              <>
                <div role="progressbar" aria-label={step.label} {...(determinate ? { 'aria-valuemin': 0, 'aria-valuemax': step.total, 'aria-valuenow': Math.min(step.done!, step.total!), 'aria-valuetext': count } : {})}
                  className={determinate ? 'mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted' : 'sr-only'}>
                  {determinate && <div className="h-full rounded-full bg-ink motion-safe:transition-[width]" style={{ width: `${Math.min(100, (step.done! / step.total!) * 100)}%` }} />}
                </div>
                <p className="mt-1 flex flex-wrap gap-x-3 text-xs tabular-nums text-ink-soft">
                  {count && <span data-export-count="">{count}</span>}
                  <Elapsed key={state.status === 'running' ? state.run : 0} since={state.status === 'running' ? state.startedAt : 0} />
                </p>
              </>
            )}
            {state.status === 'done' && state.result.name && state.result.note && <p className="mt-1 text-xs text-ink-soft">{state.result.note}</p>}
          </div>
          {state.status === 'running' && state.cancellable && <Button type="button" variant="secondary" size="sm" data-export-cancel="" onClick={() => { back(); store.cancel() }}>{t('Cancel')}</Button>}
          {state.status === 'failed' && <Button type="button" variant="secondary" size="sm" data-export-retry="" onClick={() => { back(); void store.retry() }}>{t('Try again')}</Button>}
          {state.status === 'done' && state.result.action && <Button type="button" size="sm" data-export-action="" onClick={() => void state.result.action!.run()}>{state.result.action.label}</Button>}
        </div>
      )}
    </>
  )
}
