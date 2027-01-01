'use client'

import * as React from 'react'
import { appHeight, appLeft, appWidth } from '@/lib/app-box'
import { CircleAlert, CircleCheck, Info, Loader2, TriangleAlert, type LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'
import { translate } from '@/lib/i18n'
import { pageLang } from '@/lib/languages'
import { CloseButton } from '@/components/ui/icon-button'
import { ACTIONS } from '@/components/ui/actions'

/**
 * The one transient notice of the app: «Relationship deleted · Undo · ✕». Everything that tells a person what just
 * happened, and goes away by itself, is shown through it, from anywhere (`showToast`), and there is one `<ToastHost />`
 * (in Providers) that draws them. The look is the `.toast` rules in globals.css; tests/toast-kit.test.ts keeps ad-hoc
 * toast markup out of the rest of the app.
 *
 * Anatomy, a box of at most 26rem: [status icon] [message: wraps, up to 5 lines, then an ellipsis, the whole text in a
 * tooltip and on a click], then [action] [✕ Dismiss]. The ✕ only closes: it never undoes,
 * and says «Dismiss» in its tooltip and its label. 
 *
 * Rules:
 *  - variants: info, success, warning, error, undo, progress. Info and success leave after 4 s, undo and warning after 8 s,
 *    a longer message gets 40 ms per extra character over 60 (up to 12 s); error and progress stay until dismissed or
 *    replaced (`duration` overrides, `null` = stays). A hairline at the bottom shows the time left.
 *  - hover, keyboard focus inside and a finger on it pause the clock; leaving resumes.
 *  - at most 3 at once, the newest nearest the bottom; the same text and variant again restarts the one on screen.
 *  - `ambient` is a reminder that nobody just asked for (the backup one): it gives way to every other notice and to an open window or
 *    menu, and comes back when they are gone, so it never stands over a menu or beside a notice of another width.
 *  - `role="status"` (polite) for info/success/undo/progress/warning, `role="alert"` for errors. Focus is never taken.
 *    The action and the ✕ are the last things in the page's tab order (Shift+Tab from the page start lands on them);
 *    Ctrl/Cmd+Z undoes the last change from anywhere (family-app.tsx), which is what every «Undo» toast does too.
 *    Esc inside a toast dismisses it.
 *  - sits centred above the bottom bar group (`--bottom-bar-top`, set by useBottomClearance) and the phone's safe area.
 */
export type ToastVariant = 'info' | 'success' | 'warning' | 'error' | 'undo' | 'progress'
export interface ToastAction { label: string; run: () => void; icon?: LucideIcon }
export interface ToastInput {
  /** Another toast with the same id is replaced by this one (a connection notice that comes and goes). */
  id?: string
  text: string
  variant?: ToastVariant
  /** Another icon than the variant's own. */
  icon?: LucideIcon
  actions?: ToastAction[]
  /** Milliseconds before it leaves; `null` stays until dismissed. Defaults by variant and length. */
  duration?: number | null
  /** A standing reminder, not an answer to something just done: kept out of the way of windows, menus and other notices. */
  ambient?: boolean
}
interface Item extends ToastInput { anon: boolean; key: number; variant: ToastVariant; stamp: number; leaving: boolean }

export const TOAST_EXIT_MS = 160
export const TOAST_MAX = 3
/** Lines of a message before the ellipsis (the same number is in globals.css, .toast-text). */
export const TOAST_LINES = 5
/** What an ambient notice gives way to. */
const COVERS = 'aside.panel:not([hidden]), [role=dialog][data-state=open], [role=alertdialog], [role=menu]'
const ICONS: Record<ToastVariant, LucideIcon> = { info: Info, success: CircleCheck, warning: TriangleAlert, error: CircleAlert, undo: CircleCheck, progress: Loader2 }

/** How long a notice stays: by variant, plus time to read a long one. */
export function toastDuration(variant: ToastVariant, text: string): number | null {
  if (variant === 'error' || variant === 'progress') return null
  const base = variant === 'undo' || variant === 'warning' ? 8000 : 4000
  return Math.min(12_000, base + Math.max(0, text.length - 60) * 40)
}

// One store for the whole page: a notice can come from the app, from the connection check or from the demo shell.
let items: Item[] = []
let counter = 0
const listeners = new Set<() => void>()
const emit = () => { items = [...items]; listeners.forEach((l) => l()) }
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }
const snapshot = () => items
const serverSnapshot: Item[] = []

