'use client'
import { useEffect, useEffectEvent, useRef } from 'react'
import { CloseButton } from './icon-button'

/** Phone lists occupy the visible viewport, including the space normally used by the bars. */
export function ListHeader({ title, close, marker = false }: { title?: string; close: () => void; marker?: boolean }) {
  const header = useRef<HTMLElement>(null)
  const start = useRef<number | null>(null)
  const dismiss = useEffectEvent(close)
  useEffect(() => {
    // Radix also renders select items in a detached fragment while the portal mounts.
    if (!header.current?.isConnected || !matchMedia('(max-width: 640px)').matches) return
    const key = crypto.getRandomValues(new Uint32Array(2)).join("-")
    history.pushState({ ...history.state, listSheet: key }, '')
    const back = () => { if (history.state?.listSheet !== key) dismiss() }
    window.addEventListener('popstate', back)
    return () => {
      window.removeEventListener('popstate', back)
      if (history.state?.listSheet === key) history.back()
    }
  }, [])
  return <header ref={header} className={marker ? 'geno-list-header' : 'list-header'}
    onPointerDown={(e) => {
      if (!e.isPrimary || e.pointerType === 'mouse' || (e.target as Element).closest('button')) return
      start.current = e.clientY
      e.currentTarget.setPointerCapture(e.pointerId)
    }}
    onPointerCancel={() => { start.current = null }}
    onPointerUp={(e) => {
      if (start.current !== null && e.clientY - start.current > 48) close()
      start.current = null
    }}>
    <span className="truncate font-semibold" title={title}>{title}</span>
    <CloseButton className={marker ? 'geno-list-close' : undefined} onClick={close} />
  </header>
}
