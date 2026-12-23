'use client'
// The on-screen keyboard of a tablet or a phone covers the bottom of the window without making the page any shorter (iPadOS
// Safari keeps the layout as it was and only shrinks `visualViewport`). The text then goes on under the keyboard: the line being
// typed, and the caret in it, disappear, and the bar of buttons over the keyboard covers what is left. Notes apps keep the caret
// above the keyboard. This does the same: while the keyboard is up, the page gets room at its end as tall as the keyboard and the
// bar, and after every change of the selection, of the text or of the keyboard, the scrolling box under the text moves just
// enough to bring the caret back above the bar. Nothing happens with a mouse, or with a hardware keyboard (the viewport does not shrink).
import { useEffect, useSyncExternalStore, type RefObject } from 'react'
import { wholeHeight } from '@/lib/app-box'
import { isPhone } from './hooks/use-phone'

/** The bar of buttons over the keyboard (components/page-editor.css), and the air kept between it and the caret. */
export const KEYBOARD_BAR = 52
const AIR = 20
/** Smaller than this, the shrink of the viewport is the browser's own bars, not a keyboard (BlockNote uses the same threshold). */
const KEYBOARD_MIN = 150
/** With less than this left above the keyboard, the card's header makes room for the text. */
const LOW = 480
/** A phone on its side leaves a strip: while a menu is open there the bar gives it its place, and the line being typed stands at the top. */
const STRIP = 240
const strip = () => isPhone() && (window.visualViewport?.height ?? Infinity) < STRIP

interface CaretEditor {
  isFocused: () => boolean
  onSelectionChange: (fn: () => void) => (() => void) | void
  onChange: (fn: () => void) => (() => void) | void
  prosemirrorView?: { coordsAtPos: (pos: number) => { left: number; top: number; bottom: number }; state: { selection: { head: number } } } | null
}

/** How much of the layout the keyboard covers now: 0 when it is down. */
export function keyboardCover(): number {
  const vv = typeof window !== 'undefined' ? window.visualViewport : null
  if (!vv) return 0
  // What is seen of the window with the keyboard down: inside another app the page may be laid out taller than that.
  const layout = Math.min(document.documentElement.clientHeight, Math.max(wholeHeight(), document.documentElement.clientHeight - KEYBOARD_MIN))
  const cover = layout - (vv.offsetTop + vv.height)
  // Zoomed in, the viewport is small too: it is a keyboard only when the shrink stays at the page's own scale.
  return layout - vv.height * vv.scale > KEYBOARD_MIN ? Math.max(0, cover) : 0
}

/** Whether the on-screen keyboard is up, as state. Measured against the window itself, so it is right from the first moment an editor is there, even one made while the keyboard was up already (BlockNote's own hook takes what it first sees for "no keyboard"). */
export const useKeyboardUp = () => useSyncExternalStore(watchViewport, keyboardUp, () => false)
const keyboardUp = () => keyboardCover() > 0
/** How much the keyboard covers, as state: for a sheet that stands at the foot of the screen. */
export const useKeyboardCover = () => Math.round(useSyncExternalStore(watchViewport, keyboardCover, () => 0))
const watchViewport = (tell: () => void) => {
  const vv = window.visualViewport
  vv?.addEventListener('resize', tell)
  vv?.addEventListener('scroll', tell)
  return () => { vv?.removeEventListener('resize', tell); vv?.removeEventListener('scroll', tell) }
}

/** The air between a menu and the line it belongs to, and around it. */
const GAP = 8

type Placed = { x: number; rects: { reference: { x: number; y: number } }; elements: { reference: { getBoundingClientRect: () => DOMRect }; floating: HTMLElement } }
/**
 * A Floating UI middleware: where the menus of "/", "@" and "#" stand while the keyboard is up. On the side of the line with more room,
 * between the top of what is seen and the bar over the keyboard, no taller than that room (the menu scrolls), never over the line.
 */
export const betweenLineAndKeyboard = {
  name: 'betweenLineAndKeyboard',
  fn: ({ x, rects, elements }: Placed) => {
    const vv = window.visualViewport
    if (!vv) return {}
    const menu = elements.floating
    const line = elements.reference.getBoundingClientRect()
    const over = line.top - GAP * 2 - vv.offsetTop
    const under = vv.offsetTop + vv.height - (strip() ? 0 : KEYBOARD_BAR) - GAP * 2 - line.bottom
    const room = Math.max(strip() ? 60 : 80, Math.round(Math.max(over, under)))
    menu.style.maxHeight = `${room}px`
    menu.style.setProperty('--menu-room', `${room}px`)
    const top = over > under ? line.top - GAP - Math.min(menu.offsetHeight, room) : line.bottom + GAP
    const left = Math.max(GAP, Math.min(line.left + x - rects.reference.x, window.innerWidth - menu.offsetWidth - GAP))
    // From the window's measures to the ones the menu is placed in.
    return { x: left - line.left + rects.reference.x, y: top - line.top + rects.reference.y }
  },
}

/**
 * Keeps the on-screen keyboard up while the field it is for is still being made. iPadOS opens the keyboard only for a field focused
 * within the tap itself; a new page's title appears after the server's answer. So an unseen field takes the focus in the tap and the
 * title takes it over. Call it in the handler of the tap; the returned function gives up (the page could not be made).
 */