/** Shows a notice; returns the id to hide it by. */
export function showToast(input: ToastInput): string {
  const variant = input.variant ?? 'info'
  const same = items.find((i) => !i.leaving && ((input.id && i.id === input.id) || (!input.id && i.anon && i.text === input.text && i.variant === variant)))
  const id = input.id ?? same?.id ?? `t${++counter}`
  if (same) {
    Object.assign(same, input, { id, variant, stamp: same.stamp + 1 })
  } else {
    items.push({ ...input, id, variant, anon: !input.id, key: ++counter, stamp: 0, leaving: false })
    // Over the limit the oldest that would leave anyway goes first; a notice that stays is dropped only when all of them do.
    while (items.filter((i) => !i.leaving).length > TOAST_MAX) {
      const live = items.filter((i) => !i.leaving)
      const victim = live.find((i) => (i.duration === undefined ? toastDuration(i.variant, i.text) : i.duration) !== null) ?? live[0]
      items = items.filter((i) => i !== victim)
    }
  }
  emit()
  return id
}

/** Hides one notice (or every one, with no id), after its exit animation. */
export function hideToast(id?: string) {
  const gone = items.filter((i) => !i.leaving && (!id || i.id === id))
  if (!gone.length) return
  gone.forEach((i) => { i.leaving = true })
  emit()
  setTimeout(() => { items = items.filter((i) => !gone.includes(i)); emit() }, TOAST_EXIT_MS)
}

function ToastItem({ item }: { item: Item }) {
  const { variant, text, actions = [] } = item
  const duration = item.duration === undefined ? toastDuration(variant, text) : item.duration
  const Icon = item.icon ?? ICONS[variant]
  const [paused, setPaused] = React.useState(false)
  const [open, setOpen] = React.useState(false)
  const [clamped, setClamped] = React.useState(false)
  const body = React.useRef<HTMLParagraphElement>(null)
  const root = React.useRef<HTMLDivElement>(null)

  // The clock: what is left is kept when the pointer or focus pauses it, and starts over when the same notice comes again.
  const left = React.useRef(duration ?? 0)
  const seen = React.useRef(item.stamp)
  React.useEffect(() => {
    if (item.stamp !== seen.current) { seen.current = item.stamp; left.current = duration ?? 0 }
    if (duration === null || paused || item.leaving) return
    const started = performance.now()
    const timer = setTimeout(() => hideToast(item.id), Math.max(0, left.current))
    return () => { clearTimeout(timer); left.current -= performance.now() - started }
  }, [paused, item.stamp, item.leaving, duration, item.id])

  // Whether the message is cut short, and on a phone whether it needs more than two lines.
  React.useLayoutEffect(() => {
    const el = body.current!
    const measure = () => {
      const line = parseFloat(getComputedStyle(el).lineHeight) || 20
      // scrollHeight is the whole message even where the clamp cuts it.
      const pad = parseFloat(getComputedStyle(el).paddingTop) + parseFloat(getComputedStyle(el).paddingBottom)
      setClamped((el.scrollHeight - pad) / line > TOAST_LINES + 0.2)
    }
    measure()
    addEventListener('resize', measure)
    return () => removeEventListener('resize', measure)
  }, [text, open])

  return (
    <div
      ref={root}
      role={variant === 'error' ? 'alert' : 'status'}
      data-toast=""
      data-variant={variant}
      data-leaving={item.leaving ? '' : undefined}
      data-many={actions.length > 1 ? '' : undefined}
      className="float toast"
      onPointerEnter={() => setPaused(true)}
      onPointerLeave={() => setPaused(false)}
      onTouchStart={() => setPaused(true)}
      onTouchEnd={() => setPaused(false)}
      onTouchCancel={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={(e) => { if (!root.current?.contains(e.relatedTarget as Node | null)) setPaused(false) }}
      onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); hideToast(item.id) } }}
    >
      <span className="toast-icon" aria-hidden><Icon size={18} strokeWidth={2} className={variant === 'progress' ? 'animate-spin' : undefined} /></span>
      <p
        ref={body}
        className="toast-text break-anywhere"
        data-open={open ? '' : undefined}
        data-clamped={clamped ? '' : undefined}
        title={clamped && !open ? text : undefined}
        onClick={clamped || open ? () => setOpen((o) => !o) : undefined}
      >{text}</p>
      <div className="toast-actions">
        {actions.map((a, n) => {
          const AIcon = a.icon ?? (variant === 'undo' && n === 0 ? ACTIONS.undo.icon : undefined)
          return (
            <button key={a.label} type="button" className="bar-btn toast-action" onClick={() => { hideToast(item.id); a.run() }}>
              {AIcon && <AIcon size={15} strokeWidth={2} aria-hidden />}{a.label}
            </button>
          )
        })}
        <CloseButton action="dismiss" onClick={() => hideToast(item.id)} />
      </div>
      {duration !== null && <span key={item.stamp} className="toast-clock" aria-hidden data-paused={paused ? '' : undefined} style={{ animationDuration: `${duration}ms` }} />}
    </div>
  )
}

