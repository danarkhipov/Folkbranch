'use client'
import { useLayoutEffect } from 'react'
import { setWholeHeight } from '@/lib/app-box'

/** The least the foot of the page loses to an on-screen keyboard: a bar of the browser or of a hardware keyboard takes less. */
const KEYBOARD_MIN = 150

/** Above the keyboard there is less than this: lists show each row in fewer lines (globals.css, `data-keyboard=low`). */
const LOW = 420

/** A window or a popover finds its new place and size within this. */
const SETTLE_MS = 250

/** A field the on-screen keyboard is out for. */
const TYPED_IN = 'textarea, [contenteditable=true], input:not([type=button]):not([type=checkbox]):not([type=radio]):not([type=range]):not([type=file])'
/** Of these, the text of a page, its title, and the field that holds the keyboard for a title still being made: the editor keeps their caret above the keyboard itself (editor-keyboard.ts). */
const IN_PAGE = '[contenteditable=true], [data-page-title], [data-keyboard-hold]'

/**
 * The app fills what is seen of the window and the page under it never scrolls (globals.css, `html[data-app]`).
 *
 * `--app-h` is that seen height. CSS units alone do not give it: in a browser built into another app, or with a bar that
 * folds, `100vh`, `100dvh` and `position: fixed` may all measure more than the screen shows, and the foot of the app
 * goes under its edge. So the smallest of what the window says is taken, and `100svh` in the same `min()`.
 *
 * With the on-screen keyboard out for a field, the app stands above it (`html[data-keyboard]`): a window with its list or
 * its buttons is not half under it. The chart keeps its view meanwhile (chart-view.ts) and the bars of the foot, which the
 * keyboard would cover, are not drawn (globals.css). The page editor is left as it is: it scrolls to its caret itself.
 */
export function useAppViewport() {
  useLayoutEffect(() => {
    const root = document.documentElement
    const view = window.visualViewport
    const svh = typeof CSS !== 'undefined' && CSS.supports('height', '100svh')
    let width = 0
    // The seen height with nothing typed in: what the keyboard takes is measured against it.
    let full = 0
    let shown: ReturnType<typeof setTimeout> | undefined
    const fit = () => {
      // A pinch zoom shrinks the visual viewport, not the window.
      if (view && Math.abs(view.scale - 1) > 0.01) return
      const whole = root.clientHeight || Infinity
      const measured = [view?.height || Infinity, window.innerHeight || Infinity]
      const seen = Math.round(Math.min(whole, ...measured))
      if (!Number.isFinite(seen)) return
      const active = document.activeElement
      const field = matchMedia('(pointer: coarse)').matches && active?.matches(TYPED_IN) ? active : null
      // A turned screen (another width) is measured all the same, without the keyboard.
      const turned = width !== window.innerWidth
      if (!field) full = seen
      else if (turned) full = Math.round(Math.min(whole, ...measured.filter((h) => whole - h <= KEYBOARD_MIN)))
      setWholeHeight(full)
      const keyboard = !!field && full - seen > KEYBOARD_MIN && !field.matches(IN_PAGE)
      // Typed in with no keyboard to stand above, or in the page editor: the app keeps its height.
      if (field && !keyboard && !turned && !('keyboard' in root.dataset)) return
      width = window.innerWidth
      const rose = keyboard && !('keyboard' in root.dataset)
      if (keyboard) root.dataset.keyboard = seen < LOW ? 'low' : ''
      else delete root.dataset.keyboard
      const height = field && !keyboard ? full : seen
      root.style.setProperty('--app-h', svh ? `min(100svh, ${height}px)` : `${height}px`)
      // What the keyboard or a bar left scrolled goes back: there is nothing to scroll to.
      if (window.scrollY || document.body.scrollTop) { window.scrollTo(0, 0); document.body.scrollTop = 0 }
      // The field may now stand below what its own list or panel shows, once those have taken their new sizes.
      if (rose) { clearTimeout(shown); shown = setTimeout(() => field?.scrollIntoView({ block: 'nearest' }), SETTLE_MS) }
    }
    // The keyboard goes after the field lets go of the focus.
    let later: ReturnType<typeof setTimeout> | undefined
    const left = () => { clearTimeout(later); later = setTimeout(fit, 300) }
    root.dataset.app = ''
    fit()
    window.addEventListener('resize', fit)
    window.addEventListener('pageshow', fit)
    window.addEventListener('scroll', fit)
    document.addEventListener('focusout', left)
    view?.addEventListener('resize', fit)
    view?.addEventListener('scroll', fit)
    return () => {
      clearTimeout(later)
      clearTimeout(shown)
      window.removeEventListener('resize', fit)
      window.removeEventListener('pageshow', fit)
      window.removeEventListener('scroll', fit)
      document.removeEventListener('focusout', left)
      view?.removeEventListener('resize', fit)
      view?.removeEventListener('scroll', fit)
      delete root.dataset.app
      delete root.dataset.keyboard
      root.style.removeProperty('--app-h')
    }
  }, [])
}
