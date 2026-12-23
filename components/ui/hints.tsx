'use client'
import { useEffect, useRef, useState } from 'react'
import { appHeight, appLeft, appRight } from '@/lib/app-box'

const DELAY = 250
// A row of a list is read by moving over it: a tooltip on its cut-off text waits longer, so it never pops up while passing.
const ROW_DELAY = 600
const GAP = 8
const EDGE = 8
// After a tap the browser moves the pointer's hover to whatever is now under the finger, reported as a mouse.
const AFTER_TAP = 1000

interface Shown { text: string; more: string; left: number; top: number; bottom: number }

/**
 * Every `title` in the app shows as this hint instead of the browser's own, so a new button gets it by itself.
 * `data-hint` adds a line on what the button does. The title goes back when the pointer leaves, so names stay readable by tools.
 * Hover shows it only where there is a fine pointer that hovers; a tap never leaves one behind. Keyboard focus always shows it.
 */
export function Hints() {
  const [shown, setShown] = useState<Shown | null>(null)
  const box = useRef<HTMLDivElement>(null)
  const held = useRef<{ el: HTMLElement; title: string } | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const tapped = useRef(0)
  // The key that last moved the focus: a dialog closed with Escape (or Enter, Space) hands the focus back to its button, and
  // that button needs no hint then; Tab and the arrows walk to a control the reader should be told about.
  const pressed = useRef('')

  useEffect(() => {
    const hide = () => {
      clearTimeout(timer.current)
      if (held.current?.el.isConnected && !held.current.el.title) held.current.el.title = held.current.title
      held.current?.el.removeAttribute('aria-describedby')
      held.current = null
      setShown(null)
    }
    const show = (target: EventTarget | null) => {
      const el = (target as Element | null)?.closest?.<HTMLElement>('[title]:not(iframe)')
      if (held.current?.el === el) return
      hide()
      if (!el?.title) return
      const title = el.title
      // Taken off at once, or the browser's own hint would come up beside this one.
      el.title = ''
      if (!el.getAttribute('aria-label')) el.setAttribute('aria-label', title)
      held.current = { el, title }
      timer.current = setTimeout(() => {
        const r = el.getBoundingClientRect()
        if (el.dataset.hint) el.setAttribute('aria-describedby', 'hint-box')
        setShown({ text: title, more: el.dataset.hint ?? '', left: r.left + r.width / 2, top: r.top, bottom: r.bottom })
      }, !el.matches('button') && el.closest('[data-card-row]') ? ROW_DELAY : DELAY)
    }
    // CSS :hover can persist after the synthetic mouse event. Resume on real movement, not a timer.
    const resumeHover = (e: PointerEvent) => {
      if (e.pointerType === 'touch' || e.timeStamp - tapped.current < AFTER_TAP) return
      document.documentElement.removeAttribute('data-after-tap')
      document.removeEventListener('pointermove', resumeHover, true)
    }
    const touch = (e: PointerEvent) => {
      if (e.pointerType !== 'touch') return
      tapped.current = e.timeStamp
      document.documentElement.setAttribute('data-after-tap', '')
      document.addEventListener('pointermove', resumeHover, true)
    }
    const over = (e: PointerEvent) => {
      if (e.pointerType === 'touch' || !matchMedia('(hover: hover) and (pointer: fine)').matches) return
      if (e.pointerType === 'mouse' && e.timeStamp - tapped.current < AFTER_TAP) return
      show(e.target)
    }
    const out = (e: PointerEvent) => { if (held.current && !held.current.el.contains(e.relatedTarget as Node | null)) hide() }
    // Menu items take focus on pointer movement, just after pointerover started their hint.
    const blur = (e: FocusEvent) => { if (e.relatedTarget !== held.current?.el) hide() }
    const focus = (e: FocusEvent) => { if (!['Escape', 'Enter', ' '].includes(pressed.current) && (e.target as Element).matches?.(':focus-visible')) show(e.target) }
    const key = (e: KeyboardEvent) => { pressed.current = e.key; if (e.key === 'Escape') hide() }
    document.addEventListener('pointerover', over)
    document.addEventListener('pointerout', out)
    document.addEventListener('pointerdown', touch, true)
    document.addEventListener('pointerup', touch, true)
    document.addEventListener('pointerdown', hide, true)
    document.addEventListener('focusin', focus)
    document.addEventListener('focusout', blur)
    document.addEventListener('keydown', key, true)
    window.addEventListener('scroll', hide, true)
    window.addEventListener('blur', hide)
    return () => {
      hide()
      document.removeEventListener('pointermove', resumeHover, true)
      document.documentElement.removeAttribute('data-after-tap')
      document.removeEventListener('pointerover', over)
      document.removeEventListener('pointerout', out)
      document.removeEventListener('pointerdown', touch, true)
      document.removeEventListener('pointerup', touch, true)
      document.removeEventListener('pointerdown', hide, true)
      document.removeEventListener('focusin', focus)
      document.removeEventListener('focusout', blur)
      document.removeEventListener('keydown', key, true)
      window.removeEventListener('scroll', hide, true)
      window.removeEventListener('blur', hide)
    }
  }, [])

  // Measured once on screen: above its control when there is room, below when there is not, and within the window whatever the text.
  useEffect(() => {
    if (!shown || !box.current) return
    const b = box.current
    // Measured at the left edge, where the whole window is free; moved near the right edge a fixed box shrinks to the room
    // left of it and wraps taller than measured, so it keeps the width it was measured at.
    b.style.width = ''
    b.style.width = `${Math.ceil(b.getBoundingClientRect().width)}px`
    const half = b.offsetWidth / 2, h = b.offsetHeight
    const above = shown.top - GAP - h >= EDGE || shown.bottom + GAP + h > appHeight() - EDGE
    const top = above ? shown.top - GAP - h : shown.bottom + GAP
    b.style.left = `${Math.min(Math.max(shown.left, appLeft() + half + EDGE), appRight() - half - EDGE)}px`
    b.style.top = `${Math.min(Math.max(top, EDGE), appHeight() - h - EDGE)}px`
    b.style.visibility = 'visible'
  }, [shown])

  if (!shown) return null
  return (
    <div ref={box} id="hint-box" role="tooltip" className="hint" style={{ left: 0, top: 0, visibility: 'hidden', transform: 'translateX(-50%)' }}>
      <div className="font-medium">{shown.text}</div>
      {shown.more && <div className="hint-more">{shown.more}</div>}
    </div>
  )
}
