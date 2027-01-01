'use client'
// Every part of the app that arrives as a file of its own. A file that does not come stays the trouble of its own window:
// the window says so and offers to try again, and everything around it stays as it was. It is asked for again by itself
// (after a pause that grows, and when the connection returns), so nothing has to be pressed once the line is back.
// Not React.lazy (nor next/dynamic, which is built on it): that keeps a failed import for good and throws it at the whole page.
import { useCallback, useContext, useEffect, useReducer, useRef, useState, type ComponentType, type ReactNode } from 'react'
import { ActionButton } from '@/components/ui/action-button'
import { Button } from '@/components/ui/button'
import { LoaderMark, SHOW_AFTER_MS } from '@/components/ui/loader'
import { Waiting, type WindowFrame } from '@/components/ui/window-skeleton'
import { FromWindowFrame, handFocusBack } from '@/components/ui/window-swap'
import { useWords } from '@/lib/client'
import { idle } from '@/lib/hands-off'
import { importRetry } from '@/lib/import-retry'
import { FULL_OFFLINE } from '@/lib/offline-flags'
import { serverUp } from '@/lib/http'
import { cn } from '@/lib/utils'

/**
 * How a part that is not here yet is drawn when it has no frame of its own: a block `fill`ing the place it will take,
 * the button that opens it (`trigger`, the props' children), or nothing (`none`).
 */
export type Frame = 'fill' | 'trigger' | 'none'

export interface LazyOptions<P = never> {
  /** How it is drawn until it is here: a plain kind, or the window's own frame (components/ui/window-skeleton.tsx). */
  frame?: Frame | WindowFrame
  /** What a press or a hover asks for ahead of the click (`data-warm`, components/warm-windows.ts). */
  name?: string
  /** Drawn while it loads and when it does not come, in place of a frame (an icon keeps a stand-in). */
  stand?: (props: P) => ReactNode
  /** Fetched ahead in this order, lower numbers first: by the app in the background, and by offline preparation. */
  rank?: number
}

interface Part { rank: number; here: () => boolean; preload: () => Promise<unknown>; name?: string; loaded: () => boolean; load: () => Promise<void> }
const parts: Part[] = []

/** The parts whose own file is not here yet, the one to fetch first at the head. */
export const partsAhead = () => parts.filter((p) => !p.loaded()).sort((a, b) => a.rank - b.rank)

/** Fetches what `name` opens at once, with what those files bring along. Quiet: the window itself says when it did not come. */
export async function preloadNamed(name: string) {
  const tried = new Set<Part>()
  for (;;) {
    const next = partsAhead().filter((p) => p.name === name && !tried.has(p))
    if (!next.length) return
    next.forEach((p) => tried.add(p))
    await Promise.all(next.map((p) => p.load().catch(() => {})))
  }
}

/**
 * Fetches every part up to rank `upTo` that is not here yet, one at a time in idle moments, so a page left open can open
 * those windows without a connection. Parts that bring further lazy parts add them to the queue. Rejects if any did not come.
 */
export async function preloadParts(wait: (rank: number) => Promise<void> = idle, upTo = Infinity) {
  const tried = new Set<Part>()
  let failed: unknown
  for (;;) {
    const next = parts.filter((p) => p.rank <= upTo && !tried.has(p) && !p.here()).sort((a, b) => a.rank - b.rank)[0]
    if (!next) break
    tried.add(next)
    await wait(next.rank)
    await next.preload().catch((e) => { failed = e })
  }
  if (failed) throw failed
}

/** Whether `ms` passed since this was drawn: a load quicker than that shows nothing. */
function useLate(ms: number) {
  const [late, setLate] = useState(false)
  useEffect(() => { const timer = setTimeout(() => setLate(true), ms); return () => clearTimeout(timer) }, [ms])
  return late
}

interface StandInProps { frame: Frame | WindowFrame; failures: number; busy: boolean; retry: () => void; props: Record<string, unknown> }