export function holdKeyboard(label: string): () => void {
  if (typeof window === 'undefined' || !window.matchMedia('(pointer: coarse)').matches) return () => {}
  const field = document.createElement('input')
  field.setAttribute('aria-label', label)
  field.dataset.keyboardHold = ''
  field.tabIndex = -1
  // 16 px: Safari zooms the page in on a field with smaller letters.
  field.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;padding:0;border:0;opacity:0;font-size:16px;pointer-events:none'
  document.body.appendChild(field)
  field.focus({ preventScroll: true })
  const drop = () => { clearTimeout(timer); field.remove() }
  const timer = window.setTimeout(drop, 8000)
  field.addEventListener('blur', () => setTimeout(drop, 0))
  return drop
}

/** The nearest box around `el` that scrolls up and down. */
function scroller(el: HTMLElement | null): HTMLElement | null {
  for (let at = el?.parentElement ?? null; at; at = at.parentElement) {
    const y = getComputedStyle(at).overflowY
    if ((y === 'auto' || y === 'scroll') && at.scrollHeight > at.clientHeight) return at
  }
  return null
}

/** Keeps the caret of `editor` in sight above the on-screen keyboard; `root` is the page, which gets the room at its end. */
export function useCaretAboveKeyboard(editor: CaretEditor, root: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv || !window.matchMedia('(pointer: coarse)').matches) return
    let frame = 0
    let room = 0
    let rest = 0
    const place = () => {
      frame = 0
      const page = root.current
      const view = editor.prosemirrorView
      if (!page || !view) return
      const title = document.activeElement instanceof HTMLElement && page.contains(document.activeElement) && document.activeElement.matches('[data-page-title]') ? document.activeElement : null
      const cover = title || editor.isFocused() ? keyboardCover() : 0
      // Over the title there is no bar of buttons: it belongs to the text.
      const bar = title ? 0 : KEYBOARD_BAR
      const next = cover ? cover + KEYBOARD_BAR : 0
      // A tablet on its side keeps some 280 px above its keyboard, and the card's header and tabs would take most of them: while
      // typing there they step aside (globals.css, html[data-typing]), and come back with the keyboard down.
      // On a phone the whole card scrolls, its head with it: only the tabs let go of the top there.
      document.documentElement.toggleAttribute('data-typing', cover > 0 && (vv.height < LOW || isPhone()))
      if (next !== room) { room = next; page.style.paddingBottom = next ? `${next}px` : '' }
      if (!cover) return
      let caret: { top: number; bottom: number }
      try { caret = title ? title.getBoundingClientRect() : view.coordsAtPos(view.state.selection.head) } catch { return }
      const bottom = vv.offsetTop + vv.height - bar - AIR
      const top = vv.offsetTop + AIR
      const box = scroller(page)
      if (!box) return
      const boxTop = Math.max(top, box.getBoundingClientRect().top + AIR)
      if (strip() && !title) { if (caret.top < boxTop - AIR || caret.bottom > boxTop + 28) box.scrollBy({ top: caret.top - boxTop + AIR - 6 }); return }
      if (caret.bottom > bottom) box.scrollBy({ top: caret.bottom - bottom })
      else if (caret.top < boxTop) box.scrollBy({ top: caret.top - boxTop })
      clearTimeout(rest)
      if (!title) rest = window.setTimeout(showHandle, 400)
    }
    // BlockNote hides a block's handle whenever the text scrolls or a key is pressed, and shows it again only to a moving pointer: a
    // finger has none. Once the caret has come to rest, the handle stands by its line, so the block's menu is always one tap away.
    const showHandle = () => {
      const view = editor.prosemirrorView
      if (!view || !editor.isFocused()) return
      let at: { left: number; top: number; bottom: number }
      try { at = view.coordsAtPos(view.state.selection.head) } catch { return }
      const x = at.left + 1, y = (at.top + at.bottom) / 2
      document.elementFromPoint(x, y)?.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: x, clientY: y }))
    }
    // The keyboard slides in over about a quarter of a second, and a word is chosen by two taps within it: the text moves once, after that.
    let settle = 0
    let touched = -Infinity
    const down = () => { touched = performance.now() }
    const resized = () => { clearTimeout(settle); settle = window.setTimeout(place, 320) }
    const soon = () => { if ((!room && keyboardCover()) || performance.now() - touched < 320) resized(); else if (!frame) frame = requestAnimationFrame(place) }
    const offSelection = editor.onSelectionChange(soon)
    const offChange = editor.onChange(soon)
    vv.addEventListener('resize', resized)
    vv.addEventListener('scroll', soon)
    const page = root.current
    page?.addEventListener('pointerdown', down, true)
    page?.addEventListener('focusin', resized)
    page?.addEventListener('focusout', resized)
    // A page made or opened with the keyboard up already: nothing will resize.
    resized()
    return () => {
      cancelAnimationFrame(frame)
      clearTimeout(settle)
      clearTimeout(rest)
      offSelection?.()
      offChange?.()
      vv.removeEventListener('resize', resized)
      vv.removeEventListener('scroll', soon)
      page?.removeEventListener('pointerdown', down, true)
      page?.removeEventListener('focusin', resized)
      page?.removeEventListener('focusout', resized)
      if (page) page.style.paddingBottom = ''
      document.documentElement.removeAttribute('data-typing')
    }
  }, [editor, root])
}
