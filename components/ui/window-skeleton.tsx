'use client'
// What stands where a window will be while its file comes (an early press, a slow line): the window's own frame, at its own
// size and place, with its title and close button at once, so nothing small appears first and nothing jumps when the window
// takes over. The mark shows only when the wait is longer than WAIT_MS. Each window's frame: components/window-frames.tsx.
import { useEffect, useLayoutEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react'
import { DIALOG_BOX, DIALOG_OVERLAY } from '@/components/ui/dialog'
import { CloseButton } from '@/components/ui/icon-button'
import { LoaderMark } from '@/components/ui/loader'
import { Portal } from '@/components/ui/overlay'
import { Panel, PanelHeader } from '@/components/ui/panel'
import { holdsFocus, useFrameUp } from '@/components/ui/window-swap'
import { useWords } from '@/lib/client'
import { cn } from '@/lib/utils'

/** A wait shorter than this shows the frame only. */
export const WAIT_MS = 300

export interface FrameProps {
  /** The mark while it loads; what went wrong and what can be done when it did not come. */
  body: ReactNode
  failed: boolean
  close: (() => void) | null
  t: (s: string) => string
  props: Record<string, unknown>
}
export type WindowFrame = (frame: FrameProps) => ReactNode

export function Waiting() {
  const t = useWords()?.t ?? ((s: string) => s)
  const [late, setLate] = useState(false)
  useEffect(() => { const timer = setTimeout(() => setLate(true), WAIT_MS); return () => clearTimeout(timer) }, [])
  return late ? <div role="status" aria-busy="true" aria-label={t('Loading…')} data-lazy-loading="" className="flex w-full justify-center p-2"><LoaderMark /></div> : null
}

/** Escape closes the frame as it would the window, and reaches nothing under it. */
function useEscapeClose(close: (() => void) | null) {
  const latest = useRef(close)
  useEffect(() => { latest.current = close })
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !latest.current) return
      e.preventDefault()
      e.stopPropagation()
      latest.current()
    }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  }, [])
}

/**
 * The focus goes into the frame as it would into the window (a menu that opened it closes), and back to where it was when
 * the frame goes, before the window arrives: the window then returns it there when it is closed.
 */
function useTakeFocus() {
  const box = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const from = document.activeElement as HTMLElement | null
    const frame = box.current
    frame?.focus({ preventScroll: true })
    const give = () => { if (from?.isConnected && (frame?.contains(document.activeElement) || document.activeElement === document.body)) from.focus({ preventScroll: true }) }
    const forget = holdsFocus(give)
    return () => { forget(); give() }
  }, [])
  return box
}

/** A window in the middle of the screen. */
export function DialogFrame({ title, heading, box, close, closeClass, children }: { title: string; heading?: ReactNode; box: string; close: (() => void) | null; closeClass?: string; children: ReactNode }) {
  useFrameUp()
  useEscapeClose(close)
  const focus = useTakeFocus()
  if (typeof document === 'undefined') return null
  return (
    <Portal>
      <div data-state="open" className={cn(DIALOG_OVERLAY, 'pointer-events-auto')} onPointerDown={(e) => { e.preventDefault(); close?.() }} />
      <div ref={focus} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} data-state="open" data-window-frame="" className={cn(DIALOG_BOX, 'pointer-events-auto flex flex-col', box)}>
        {heading}
        {children}
        {close && <CloseButton className={cn('absolute top-3 right-3', closeClass)} onClick={close} />}
      </div>
    </Portal>
  )
}

/** The middle of a frame, where the mark or the trouble stands. */
export const FrameBody = ({ children, className }: { children: ReactNode; className?: string }) => <div className={cn('flex min-h-0 flex-1 items-center justify-center p-2', className)}>{children}</div>

export const FrameTitle = ({ children }: { children: ReactNode }) => <div className="flex-none pr-10"><h2 className="font-serif text-lg font-medium">{children}</h2></div>

/** A side sheet (History, Review): the panel itself with nothing in it yet. */
export function SheetFrame({ title, className, close, children }: { title: string; className: string; close: (() => void) | null; children: ReactNode }) {
  useFrameUp()
  return (
    <Panel label={title} onClose={close ?? undefined} className={className} data-window-frame="">
      <PanelHeader title={title} onClose={close ?? undefined} />
      <FrameBody>{children}</FrameBody>
    </Panel>
  )
}

/** A panel whose place the caller's classes give (the person's card, the assistant). */
export function AsideFrame({ label, header, children, ...place }: Omit<ComponentProps<'aside'>, 'aria-label'> & { label: string; header: ReactNode }) {
  useFrameUp()
  return (
    // Everything the caller says about the place goes on: the docked assistant is shown by an attribute, not only its classes.
    <aside aria-label={label} {...place} data-window-frame="">
      {header}
      <FrameBody>{children}</FrameBody>
    </aside>
  )
}