/** What stands where a part will be: the loader, or what went wrong and what can be done. */
function StandIn({ frame, failures, busy, retry, props }: StandInProps) {
  const t = useWords()?.t ?? ((s: string) => s)
  const late = useLate(SHOW_AFTER_MS)
  const fromFrame = useContext(FromWindowFrame)
  const onClose = props.onClose as (() => void) | undefined, onOpenChange = props.onOpenChange as ((open: boolean) => void) | undefined
  const close = onClose ? () => onClose() : onOpenChange ? () => onOpenChange(false) : null

  const reload = async () => { if (await serverUp() || props.browserDemo) location.reload() }
  const failed = (
    <div role="alert" data-lazy-failed="" className="flex flex-col items-center gap-3 text-center text-sm text-ink">
      <p>{t('This did not load. Check the connection.')}</p>
      <div className="flex flex-wrap justify-center gap-2">
        <ActionButton action="retry" variant="secondary" size="sm" aria-busy={busy} disabled={busy} onClick={retry}>{t('Try again')}</ActionButton>
        {/* A part that failed twice may be one this browser will not ask for again until the page is reloaded. */}
        {failures > 1 && <Button variant="ghost" size="sm" onClick={() => void reload()}>{t('Reload')}</Button>}
      </div>
    </div>
  )

  if (frame === 'trigger') return <span className="contents" onClick={retry}>{props.children as ReactNode}</span>
  if (typeof frame !== 'string') return frame({ props, close, t, failed: !!failures, body: failures ? failed : <Waiting /> })
  if (frame === 'fill' && fromFrame && !failures) return <div role="status" aria-busy="true" aria-label={t('Loading…')} />
  if (frame === 'none' || (!late && !failures)) return frame === 'fill' ? <div className={cn('min-h-32', props.className as string)} /> : null

  const body = failures ? failed : (
    <div role="status" aria-busy="true" aria-label={t('Loading…')} data-lazy-loading="" className="flex w-full justify-center p-2"><LoaderMark /></div>
  )

  return <div className={cn('flex min-h-32 h-full items-center justify-center p-4', props.className as string)}>{body}</div>
}

/** A component that arrives as its own file. `preload` fetches it ahead of use and rejects if it did not come. */
export function lazyPart<P extends object>(load: () => Promise<ComponentType<P>>, { frame = 'none', stand, rank = 30, name }: LazyOptions<P> = {}) {
  let Loaded: ComponentType<P> | null = null
  let pending: Promise<void> | null = null
  const preload = () => {
    if (Loaded) return Promise.resolve()
    return (pending ??= importRetry(load).then((c) => {
      Loaded = c
      // What a window needs for its first look, not only to save from it: on the way with the window, never holding it up.
      void (c as { look?: () => Promise<unknown> }).look?.().catch(() => {})
    }).finally(() => { pending = null }))
  }
  // A window may ask for more only when something is done in it (saving a picture). It asks for that itself: the same
  // import written elsewhere can be given a different file by the bundler.
  let prepared = false
  // Only with FULL_OFFLINE: what a window needs when used is fetched with it, for use without a connection.
  const more = () => FULL_OFFLINE ? (Loaded as { prepare?: () => Promise<unknown> } | null)?.prepare : undefined
  const ready = async () => { await preload(); await more()?.(); prepared = true }
  // Fetched ahead by name or in the background, a window is its own file only; offline preparation still asks for the rest.
  parts.push({ rank, name, here: () => !!Loaded && (prepared || !more()), preload: ready, loaded: () => !!Loaded, load: preload })

  function Lazy(props: P) {
    const [, draw] = useReducer((n: number) => n + 1, 0)
    const [failures, setFailures] = useState(0)
    const [busy, setBusy] = useState(false)
    const alive = useRef(true)
    // A part kept mounted while closed (the assistant) has nothing to show and nothing to say.
    const shut = (props as { open?: boolean }).open === false
    const ask = useCallback(() => {
      preload().then(() => {
        if (!alive.current) return
        if (typeof frame !== 'string') handFocusBack()
        draw()
      }, () => { if (alive.current) { setFailures((n) => n + 1); setBusy(false) } })
    }, [])
    useEffect(() => {
      alive.current = true
      if (!Loaded) ask()
      return () => { alive.current = false }
    }, [ask])
    useEffect(() => {
      if (!failures || Loaded) return
      const again = () => { if (!document.hidden) ask() }
      const timer = setTimeout(again, Math.min(30_000, 3000 * 2 ** (failures - 1)))
      window.addEventListener('online', again)
      document.addEventListener('visibilitychange', again)
      return () => { clearTimeout(timer); window.removeEventListener('online', again); document.removeEventListener('visibilitychange', again) }
    }, [failures, ask])

    if (Loaded) return <Loaded {...props} />
    if (shut) return null
    if (stand) return stand(props)
    return <StandIn frame={frame} failures={failures} busy={busy} retry={() => { setBusy(true); ask() }} props={props as Record<string, unknown>} />
  }
  return Object.assign(Lazy, { preload })
}
