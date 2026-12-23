'use client'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useApp } from '@/lib/client'
import { APP_MIN, DOCK_GAP, DOCK_MIN, appWidth } from '@/lib/app-box'

/** A size the person dragged to, remembered in this browser. */
export function useStoredSize(key: string, initial: number, clamp: (n: number) => number) {
  const [size, setSize] = useState(initial)
  useEffect(() => {
    try {
      const saved = Number(localStorage.getItem(key))
      if (saved) setSize(clamp(saved))
    } catch {}
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
  const change = (n: number) => {
    const next = clamp(n)
    setSize(next)
    try { localStorage.setItem(key, String(next)) } catch {}
  }
  return [size, change] as const
}

const cardWidth = (w: number) => Math.round(Math.max(360, Math.min(w, appWidth() - 80)))
const cardHeight = (h: number) => Math.round(Math.max(240, Math.min(h, window.innerHeight - 16)))
export const useCardSize = () => ({ width: useStoredSize('person-panel-width', 480, cardWidth), height: useStoredSize('person-panel-height', 560, cardHeight) })
/** The card's size as it will be, read at once: its frame stands there before the card does (window-frames.tsx). */
export function cardSize() {
  const stored = (key: string, initial: number, clamp: (n: number) => number) => {
    try { const saved = Number(localStorage.getItem(key)); if (saved) return clamp(saved) } catch {}
    return initial
  }
  return { width: stored('person-panel-width', 480, cardWidth), height: stored('person-panel-height', 560, cardHeight) }
}

const useAssistantWidth = () => useStoredSize('assistant-width', 420, (w) => Math.round(Math.max(340, Math.min(w, Math.min(900, window.innerWidth - 80)))))

export function useAssistantDock(open: boolean) {
  const [assistantWidth, setAssistantWidth] = useAssistantWidth()
  // On a wide window the chat docks: a column at the left that pushes the whole app right, so the two stand side by side.
  const [compact, setCompact] = useState(false)
  const [vw, setVw] = useState(() => (typeof window === 'undefined' ? 1280 : window.innerWidth))
  useEffect(() => {
    const on = () => {
      setVw(window.innerWidth)
      setCompact(window.innerWidth <= 640 || (window.innerWidth < 1000 && window.innerHeight <= 500))
    }
    on(); window.addEventListener('resize', on)
    return () => window.removeEventListener('resize', on)
  }, [])
  // The chat's width as a docked column (0: the window is too narrow, the chat is a sheet over the app), never leaving the app less than APP_MIN.
  const docked = vw >= DOCK_MIN ? Math.max(340, Math.min(assistantWidth, vw - APP_MIN - DOCK_GAP)) : 0
  const fullChat = compact && open
  useLayoutEffect(() => {
    if (!fullChat) return
    const viewport = window.visualViewport
    const root = document.documentElement
    const update = () => {
      root.style.setProperty('--chat-height', (viewport?.height ?? innerHeight) + 'px')
      root.style.setProperty('--chat-top', (viewport?.offsetTop ?? 0) + 'px')
    }
    update()
    viewport?.addEventListener('resize', update)
    viewport?.addEventListener('scroll', update)
    return () => {
      viewport?.removeEventListener('resize', update)
      viewport?.removeEventListener('scroll', update)
      root.style.removeProperty('--chat-height')
      root.style.removeProperty('--chat-top')
    }
  }, [fullChat])
  const dock = open ? docked : 0
  useLayoutEffect(() => {
    // The strip the app steps aside for: the floating chat and its margin (12 at the window's edge, 12 to the app).
    document.documentElement.style.setProperty('--dock-w', `${dock ? dock + DOCK_GAP : 0}px`)
    return () => { document.documentElement.style.removeProperty('--dock-w') }
  }, [dock])
  const setDockWidth = (w: number) => setAssistantWidth(docked ? Math.min(w, vw - APP_MIN - DOCK_GAP) : w)
  return { assistantWidth, compact, vw, docked, fullChat, setDockWidth }
}

/** The handle on a panel's edge: drag it, or use the arrow keys when it has focus. A double click goes back to `home`. */
export function PanelEdge({ width, onWidth, home = 420, edge = 'right', label = 'Chat width', className }: { width: number; onWidth: (w: number) => void; home?: number; edge?: 'right' | 'left' | 'top'; label?: string; className?: string }) {
  const { t } = useApp()
  const start = useRef<{ at: number; width: number } | null>(null)
  const place = (e: { clientX: number; clientY: number }) => (edge === 'top' ? e.clientY : e.clientX)
  const sign = edge === 'right' ? 1 : -1
  return (
    <div
      role="separator" aria-orientation={edge === 'top' ? 'horizontal' : 'vertical'} aria-label={t(label)} aria-valuenow={width} tabIndex={0}
      className={`panel-edge panel-edge-${edge} ${className ?? 'max-sm:hidden'}`}
      onPointerDown={(e) => { start.current = { at: place(e), width }; e.currentTarget.setPointerCapture(e.pointerId); document.body.style.userSelect = 'none' }}
      onPointerMove={(e) => { if (start.current) onWidth(start.current.width + sign * (place(e) - start.current.at)) }}
      onPointerUp={() => { start.current = null; document.body.style.userSelect = '' }}
      onPointerCancel={() => { start.current = null; document.body.style.userSelect = '' }}
      onDoubleClick={() => onWidth(home)}
      onKeyDown={(e) => {
        const grow = edge === 'top' ? 'ArrowUp' : edge === 'left' ? 'ArrowLeft' : 'ArrowRight'
        const shrink = edge === 'top' ? 'ArrowDown' : edge === 'left' ? 'ArrowRight' : 'ArrowLeft'
        if (e.key === grow) onWidth(width + 24)
        if (e.key === shrink) onWidth(width - 24)
      }}
    />
  )
}