/** Draws the notices; one of it lives in Providers. */
export function ToastHost() {
  const all = React.useSyncExternalStore(subscribe, snapshot, () => serverSnapshot)
  // An open window or menu, or any other notice, puts an ambient one out of the way (it is drawn again when they are gone).
  const [covered, setCovered] = React.useState(false)
  React.useEffect(() => {
    const read = () => setCovered(!!document.querySelector(COVERS))
    read()
    const mo = new MutationObserver(read)
    mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-state', 'hidden'] })
    return () => mo.disconnect()
  }, [])
  const quiet = covered || all.some((i) => !i.ambient && !i.leaving)
  const list = quiet ? all.filter((i) => !i.ambient || i.leaving) : all
  // The browser checks (tests/ui/toast.mjs) show notices of every variant and length through this.
  React.useEffect(() => {
    const w = window as unknown as { folkbranchToast?: unknown }
    w.folkbranchToast = { show: showToast, hide: hideToast }
    return () => { delete w.folkbranchToast }
  }, [])
  const host = React.useRef<HTMLElement>(null)
  const any = list.length > 0
  // The notices stand in the free gap between the open panels (cards, side sheets), never over one.
  React.useLayoutEffect(() => {
    const el = host.current
    if (!any || !el) return
    const place = () => {
      let left = appLeft() + 12, right = 12
      for (const a of document.querySelectorAll<HTMLElement>('aside.panel, aside.side-sheet')) {
        if (a.hidden) continue
        const r = a.getBoundingClientRect()
        if (r.width < 40 || r.height < 40 || r.top > appHeight() - 60) continue
        // A sheet across the whole width (a card on a phone) leaves no gap beside it: the notice stands over it, not squeezed to nothing.
        if (r.width > innerWidth - 48) continue
        if (r.left + r.width / 2 < appLeft() + appWidth() / 2) left = Math.max(left, Math.round(r.right) + 12)
        else right = Math.max(right, Math.round(innerWidth - r.left) + 12)
      }
      // Where the gap is narrower than a notice (a card and the map on an upright tablet), it would hang off the screen: it stands over the panels instead.
      if (innerWidth - left - right < 264) { left = appLeft() + 12; right = 12 }
      el.style.setProperty('--toast-l', `${left}px`)
      el.style.setProperty('--toast-r', `${right}px`)
      // The view's corner (zoom, tree or map) stands left of an open card: a notice that would reach it stands above it.
      let lift = 0
      const rail = document.querySelector('.view-tools:not(.folded)')?.getBoundingClientRect()
      if (rail?.width && rail.bottom > appHeight() / 2) {
        const width = Math.max(0, ...[...el.children].map((c) => (c as HTMLElement).offsetWidth))
        const middle = (left + innerWidth - right) / 2
        const above = Math.round(appHeight() - rail.top) + 8
        // Not on a screen too short to hold the notice above it.
        if (middle + width / 2 > rail.left - 8 && middle - width / 2 < rail.right + 8 && above + el.offsetHeight + 8 <= appHeight()) lift = above
      }
      el.style.setProperty('--toast-lift', `${lift}px`)
    }
    place()
    addEventListener('resize', place)
    const again = setTimeout(place, 300) // panels slide in
    const mo = new MutationObserver(place)
    mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'class'] })
    // The corner moves by its own style when a card opens or is resized.
    const corner = document.querySelector('.view-tools')
    if (corner) mo.observe(corner, { attributes: true, attributeFilter: ['style', 'class'] })
    return () => { removeEventListener('resize', place); clearTimeout(again); mo.disconnect() }
  }, [any])
  if (!any) return null
  return (
    <section ref={host} className={cn('toast-host')} aria-label={translate(pageLang(), 'Notifications')}>
      {list.map((i) => <ToastItem key={i.key} item={i} />)}
    </section>
  )
}
